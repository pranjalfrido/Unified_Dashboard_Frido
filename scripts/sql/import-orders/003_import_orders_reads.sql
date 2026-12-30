-- Import Orders — reads and calculated fields
-- ==========================================
--   import_orders_order_rows(query, list, limit)      Orders grid / search / Bulk Search / export
--   import_orders_shipment_rows(query, list, limit)   Shipments grid / search / Bulk Search / export
--   import_orders_tracker(today)                      Tracker + Incoming Stock (one row per shipment line,
--                                                      plus one per pending or closed-short quantity)
--   import_orders_needs_linking()                     shipment lines to link, with candidate order lines
--   import_orders_legacy_check()                      after loading the old files: calculated vs the sheet
-- Each returns one jsonb value (no 1,000-row API cap). Calculated fields are never stored.

-- Shipment status, first match wins.
CREATE OR REPLACE FUNCTION public.import_orders_ship_status(s public.import_shipments, p_today date)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN s.inward_date IS NOT NULL OR s.legacy_status = 'CLOSED' THEN 'Inwarded'
    WHEN s.boe_date IS NOT NULL THEN 'BOE Filed'
    WHEN s.actual_arrival_date IS NOT NULL THEN 'Arrived'
    WHEN s.actual_departure_date IS NOT NULL OR s.legacy_status = 'INTRANSIT' THEN 'In Transit'
    WHEN s.est_departure_date <= p_today THEN 'In Transit'
    ELSE 'Dispatch Planned' END
$$;

-- Calculated fields per order line.
CREATE OR REPLACE FUNCTION public.import_orders_line_calc(p_today date)
RETURNS TABLE (order_line_id uuid, shipped_qty numeric, in_transit_qty numeric, pending_qty numeric, closed_short_qty numeric,
               readiness_date date, readiness_calculated boolean, supplier_delay_days int, pending_status text, order_value numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH sh AS (
    SELECT sl.order_line_id, sum(sl.dispatched_qty) shipped,
           coalesce(sum(sl.dispatched_qty) FILTER (WHERE public.import_orders_ship_status(s, p_today) <> 'Inwarded'), 0) in_transit
      FROM public.import_shipment_lines sl JOIN public.import_shipments s ON s.id = sl.import_shipment_id
     WHERE sl.order_line_id IS NOT NULL GROUP BY sl.order_line_id)
  SELECT l.id,
         coalesce(sh.shipped, 0),
         coalesce(sh.in_transit, 0),
         CASE WHEN l.line_state IN ('Closed', 'Cancelled') THEN 0
              WHEN l.order_qty IS NULL THEN NULL
              ELSE greatest(l.order_qty - coalesce(sh.shipped, 0), 0) END,
         CASE WHEN l.line_state = 'Closed' AND l.order_qty IS NOT NULL THEN greatest(l.order_qty - coalesce(sh.shipped, 0), 0) END,
         rd.d,
         l.est_readiness_date IS NULL AND rd.d IS NOT NULL,
         (rd.d - l.original_readiness_date),
         CASE WHEN l.line_state IN ('Closed', 'Cancelled', 'Hold') THEN l.line_state
              WHEN l.readiness_confirmed THEN 'Ready'
              WHEN rd.d < p_today THEN 'Readiness Overdue'
              ELSE 'Under Production' END,
         l.order_qty * l.rate_usd
    FROM public.import_order_lines l
    JOIN public.import_orders o ON o.id = l.import_order_id
    LEFT JOIN sh ON sh.order_line_id = l.id
    CROSS JOIN LATERAL (SELECT coalesce(l.est_readiness_date, o.order_date + l.readiness_lead_time_days) AS d) rd
$$;

-- Bulk Search tokens: trimmed, spaces collapsed, uppercase, no blanks, no repeats.
CREATE OR REPLACE FUNCTION public.import_orders_tokens(p text[])
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT public.import_orders_uniq(ARRAY(SELECT public.import_orders_pi_key(x) FROM unnest(p) x WHERE public.import_orders_pi_key(x) IS NOT NULL))
$$;

-- ── Orders: one row per order line ───────────────────────────────────────────
-- list: PI Numbers, Shipment Ids or SKUs (exact, any case) → every match + not_found.
-- Otherwise query (PI, SKU, product, supplier, PO, Shipment Id, BOE No) → the latest `limit` lines
-- (limit null = all of them, for export).
CREATE OR REPLACE FUNCTION public.import_orders_order_rows(p_query text DEFAULT NULL, p_list text[] DEFAULT NULL, p_limit int DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today date := public.import_orders_today();
  v_tokens text[] := public.import_orders_tokens(p_list);
  v_q text := '%' || replace(replace(coalesce(public.import_orders_squash(p_query), ''), '%', '\%'), '_', '\_') || '%';
  v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  WITH base AS (
    SELECT l.*, o.pi_number, o.pi_key, o.supplier_order_no, o.order_date, o.po_number, o.inco_term, o.payment_status,
           o.advance_amount_usd, o.advance_payment_date, o.balance_amount_usd, o.balance_payment_date, o.updated_at AS o_updated,
           s.name AS supplier_name, c.*,
           ARRAY(SELECT DISTINCT sh.shipment_id FROM public.import_shipment_lines sl JOIN public.import_shipments sh ON sh.id = sl.import_shipment_id
                  WHERE sl.order_line_id = l.id ORDER BY 1) AS shipment_ids,
           ARRAY(SELECT DISTINCT sh.boe_no FROM public.import_shipment_lines sl JOIN public.import_shipments sh ON sh.id = sl.import_shipment_id
                  WHERE sl.order_line_id = l.id AND sh.boe_no IS NOT NULL ORDER BY 1) AS boe_nos
      FROM public.import_order_lines l
      JOIN public.import_orders o ON o.id = l.import_order_id
      JOIN public.import_suppliers s ON s.id = o.supplier_id
      JOIN public.import_orders_line_calc(v_today) c ON c.order_line_id = l.id
  ), hit AS (
    SELECT b.* FROM base b
     WHERE CASE WHEN v_tokens <> '{}' THEN b.pi_key = ANY (v_tokens) OR upper(b.sku) = ANY (v_tokens) OR b.shipment_ids && v_tokens
                WHEN public.import_orders_squash(p_query) IS NULL THEN true
                ELSE b.pi_number ILIKE v_q OR b.sku ILIKE v_q OR b.product_description ILIKE v_q OR b.supplier_name ILIKE v_q
                  OR b.po_number ILIKE v_q OR array_to_string(b.shipment_ids, ' ') ILIKE v_q OR array_to_string(b.boe_nos, ' ') ILIKE v_q END
  ), page AS (
    SELECT * FROM hit ORDER BY order_date DESC NULLS LAST, pi_key, line_no, item_key LIMIT p_limit
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM hit),
    'not_found', to_jsonb(ARRAY(SELECT t FROM unnest(v_tokens) t WHERE NOT EXISTS (
                   SELECT 1 FROM hit h WHERE h.pi_key = t OR upper(h.sku) = t OR t = ANY (h.shipment_ids)))),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'row_id', p.id, 'order_id', p.import_order_id, 'last_updated_at', public.import_orders_ts(greatest(p.updated_at, p.o_updated)),
      'pi_number', p.pi_number, 'supplier_order_no', p.supplier_order_no, 'order_date', p.order_date, 'supplier_name', p.supplier_name,
      'po_number', p.po_number, 'sku', p.sku, 'product_description', p.product_description, 'line_no', p.line_no,
      'order_qty', p.order_qty, 'uom', p.uom, 'rate_usd', p.rate_usd, 'inco_term', p.inco_term, 'priority', p.priority,
      'payment_status', p.payment_status, 'advance_amount_usd', p.advance_amount_usd, 'advance_payment_date', p.advance_payment_date,
      'balance_amount_usd', p.balance_amount_usd, 'balance_payment_date', p.balance_payment_date,
      'readiness_lead_time_days', p.readiness_lead_time_days, 'est_readiness_date', p.readiness_date,
      'readiness_calculated', p.readiness_calculated, 'readiness_confirmed', p.readiness_confirmed,
      'original_readiness_date', p.original_readiness_date, 'line_state', p.line_state, 'remarks', p.remarks,
      'order_value', p.order_value, 'shipped_qty', p.shipped_qty, 'in_transit_qty', p.in_transit_qty, 'pending_qty', p.pending_qty,
      'closed_short_qty', p.closed_short_qty, 'supplier_delay_days', p.supplier_delay_days, 'pending_status', p.pending_status,
      'shipment_ids', to_jsonb(p.shipment_ids),
      'needs_info', to_jsonb(array_remove(ARRAY[
          CASE WHEN p.sku IS NULL THEN 'SKU' END, CASE WHEN p.rate_usd IS NULL THEN 'Rate' END,
          CASE WHEN p.order_qty IS NULL THEN 'Qty' END, CASE WHEN p.order_date IS NULL THEN 'Order Date' END,
          CASE WHEN p.uom IS NULL THEN 'UOM' END, CASE WHEN p.inco_term IS NULL THEN 'Inco Term' END,
          CASE WHEN p.readiness_date IS NULL AND NOT p.readiness_confirmed AND p.line_state IN ('Open', 'Hold') THEN 'Readiness' END], NULL))
      ) ORDER BY p.order_date DESC NULLS LAST, p.pi_key, p.line_no, p.item_key) FROM page p), '[]'::jsonb))
  INTO v_out;
  RETURN v_out;
END $$;

-- ── Shipments: one row per shipment line ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.import_orders_shipment_rows(p_query text DEFAULT NULL, p_list text[] DEFAULT NULL, p_limit int DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today date := public.import_orders_today();
  v_tokens text[] := public.import_orders_tokens(p_list);
  v_q text := '%' || replace(replace(coalesce(public.import_orders_squash(p_query), ''), '%', '\%'), '_', '\_') || '%';
  v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  WITH base AS (
    SELECT sl.*, s.shipment_id, s.batch, s.mode, s.load_type, s.port_of_loading, s.port_of_discharge, s.inco_term,
           s.est_departure_date, s.actual_departure_date, s.est_arrival_date, s.actual_arrival_date, s.mbl_no, s.hbl_no,
           s.supplier_invoice_no, s.supplier_invoice_date, s.boe_no, s.boe_date, s.inward_date, s.forwarder, s.cha, s.warehouse,
           s.is_legacy, s.legacy_status, s.updated_at AS s_updated, sp.name AS supplier_name,
           public.import_orders_ship_status(s, v_today) AS status,
           o.pi_number AS linked_pi, o.pi_key AS linked_pi_key, o.supplier_order_no AS linked_order_no, ol.line_no AS linked_line_no
      FROM public.import_shipment_lines sl
      JOIN public.import_shipments s ON s.id = sl.import_shipment_id
      LEFT JOIN public.import_suppliers sp ON sp.id = s.supplier_id
      LEFT JOIN public.import_order_lines ol ON ol.id = sl.order_line_id
      LEFT JOIN public.import_orders o ON o.id = ol.import_order_id
  ), hit AS (
    SELECT b.* FROM base b
     WHERE CASE WHEN v_tokens <> '{}' THEN b.shipment_id = ANY (v_tokens) OR upper(b.sku) = ANY (v_tokens) OR b.linked_pi_key = ANY (v_tokens)
                     OR public.import_orders_pi_key(b.link_pi_number) = ANY (v_tokens) OR upper(b.boe_no) = ANY (v_tokens)
                WHEN public.import_orders_squash(p_query) IS NULL THEN true
                ELSE b.shipment_id ILIKE v_q OR b.sku ILIKE v_q OR b.product_description ILIKE v_q OR b.supplier_name ILIKE v_q
                  OR b.boe_no ILIKE v_q OR b.linked_pi ILIKE v_q OR b.link_pi_number ILIKE v_q OR b.mbl_no ILIKE v_q
                  OR b.hbl_no ILIKE v_q OR b.supplier_invoice_no ILIKE v_q END
  ), page AS (
    SELECT * FROM hit ORDER BY coalesce(actual_departure_date, est_departure_date, inward_date) DESC NULLS LAST, shipment_id DESC, line_no, item_key LIMIT p_limit
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM hit),
    'not_found', to_jsonb(ARRAY(SELECT t FROM unnest(v_tokens) t WHERE NOT EXISTS (
                   SELECT 1 FROM hit h WHERE h.shipment_id = t OR upper(h.sku) = t OR h.linked_pi_key = t
                      OR public.import_orders_pi_key(h.link_pi_number) = t OR upper(h.boe_no) = t))),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'row_id', p.id, 'shipment_row_id', p.import_shipment_id, 'last_updated_at', public.import_orders_ts(greatest(p.updated_at, p.s_updated)),
      'shipment_updated_at', public.import_orders_ts(p.s_updated),
      'shipment_id', p.shipment_id, 'supplier_name', p.supplier_name, 'link_pi_number', p.link_pi_number, 'link_order_no', p.link_order_no,
      'sku', p.sku, 'product_description', p.product_description, 'line_no', p.line_no, 'category', p.category, 'batch', p.batch,
      'dispatched_qty', p.dispatched_qty, 'uom', p.uom, 'rate_usd', p.rate_usd, 'mode', p.mode, 'load_type', p.load_type,
      'port_of_loading', p.port_of_loading, 'port_of_discharge', p.port_of_discharge, 'inco_term', p.inco_term,
      'est_departure_date', p.est_departure_date, 'actual_departure_date', p.actual_departure_date,
      'est_arrival_date', p.est_arrival_date, 'actual_arrival_date', p.actual_arrival_date, 'mbl_no', p.mbl_no, 'hbl_no', p.hbl_no,
      'supplier_invoice_no', p.supplier_invoice_no, 'supplier_invoice_date', p.supplier_invoice_date,
      'boe_no', p.boe_no, 'boe_date', p.boe_date, 'inward_date', p.inward_date, 'inward_qty', p.inward_qty,
      'forwarder', p.forwarder, 'cha', p.cha, 'warehouse', p.warehouse, 'is_legacy', p.is_legacy, 'legacy_status', p.legacy_status,
      'status', p.status, 'link_status', p.link_status, 'order_line_id', p.order_line_id,
      'linked_pi', p.linked_pi, 'linked_order_no', p.linked_order_no,
      'expected_arrival', coalesce(p.actual_arrival_date, p.est_arrival_date),
      'line_value', p.dispatched_qty * p.rate_usd
      ) ORDER BY coalesce(p.actual_departure_date, p.est_departure_date, p.inward_date) DESC NULLS LAST, p.shipment_id DESC, p.line_no, p.item_key) FROM page p), '[]'::jsonb))
  INTO v_out;
  RETURN v_out;
END $$;

-- ── Tracker ──────────────────────────────────────────────────────────────────
-- kind 'shipment': one row per shipment line (linked or not). kind 'pending': the quantity of an
-- order line not shipped yet (Open / Hold) or closed short. Order totals must be summed per
-- order_line_id (an order line shows on several rows when it ships in parts).
-- alerts: no_arrival · arrived_no_boe · boe_not_inwarded · overdue · due_soon · ready_not_shipped ·
--         ready_unpaid · closed_short · needs_linking · missing_info
CREATE OR REPLACE FUNCTION public.import_orders_tracker(p_today date DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today date := coalesce(p_today, public.import_orders_today());
  v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  WITH ol AS (
    SELECT l.id, l.sku, l.product_description, l.order_qty, l.rate_usd, l.uom, l.priority, l.line_state, l.readiness_confirmed, l.line_no,
           o.pi_number, o.supplier_order_no, o.payment_status, o.order_date, sp.name AS supplier_name, c.*
      FROM public.import_order_lines l
      JOIN public.import_orders o ON o.id = l.import_order_id
      JOIN public.import_suppliers sp ON sp.id = o.supplier_id
      JOIN public.import_orders_line_calc(v_today) c ON c.order_line_id = l.id
  ), shp AS (
    SELECT 'shipment'::text AS kind, sl.id AS row_key, sl.order_line_id,
           coalesce(ol.pi_number, sl.link_pi_number) AS pi_number, coalesce(ol.supplier_order_no, sl.link_order_no) AS supplier_order_no,
           coalesce(ol.supplier_name, sp.name) AS supplier_name, coalesce(sl.sku, ol.sku) AS sku,
           coalesce(sl.product_description, ol.product_description) AS product_description,
           ol.priority, ol.payment_status, ol.order_qty, ol.order_value, ol.rate_usd AS order_rate,
           s.shipment_id, s.mode, sl.dispatched_qty AS qty, sl.uom, sl.rate_usd, public.import_orders_ship_status(s, v_today) AS status,
           s.est_departure_date, s.actual_departure_date, s.est_arrival_date, s.actual_arrival_date,
           coalesce(s.actual_arrival_date, s.est_arrival_date) AS expected_arrival, s.boe_no, s.boe_date, s.inward_date,
           ol.readiness_date, ol.supplier_delay_days, sl.link_status, sl.category, s.is_legacy,
           ol.shipped_qty, ol.in_transit_qty, ol.pending_qty, ol.closed_short_qty
      FROM public.import_shipment_lines sl
      JOIN public.import_shipments s ON s.id = sl.import_shipment_id
      LEFT JOIN public.import_suppliers sp ON sp.id = s.supplier_id
      LEFT JOIN ol ON ol.id = sl.order_line_id
  ), pend AS (
    SELECT 'pending'::text, ol.id, ol.id, ol.pi_number, ol.supplier_order_no, ol.supplier_name, ol.sku, ol.product_description,
           ol.priority, ol.payment_status, ol.order_qty, ol.order_value, ol.rate_usd,
           NULL::text, NULL::text, coalesce(nullif(ol.pending_qty, 0), ol.closed_short_qty), ol.uom, ol.rate_usd,
           CASE WHEN ol.line_state = 'Closed' THEN 'Closed' ELSE ol.pending_status END,
           NULL::date, NULL::date, NULL::date, NULL::date, NULL::date, NULL::text, NULL::date, NULL::date,
           ol.readiness_date, ol.supplier_delay_days, NULL::text, NULL::text, false,
           ol.shipped_qty, ol.in_transit_qty, ol.pending_qty, ol.closed_short_qty
      FROM ol
     WHERE (ol.line_state IN ('Open', 'Hold') AND (ol.pending_qty > 0 OR ol.order_qty IS NULL))
        OR (ol.line_state = 'Closed' AND ol.closed_short_qty > 0)
  ), allr AS (SELECT * FROM shp UNION ALL SELECT * FROM pend)
  SELECT jsonb_build_object('today', v_today, 'rows', coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object('alerts', to_jsonb(array_remove(ARRAY[
      CASE WHEN a.kind = 'shipment' AND a.status = 'In Transit' AND a.expected_arrival IS NULL THEN 'no_arrival' END,
      CASE WHEN a.kind = 'shipment' AND a.status IN ('In Transit', 'Arrived', 'Dispatch Planned') AND a.expected_arrival < v_today AND a.boe_date IS NULL THEN 'arrived_no_boe' END,
      CASE WHEN a.kind = 'shipment' AND a.status = 'BOE Filed' THEN 'boe_not_inwarded' END,
      CASE WHEN a.kind = 'pending' AND a.status = 'Readiness Overdue' THEN 'overdue' END,
      CASE WHEN a.kind = 'pending' AND a.status = 'Under Production' AND a.readiness_date BETWEEN v_today AND v_today + 7 THEN 'due_soon' END,
      CASE WHEN a.kind = 'pending' AND a.status = 'Ready' THEN 'ready_not_shipped' END,
      CASE WHEN a.kind = 'pending' AND a.status = 'Ready' AND coalesce(a.payment_status, '') NOT IN ('Fully Paid', 'Paid - type not stated') THEN 'ready_unpaid' END,
      CASE WHEN a.kind = 'pending' AND a.status = 'Closed' THEN 'closed_short' END,
      CASE WHEN a.kind = 'shipment' AND a.link_status = 'Needs linking' THEN 'needs_linking' END,
      CASE WHEN a.sku IS NULL OR a.qty IS NULL OR coalesce(a.rate_usd, a.order_rate) IS NULL
                OR (a.kind = 'pending' AND a.status IN ('Under Production') AND a.readiness_date IS NULL) THEN 'missing_info' END], NULL)))
      ORDER BY a.supplier_name NULLS LAST, a.pi_number NULLS LAST, a.kind DESC, a.shipment_id), '[]'::jsonb))
    INTO v_out FROM allr a;
  RETURN v_out;
END $$;

-- ── Needs Linking ────────────────────────────────────────────────────────────
-- Shipment lines that need linking, each with the order lines of the order(s) its PI / Order No. /
-- invoice point to (the browser ranks them: same SKU first, then "NEW SKU" lines by description and qty).
CREATE OR REPLACE FUNCTION public.import_orders_needs_linking()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today date := public.import_orders_today();
  v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  WITH nl AS (
    SELECT sl.*, s.shipment_id, s.supplier_id, s.legacy_status, s.is_legacy, s.supplier_invoice_no, sp.name AS supplier_name,
           public.import_orders_ship_status(s, v_today) AS status,
           public.import_orders_find_link(s.supplier_id, sl.item_key, sl.link_pi_number, sl.link_order_no,
                                          coalesce(sl.link_invoice_no, s.supplier_invoice_no)) AS found
      FROM public.import_shipment_lines sl
      JOIN public.import_shipments s ON s.id = sl.import_shipment_id
      LEFT JOIN public.import_suppliers sp ON sp.id = s.supplier_id
     WHERE sl.link_status = 'Needs linking'
  ), calc AS (SELECT * FROM public.import_orders_line_calc(v_today))
  SELECT jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object(
      'shipment_line_id', nl.id, 'shipment_id', nl.shipment_id, 'supplier_name', nl.supplier_name, 'sku', nl.sku,
      'product_description', nl.product_description, 'category', nl.category, 'dispatched_qty', nl.dispatched_qty, 'uom', nl.uom,
      'rate_usd', nl.rate_usd, 'link_pi_number', nl.link_pi_number, 'link_order_no', nl.link_order_no,
      'invoice_no', coalesce(nl.link_invoice_no, nl.supplier_invoice_no), 'status', nl.status, 'is_legacy', nl.is_legacy,
      'candidates', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'order_line_id', l.id, 'pi_number', o.pi_number, 'supplier_order_no', o.supplier_order_no, 'sku', l.sku,
          'product_description', l.product_description, 'line_no', l.line_no, 'order_qty', l.order_qty,
          'pending_qty', c.pending_qty, 'rate_usd', l.rate_usd, 'line_state', l.line_state) ORDER BY o.pi_key, l.line_no, l.item_key)
          FROM public.import_order_lines l JOIN public.import_orders o ON o.id = l.import_order_id JOIN calc c ON c.order_line_id = l.id
         WHERE o.id::text IN (SELECT jsonb_array_elements_text(nl.found->'order_ids'))), '[]'::jsonb)
    ) ORDER BY nl.shipment_id, nl.line_no, nl.item_key), '[]'::jsonb))
    INTO v_out FROM nl;
  RETURN v_out;
END $$;

-- ── After loading the old files ──────────────────────────────────────────────
-- For every order line with a linked shipment line: calculated In Transit and Pending vs the old
-- sheet's Intransit / Under production (kept in legacy_data); closed shipments with no factory
-- arrival date; link counts.
CREATE OR REPLACE FUNCTION public.import_orders_legacy_check()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_today date := public.import_orders_today();
  v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  WITH lines AS (
    SELECT l.*, o.pi_number, sp.name AS supplier_name, c.in_transit_qty, c.pending_qty, c.shipped_qty, c.closed_short_qty,
           -- the sheet's "Under production" is order qty minus everything shipped, whatever the line state
           greatest(coalesce(l.order_qty, 0) - c.shipped_qty, 0) AS calc_not_shipped,
           nullif(l.legacy_data->>'sheet_intransit', '')::numeric AS sheet_intransit,
           nullif(l.legacy_data->>'sheet_under_production', '')::numeric AS sheet_under_production
      FROM public.import_order_lines l
      JOIN public.import_orders o ON o.id = l.import_order_id
      JOIN public.import_suppliers sp ON sp.id = o.supplier_id
      JOIN public.import_orders_line_calc(v_today) c ON c.order_line_id = l.id
     WHERE EXISTS (SELECT 1 FROM public.import_shipment_lines sl WHERE sl.order_line_id = l.id)
       AND (l.legacy_data ? 'sheet_intransit' OR l.legacy_data ? 'sheet_under_production')
  )
  SELECT jsonb_build_object(
    'linked_order_lines', (SELECT count(*) FROM lines),
    'matching', (SELECT count(*) FROM lines WHERE coalesce(sheet_intransit, 0) = in_transit_qty AND coalesce(sheet_under_production, 0) = calc_not_shipped),
    'mismatches', coalesce((SELECT jsonb_agg(jsonb_build_object('order_line_id', id, 'pi_number', pi_number, 'supplier_name', supplier_name,
        'sku', sku, 'product_description', product_description, 'line_state', line_state, 'order_qty', order_qty, 'shipped_qty', shipped_qty,
        'sheet_intransit', sheet_intransit, 'calc_in_transit', in_transit_qty,
        'sheet_under_production', sheet_under_production, 'calc_not_shipped', calc_not_shipped, 'calc_pending', pending_qty,
        'calc_closed_short', closed_short_qty) ORDER BY supplier_name, pi_number, line_no)
        FROM lines WHERE coalesce(sheet_intransit, 0) <> in_transit_qty OR coalesce(sheet_under_production, 0) <> calc_not_shipped), '[]'::jsonb),
    'closed_without_inward', coalesce((SELECT jsonb_agg(jsonb_build_object('shipment_id', s.shipment_id, 'supplier_name', sp.name,
        'boe_no', s.boe_no, 'mode', s.mode) ORDER BY s.shipment_id)
        FROM public.import_shipments s LEFT JOIN public.import_suppliers sp ON sp.id = s.supplier_id
       WHERE s.legacy_status = 'CLOSED' AND s.inward_date IS NULL), '[]'::jsonb),
    'counts', jsonb_build_object(
      'orders', (SELECT count(*) FROM public.import_orders),
      'order_lines', (SELECT count(*) FROM public.import_order_lines),
      'shipments', (SELECT count(*) FROM public.import_shipments),
      'shipment_lines', (SELECT count(*) FROM public.import_shipment_lines),
      'linked', (SELECT count(*) FROM public.import_shipment_lines WHERE link_status = 'Linked'),
      'needs_linking', (SELECT count(*) FROM public.import_shipment_lines WHERE link_status = 'Needs linking'),
      'not_on_order', (SELECT count(*) FROM public.import_shipment_lines WHERE link_status = 'Not on an order')))
  INTO v_out;
  RETURN v_out;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOR f IN SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname IN ('import_orders_ship_status', 'import_orders_line_calc', 'import_orders_tokens',
              'import_orders_order_rows', 'import_orders_shipment_rows', 'import_orders_tracker', 'import_orders_needs_linking', 'import_orders_legacy_check') LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.import_orders_order_rows(text, text[], int), public.import_orders_shipment_rows(text, text[], int),
  public.import_orders_tracker(date), public.import_orders_needs_linking(), public.import_orders_legacy_check()
  TO authenticated;
