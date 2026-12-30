-- Import Orders — save, search and tracker functions
-- ==================================================
-- Needs 001_import_orders_schema.sql. Every function checks import_orders_can_use() first.
--
-- import_orders_save(kind, rows, source, file_name, dry_run, confirm_stale)
--   The only way rows get into import_order_lines / import_shipments. Upload preview and grid
--   save both call it: the preview is the same call with dry_run = true, so what the preview
--   shows is exactly what a save does. One call = one transaction: all rows save or none do.
--
--   rows: [{ line, row_id?, last_updated_at?, <field>: text, ... }]  (field names below)
--     - Matched on row_id when given (so a key can be corrected), otherwise on the unique key.
--     - Key not found: insert. Found: update. No change: skipped. Nothing is ever deleted.
--     - upload: a blank cell keeps the saved value.  grid: a blank (null) clears it.
--     - Dates arrive as YYYY-MM-DD (the browser converts Excel dates and DD-MM-YYYY).
--   Returns { ok, saved, needs_confirm, summary: {added, updated, unchanged, errors, warnings, stale},
--             rows: [{ line, action, row_id, key, changes: [{field, old, new}], errors, warnings, stale }] }
--
-- import_orders_search(kind, order_numbers[], query, limit)
--   Rows for a list of order numbers (all of them, with the ones not found) or a text search
--   (latest `limit` rows). One JSON value, so PostgREST's 1,000-row cap does not apply.
--
-- import_orders_tracker(today)
--   One row per shipment plus one per undispatched remainder, with status.

-- ── Field list ───────────────────────────────────────────────────────────────
-- typ: t text, d date, n number, i whole number, v Est. Readiness Date (stored as the override).

CREATE OR REPLACE FUNCTION public.import_orders_fields(p_kind text)
RETURNS TABLE (name text, col text, label text, typ text, req boolean)
LANGUAGE sql IMMUTABLE AS $$
  SELECT name, col, label, typ, req FROM (VALUES
    ('orders', 1, 'order_number', 'order_number', 'Order Number', 't', true),
    ('orders', 2, 'order_date', 'order_date', 'Order Date', 'd', true),
    ('orders', 3, 'company_name', 'company_name', 'Company Name', 't', true),
    ('orders', 4, 'po_number', 'po_number', 'PO Number', 't', false),
    ('orders', 5, 'pi_number', 'pi_number', 'PI Number', 't', false),
    ('orders', 6, 'sku', 'sku', 'SKU', 't', true),
    ('orders', 7, 'order_qty', 'order_qty', 'Order Qty', 'n', true),
    ('orders', 8, 'uom', 'uom', 'UOM', 't', true),
    ('orders', 9, 'rate_usd', 'rate_usd', 'Rate ($)', 'n', true),
    ('orders', 10, 'inco_term', 'inco_term', 'Inco Term', 't', false),
    ('orders', 11, 'payment_status', 'payment_status', 'Payment Status', 't', false),
    ('orders', 12, 'advance_payment_date', 'advance_payment_date', 'Advance Payment Date', 'd', false),
    ('orders', 13, 'balance_payment_date', 'balance_payment_date', 'Balance Payment Date', 'd', false),
    ('orders', 14, 'readiness_lead_time_days', 'readiness_lead_time_days', 'Readiness Lead Time (days)', 'i', false),
    ('orders', 15, 'est_readiness_date', 'est_readiness_date_override', 'Est. Readiness Date', 'v', false),
    ('shipments', 1, 'order_number', 'order_number', 'Order Number', 't', true),
    ('shipments', 2, 'sku', 'sku', 'SKU', 't', true),
    ('shipments', 3, 'batch', 'batch', 'Batch', 't', false),
    ('shipments', 4, 'shipment_id', 'shipment_id', 'Shipment Id', 't', true),
    ('shipments', 5, 'dispatched_qty', 'dispatched_qty', 'Dispatched Qty', 'n', true),
    ('shipments', 6, 'mode', 'mode', 'Mode', 't', false),
    ('shipments', 7, 'est_departure_date', 'est_departure_date', 'Est. Departure Date', 'd', false),
    ('shipments', 8, 'est_arrival_date', 'est_arrival_date', 'Est. Arrival Date', 'd', false),
    ('shipments', 9, 'boe_no', 'boe_no', 'BOE No', 't', false),
    ('shipments', 10, 'boe_date', 'boe_date', 'BOE Date', 'd', false),
    ('shipments', 11, 'inward_date', 'inward_date', 'Inward Date', 'd', false)
  ) v(kind, ord, name, col, label, typ, req)
  WHERE kind = p_kind ORDER BY ord
$$;

-- Drop-down values. UOM reuses the units already in the import purchase data (Tally's Pair, Nos,
-- Piece, Pack, Kg); add more here.
CREATE OR REPLACE FUNCTION public.import_orders_choices(p_field text)
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_field
    WHEN 'payment_status' THEN ARRAY['Unpaid', 'Advance Paid', 'Fully Paid']
    WHEN 'mode' THEN ARRAY['Sea', 'Air', 'Road', 'Courier']
    WHEN 'inco_term' THEN ARRAY['EXW', 'FCA', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP']
    WHEN 'uom' THEN ARRAY['Piece', 'Pair', 'Nos', 'Pack', 'Kg']
  END
$$;

-- A stored value as comparable text: numbers without trailing zeros, '' as NULL.
CREATE OR REPLACE FUNCTION public.import_orders_canon(p_typ text, p_v text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_v IS NULL OR btrim(p_v) = '' THEN NULL
              WHEN p_typ IN ('n', 'i') THEN trim_scale(p_v::numeric)::text
              ELSE p_v END
$$;

-- One typed-in value, checked and made canonical. Raises a readable message when it is wrong.
CREATE OR REPLACE FUNCTION public.import_orders_value(p_field text, p_typ text, p_v text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s text := btrim(p_v);
  n numeric;
  out text;
BEGIN
  IF p_typ IN ('d', 'v') THEN
    IF s !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'not a valid date (%)', s; END IF;
    BEGIN
      RETURN to_char(s::date, 'YYYY-MM-DD');
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'not a valid date (%)', s;
    END;
  END IF;
  IF p_typ IN ('n', 'i') THEN
    BEGIN
      n := replace(s, ',', '')::numeric;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'must be a number (%)', s;
    END;
    IF p_field IN ('order_qty', 'dispatched_qty') AND n <= 0 THEN RAISE EXCEPTION 'must be above zero (%)', s; END IF;
    IF p_field = 'rate_usd' AND n < 0 THEN RAISE EXCEPTION 'cannot be negative (%)', s; END IF;
    IF p_typ = 'i' AND (n <> trunc(n) OR n < 0) THEN RAISE EXCEPTION 'must be a whole number, zero or more (%)', s; END IF;
    RETURN trim_scale(n)::text;
  END IF;
  IF p_field = 'sku' THEN
    SELECT product_code INTO out FROM public.item_master WHERE upper(btrim(product_code)) = upper(s) LIMIT 1;
    IF out IS NULL THEN RAISE EXCEPTION 'unknown SKU % (not in the SKU master)', s; END IF;
    RETURN out;
  END IF;
  IF p_field IN ('inco_term', 'payment_status', 'mode', 'uom') THEN
    SELECT x INTO out FROM unnest(public.import_orders_choices(p_field)) x WHERE lower(x) = lower(s);
    IF out IS NULL THEN
      RAISE EXCEPTION '"%" is not one of %', s, array_to_string(public.import_orders_choices(p_field), ', ');
    END IF;
    RETURN out;
  END IF;
  RETURN s;
END $$;

-- Est. Readiness Date when no override is set.
CREATE OR REPLACE FUNCTION public.import_orders_calc_readiness(p_order_date text, p_days text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_order_date IS NULL OR p_days IS NULL THEN NULL
              ELSE to_char(p_order_date::date + p_days::numeric::int, 'YYYY-MM-DD') END
$$;

-- ── Save ─────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.import_orders_save(
  p_kind text, p_rows jsonb, p_source text DEFAULT 'upload', p_file_name text DEFAULT NULL,
  p_dry_run boolean DEFAULT true, p_confirm_stale boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tbl text := CASE p_kind WHEN 'orders' THEN 'import_order_lines' WHEN 'shipments' THEN 'import_shipments' END;
  key_label text := CASE p_kind WHEN 'orders' THEN 'Order Number + SKU' ELSE 'Order Number + SKU + Batch + Shipment Id' END;
  r jsonb; f record; rec record;
  inp jsonb; v_cur jsonb; v_fin jsonb; v_chg jsonb;
  v_errs text[]; v_warns text[];
  v text; c text; rid uuid; ln int; v_stale boolean; bad_rid boolean; ts timestamptz;
  cur_ovr text; ovr text; calc_fin text; calc_cur text;
  n_new int; n_upd int; n_same int; n_err int; n_warn int; n_stale int;
  do_save boolean; new_id uuid;
BEGIN
  IF NOT public.import_orders_can_use() THEN
    RAISE EXCEPTION 'You do not have access to Import Orders' USING ERRCODE = '42501';
  END IF;
  IF tbl IS NULL THEN RAISE EXCEPTION 'Unknown kind "%" (orders or shipments)', p_kind; END IF;
  IF p_source NOT IN ('upload', 'grid') THEN RAISE EXCEPTION 'Unknown source "%"', p_source; END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'rows must be a JSON array'; END IF;
  IF jsonb_array_length(p_rows) > 20000 THEN RAISE EXCEPTION 'Too many rows in one save (% — the limit is 20,000)', jsonb_array_length(p_rows); END IF;

  DROP TABLE IF EXISTS pg_temp._io;
  CREATE TEMP TABLE _io (line int, cur jsonb, fin jsonb, act text, errs text[], warns text[], chg jsonb,
                         stale boolean, k text, row_id uuid) ON COMMIT DROP;

  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_errs := '{}'; v_warns := '{}'; v_cur := NULL; rid := NULL; v_stale := false; bad_rid := false;
    ln := CASE WHEN (r->>'line') ~ '^\d+$' THEN (r->>'line')::int ELSE 0 END;

    -- 1. The typed-in values, checked. upload: a blank is "not given"; grid: a blank clears.
    inp := '{}';
    FOR f IN SELECT * FROM public.import_orders_fields(p_kind) LOOP
      IF NOT (r ? f.name) THEN CONTINUE; END IF;
      v := r->>f.name;
      IF v IS NULL OR btrim(v) = '' THEN
        IF p_source = 'grid' THEN inp := inp || jsonb_build_object(f.name, CASE WHEN f.name = 'batch' THEN '' END); END IF;
        CONTINUE;
      END IF;
      BEGIN
        inp := inp || jsonb_build_object(f.name, public.import_orders_value(f.name, f.typ, v));
      EXCEPTION WHEN others THEN
        v_errs := v_errs || format('%s: %s', f.label, SQLERRM);
      END;
    END LOOP;
    IF p_kind = 'shipments' AND inp ? 'batch' THEN inp := inp || jsonb_build_object('batch', coalesce(inp->>'batch', '')); END IF;

    -- 2. The saved row it updates: by row_id, else by key.
    IF nullif(btrim(r->>'row_id'), '') IS NOT NULL THEN
      BEGIN
        rid := btrim(r->>'row_id')::uuid;
      EXCEPTION WHEN others THEN
        v_errs := v_errs || format('row_id "%s" is not valid', r->>'row_id'); bad_rid := true;
      END;
      IF rid IS NOT NULL THEN
        EXECUTE format('SELECT to_jsonb(t) FROM public.%I t WHERE id = $1', tbl) INTO v_cur USING rid;
        IF v_cur IS NULL THEN v_errs := v_errs || 'row_id not found: this row is not in the dashboard any more'::text; bad_rid := true; END IF;
      END IF;
    ELSE
      IF inp->>'order_number' IS NULL OR inp->>'sku' IS NULL OR (p_kind = 'shipments' AND inp->>'shipment_id' IS NULL) THEN
        IF NOT EXISTS (SELECT 1 FROM unnest(v_errs) e WHERE e LIKE 'SKU:%') THEN
          v_errs := v_errs || format('%s is required to find or add the row', key_label);
        END IF;
        bad_rid := true;
      ELSIF p_kind = 'orders' THEN
        SELECT to_jsonb(t) INTO v_cur FROM public.import_order_lines t
         WHERE t.order_number = inp->>'order_number' AND t.sku = inp->>'sku';
      ELSE
        SELECT to_jsonb(t) INTO v_cur FROM public.import_shipments t
         WHERE t.order_number = inp->>'order_number' AND t.sku = inp->>'sku'
           AND t.batch = coalesce(inp->>'batch', '') AND t.shipment_id = inp->>'shipment_id';
      END IF;
    END IF;

    -- 3. The row as it will be saved, and what changes.
    v_fin := '{}'; v_chg := '[]';
    IF NOT bad_rid THEN
      FOR f IN SELECT * FROM public.import_orders_fields(p_kind) WHERE typ <> 'v' LOOP
        c := public.import_orders_canon(f.typ, v_cur->>f.col);
        v := CASE WHEN inp ? f.name THEN inp->>f.name ELSE c END;
        IF f.name = 'batch' THEN c := coalesce(c, ''); v := coalesce(v, ''); END IF;
        v_fin := v_fin || jsonb_build_object(f.col, v);
        IF v_cur IS NOT NULL AND v IS DISTINCT FROM c THEN
          v_chg := v_chg || jsonb_build_object('field', f.label, 'old', c, 'new', v);
        END IF;
        IF v IS NULL AND f.req AND NOT EXISTS (SELECT 1 FROM unnest(v_errs) e WHERE e LIKE f.label || ':%') THEN
          v_errs := v_errs || format('%s is required', f.label);
        END IF;
      END LOOP;

      IF p_kind = 'orders' THEN
        -- Est. Readiness Date: stored only as a real override. A date equal to the calculated one
        -- (now, or before this change when no override was set) is not an override.
        cur_ovr := v_cur->>'est_readiness_date_override';
        calc_fin := public.import_orders_calc_readiness(v_fin->>'order_date', v_fin->>'readiness_lead_time_days');
        calc_cur := CASE WHEN v_cur IS NULL THEN NULL
                         ELSE public.import_orders_calc_readiness(v_cur->>'order_date', public.import_orders_canon('i', v_cur->>'readiness_lead_time_days')) END;
        IF inp ? 'est_readiness_date' THEN
          v := inp->>'est_readiness_date';
          ovr := CASE WHEN v IS NULL THEN NULL
                      WHEN v = calc_fin THEN NULL
                      WHEN v_cur IS NOT NULL AND cur_ovr IS NULL AND v = calc_cur THEN NULL
                      ELSE v END;
        ELSE
          ovr := cur_ovr;
        END IF;
        v_fin := v_fin || jsonb_build_object('est_readiness_date_override', ovr);
        IF v_cur IS NOT NULL AND ovr IS DISTINCT FROM cur_ovr THEN
          v_chg := v_chg || jsonb_build_object('field', 'Est. Readiness Date', 'old', coalesce(cur_ovr, 'calculated'), 'new', coalesce(ovr, 'calculated'));
        END IF;
      ELSE
        IF v_fin->>'est_arrival_date' < v_fin->>'est_departure_date' THEN
          v_warns := v_warns || format('Arrival %s is before departure %s', v_fin->>'est_arrival_date', v_fin->>'est_departure_date');
        END IF;
        IF v_fin->>'inward_date' IS NOT NULL AND v_fin->>'boe_no' IS NULL THEN
          v_warns := v_warns || 'Inward date is set but there is no BOE No'::text;
        END IF;
      END IF;

      -- Changed in the dashboard after this file was exported?
      IF v_cur IS NOT NULL AND nullif(btrim(r->>'last_updated_at'), '') IS NOT NULL THEN
        BEGIN
          ts := btrim(r->>'last_updated_at')::timestamptz;
          v_stale := date_trunc('milliseconds', (v_cur->>'updated_at')::timestamptz) > date_trunc('milliseconds', ts);
        EXCEPTION WHEN others THEN
          v_warns := v_warns || format('last_updated_at "%s" could not be read, so a later dashboard edit cannot be detected', r->>'last_updated_at');
        END;
      END IF;
    END IF;

    INSERT INTO _io (line, cur, fin, errs, warns, chg, stale, row_id, k)
    VALUES (ln, v_cur, v_fin, v_errs, v_warns, v_chg, v_stale, (v_cur->>'id')::uuid,
            CASE WHEN NOT bad_rid THEN concat_ws(' | ', v_fin->>'order_number', v_fin->>'sku',
              CASE WHEN p_kind = 'shipments' THEN v_fin->>'batch' END, CASE WHEN p_kind = 'shipments' THEN v_fin->>'shipment_id' END) END);
  END LOOP;

  -- 4. Checks across rows.
  -- The same key twice in one save.
  UPDATE _io a SET errs = a.errs || format('The same %s is in rows %s', key_label, d.lines)
    FROM (SELECT k, string_agg(line::text, ', ' ORDER BY line) lines FROM _io WHERE k IS NOT NULL
           GROUP BY k HAVING count(*) > 1) d
   WHERE a.k = d.k;
  UPDATE _io a SET errs = a.errs || format('The same row_id is in rows %s', d.lines)
    FROM (SELECT row_id, string_agg(line::text, ', ' ORDER BY line) lines FROM _io WHERE row_id IS NOT NULL
           GROUP BY row_id HAVING count(*) > 1) d
   WHERE a.row_id = d.row_id;

  -- A corrected key that another saved row already uses.
  IF p_kind = 'orders' THEN
    UPDATE _io a SET errs = a.errs || format('%s %s is already used by another row', key_label, a.k)
     WHERE a.k IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.import_order_lines t
        WHERE t.order_number = a.fin->>'order_number' AND t.sku = a.fin->>'sku'
          AND t.id IS DISTINCT FROM a.row_id
          AND t.id NOT IN (SELECT row_id FROM _io WHERE row_id IS NOT NULL));
  ELSE
    UPDATE _io a SET errs = a.errs || format('%s %s is already used by another row', key_label, a.k)
     WHERE a.k IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.import_shipments t
        WHERE t.order_number = a.fin->>'order_number' AND t.sku = a.fin->>'sku'
          AND t.batch = a.fin->>'batch' AND t.shipment_id = a.fin->>'shipment_id'
          AND t.id IS DISTINCT FROM a.row_id
          AND t.id NOT IN (SELECT row_id FROM _io WHERE row_id IS NOT NULL));
  END IF;

  IF p_kind = 'orders' THEN
    -- One order number, one supplier (across this save and what is already saved).
    UPDATE _io a SET errs = a.errs || format('Order %s would have more than one supplier: %s', b.o, b.names)
      FROM (
        SELECT o, string_agg(DISTINCT s, ', ' ORDER BY s) names FROM (
          SELECT fin->>'order_number' o, btrim(fin->>'company_name') s FROM _io WHERE k IS NOT NULL AND fin->>'company_name' IS NOT NULL
          UNION ALL
          SELECT t.order_number, btrim(t.company_name) FROM public.import_order_lines t
           WHERE t.order_number IN (SELECT fin->>'order_number' FROM _io WHERE k IS NOT NULL)
             AND t.id NOT IN (SELECT row_id FROM _io WHERE row_id IS NOT NULL)
        ) x GROUP BY o HAVING count(DISTINCT lower(s)) > 1
      ) b
     WHERE a.fin->>'order_number' = b.o;

    -- Order qty below what is already dispatched (warning).
    UPDATE _io a SET warns = a.warns || format('Order qty %s is below the %s already dispatched', a.fin->>'order_qty', trim_scale(d.q))
      FROM (SELECT order_number, sku, sum(dispatched_qty) q FROM public.import_shipments GROUP BY 1, 2) d
     WHERE a.k IS NOT NULL AND a.cur IS NOT NULL
       AND d.order_number = a.cur->>'order_number' AND d.sku = a.cur->>'sku'
       AND (a.fin->>'order_qty')::numeric < d.q;
  ELSE
    -- A shipment needs its order line.
    UPDATE _io a SET errs = a.errs || format('No order line for order %s and SKU %s — upload the order first', a.fin->>'order_number', a.fin->>'sku')
     WHERE a.k IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.import_order_lines l WHERE l.order_number = a.fin->>'order_number' AND l.sku = a.fin->>'sku');

    -- Total dispatched above the order qty (warning), counting this save and what is saved.
    UPDATE _io a SET warns = a.warns || format('Total dispatched %s is above the order qty %s', trim_scale(t.q), trim_scale(l.order_qty))
      FROM (
        SELECT o, s, sum(q) q FROM (
          SELECT fin->>'order_number' o, fin->>'sku' s, (fin->>'dispatched_qty')::numeric q FROM _io
           WHERE k IS NOT NULL AND cardinality(errs) = 0
          UNION ALL
          SELECT order_number, sku, dispatched_qty FROM public.import_shipments
           WHERE id NOT IN (SELECT row_id FROM _io WHERE row_id IS NOT NULL)
        ) x GROUP BY o, s
      ) t
      JOIN public.import_order_lines l ON l.order_number = t.o AND l.sku = t.s
     WHERE a.k IS NOT NULL AND cardinality(a.errs) = 0
       AND a.fin->>'order_number' = t.o AND a.fin->>'sku' = t.s AND t.q > l.order_qty;
  END IF;

  UPDATE _io SET act = CASE WHEN cardinality(errs) > 0 THEN 'error'
                            WHEN cur IS NULL THEN 'new'
                            WHEN jsonb_array_length(chg) = 0 THEN 'unchanged'
                            ELSE 'update' END;
  UPDATE _io SET stale = false WHERE act <> 'update';

  SELECT count(*) FILTER (WHERE act = 'new'), count(*) FILTER (WHERE act = 'update'),
         count(*) FILTER (WHERE act = 'unchanged'), count(*) FILTER (WHERE act = 'error'),
         count(*) FILTER (WHERE cardinality(warns) > 0), count(*) FILTER (WHERE stale)
    INTO n_new, n_upd, n_same, n_err, n_warn, n_stale
    FROM _io;

  -- 5. Write, all or nothing. Triggers stamp updated_at/updated_by and write history.
  do_save := NOT p_dry_run AND n_err = 0 AND (n_stale = 0 OR p_confirm_stale) AND n_new + n_upd > 0;
  IF do_save THEN
    PERFORM set_config('import_orders.source', p_source, true);
    PERFORM set_config('import_orders.file_name', coalesce(p_file_name, ''), true);
    FOR rec IN SELECT * FROM _io WHERE act IN ('new', 'update') ORDER BY line LOOP
      IF p_kind = 'orders' THEN
        IF rec.act = 'new' THEN
          INSERT INTO public.import_order_lines (order_number, order_date, company_name, po_number, pi_number, sku, order_qty,
                 uom, rate_usd, inco_term, payment_status, advance_payment_date, balance_payment_date,
                 readiness_lead_time_days, est_readiness_date_override)
          SELECT order_number, order_date, company_name, po_number, pi_number, sku, order_qty,
                 uom, rate_usd, inco_term, payment_status, advance_payment_date, balance_payment_date,
                 readiness_lead_time_days, est_readiness_date_override
            FROM jsonb_populate_record(NULL::public.import_order_lines, rec.fin)
          RETURNING id INTO new_id;
          UPDATE _io SET row_id = new_id WHERE line = rec.line AND act = 'new' AND row_id IS NULL AND k = rec.k;
        ELSE
          UPDATE public.import_order_lines t SET
            (order_number, order_date, company_name, po_number, pi_number, sku, order_qty, uom, rate_usd, inco_term,
             payment_status, advance_payment_date, balance_payment_date, readiness_lead_time_days, est_readiness_date_override)
            = (SELECT order_number, order_date, company_name, po_number, pi_number, sku, order_qty, uom, rate_usd, inco_term,
                      payment_status, advance_payment_date, balance_payment_date, readiness_lead_time_days, est_readiness_date_override
                 FROM jsonb_populate_record(NULL::public.import_order_lines, rec.fin))
           WHERE t.id = rec.row_id;
        END IF;
      ELSE
        IF rec.act = 'new' THEN
          INSERT INTO public.import_shipments (order_number, sku, batch, shipment_id, dispatched_qty, mode,
                 est_departure_date, est_arrival_date, boe_no, boe_date, inward_date)
          SELECT order_number, sku, batch, shipment_id, dispatched_qty, mode,
                 est_departure_date, est_arrival_date, boe_no, boe_date, inward_date
            FROM jsonb_populate_record(NULL::public.import_shipments, rec.fin)
          RETURNING id INTO new_id;
          UPDATE _io SET row_id = new_id WHERE line = rec.line AND act = 'new' AND row_id IS NULL AND k = rec.k;
        ELSE
          UPDATE public.import_shipments t SET
            (order_number, sku, batch, shipment_id, dispatched_qty, mode, est_departure_date, est_arrival_date,
             boe_no, boe_date, inward_date)
            = (SELECT order_number, sku, batch, shipment_id, dispatched_qty, mode, est_departure_date, est_arrival_date,
                      boe_no, boe_date, inward_date
                 FROM jsonb_populate_record(NULL::public.import_shipments, rec.fin))
           WHERE t.id = rec.row_id;
        END IF;
      END IF;
    END LOOP;
    PERFORM set_config('import_orders.source', '', true);
    PERFORM set_config('import_orders.file_name', '', true);
  END IF;

  RETURN jsonb_build_object(
    'ok', n_err = 0 AND (n_stale = 0 OR p_confirm_stale),
    'saved', do_save,
    'needs_confirm', n_stale > 0 AND NOT p_confirm_stale,
    'summary', jsonb_build_object('added', n_new, 'updated', n_upd, 'unchanged', n_same, 'errors', n_err,
                                  'warnings', n_warn, 'stale', n_stale),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('line', line, 'action', act, 'row_id', row_id, 'key', k,
                       'changes', chg, 'errors', to_jsonb(errs), 'warnings', to_jsonb(warns), 'stale', stale) ORDER BY line)
                        FROM _io), '[]'::jsonb));
END $$;

-- ── Search / export ──────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.import_orders_search(
  p_kind text, p_order_numbers text[] DEFAULT NULL, p_query text DEFAULT NULL, p_limit int DEFAULT 200)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  wanted text[];
  v_q text := nullif(btrim(coalesce(p_query, '')), '');
  lim int := CASE WHEN p_order_numbers IS NULL THEN p_limit END;   -- a pasted list returns every match
  res jsonb; total int; nf jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN
    RAISE EXCEPTION 'You do not have access to Import Orders' USING ERRCODE = '42501';
  END IF;
  IF p_order_numbers IS NOT NULL THEN
    SELECT coalesce(array_agg(DISTINCT u), '{}') INTO wanted
      FROM (SELECT upper(btrim(x)) u FROM unnest(p_order_numbers) x WHERE btrim(coalesce(x, '')) <> '') s;
  END IF;

  IF p_kind = 'orders' THEN
    WITH disp AS (SELECT order_number, sku, sum(dispatched_qty) q FROM public.import_shipments GROUP BY 1, 2),
    base AS (
      SELECT l.*, coalesce(d.q, 0) AS disp_q,
             coalesce(l.est_readiness_date_override, l.order_date + l.readiness_lead_time_days) AS est_date
        FROM public.import_order_lines l
        LEFT JOIN disp d ON d.order_number = l.order_number AND d.sku = l.sku
       WHERE (wanted IS NULL OR upper(l.order_number) = ANY (wanted))
         AND (v_q IS NULL OR l.order_number ILIKE '%' || v_q || '%' OR l.sku ILIKE '%' || v_q || '%' OR l.company_name ILIKE '%' || v_q || '%')
    ),
    picked AS (SELECT * FROM base ORDER BY order_date DESC, order_number, sku LIMIT lim)
    SELECT (SELECT count(*) FROM base),
           coalesce(jsonb_agg(jsonb_build_object(
             'row_id', id, 'order_number', order_number, 'order_date', order_date, 'company_name', company_name,
             'po_number', po_number, 'pi_number', pi_number, 'sku', sku, 'order_qty', trim_scale(order_qty),
             'uom', uom, 'rate_usd', trim_scale(rate_usd), 'inco_term', inco_term, 'payment_status', payment_status,
             'advance_payment_date', advance_payment_date, 'balance_payment_date', balance_payment_date,
             'readiness_lead_time_days', readiness_lead_time_days, 'est_readiness_date', est_date,
             'est_readiness_overridden', est_readiness_date_override IS NOT NULL,
             'order_value', trim_scale(round(order_qty * rate_usd, 2)), 'dispatched_qty', trim_scale(disp_q),
             'pending_qty', trim_scale(order_qty - disp_q),
             'last_updated_at', to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
             ORDER BY order_date DESC, order_number, sku), '[]')
      INTO total, res FROM picked;
  ELSIF p_kind = 'shipments' THEN
    WITH base AS (
      SELECT s.*, l.company_name, l.order_qty
        FROM public.import_shipments s
        JOIN public.import_order_lines l ON l.order_number = s.order_number AND l.sku = s.sku
       WHERE (wanted IS NULL OR upper(s.order_number) = ANY (wanted))
         AND (v_q IS NULL OR s.order_number ILIKE '%' || v_q || '%' OR s.sku ILIKE '%' || v_q || '%' OR s.shipment_id ILIKE '%' || v_q || '%')
    ),
    picked AS (SELECT * FROM base ORDER BY created_at DESC, order_number, sku, batch, shipment_id LIMIT lim)
    SELECT (SELECT count(*) FROM base),
           coalesce(jsonb_agg(jsonb_build_object(
             'row_id', id, 'order_number', order_number, 'sku', sku, 'batch', batch, 'shipment_id', shipment_id,
             'dispatched_qty', trim_scale(dispatched_qty), 'mode', mode, 'est_departure_date', est_departure_date,
             'est_arrival_date', est_arrival_date, 'boe_no', boe_no, 'boe_date', boe_date, 'inward_date', inward_date,
             'company_name', company_name, 'order_qty', trim_scale(order_qty),
             'last_updated_at', to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
             ORDER BY created_at DESC, order_number, sku, batch, shipment_id), '[]')
      INTO total, res FROM picked;
  ELSE
    RAISE EXCEPTION 'Unknown kind "%" (orders or shipments)', p_kind;
  END IF;

  IF wanted IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(w ORDER BY w), '[]') INTO nf FROM unnest(wanted) w
     WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(res) e WHERE upper(e->>'order_number') = w);
  END IF;

  RETURN jsonb_build_object('rows', res, 'total', total, 'not_found', coalesce(nf, '[]'::jsonb));
END $$;

-- ── Tracker ──────────────────────────────────────────────────────────────────
-- Status, first match wins. Shipment: inward date → Inwarded; BOE date → BOE Filed; departure
-- after today → Dispatch Planned; else In Transit. Undispatched remainder: readiness date today or
-- earlier → Ready; else Ordered. "Today" is the IST date.

CREATE OR REPLACE FUNCTION public.import_orders_tracker(p_today date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d date := coalesce(p_today, (now() AT TIME ZONE 'Asia/Kolkata')::date);
  res jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN
    RAISE EXCEPTION 'You do not have access to Import Orders' USING ERRCODE = '42501';
  END IF;
  WITH l AS (
    SELECT l.*, coalesce(l.est_readiness_date_override, l.order_date + l.readiness_lead_time_days) AS est_date
      FROM public.import_order_lines l
  ),
  disp AS (SELECT order_number, sku, sum(dispatched_qty) q FROM public.import_shipments GROUP BY 1, 2),
  line_json AS (
    SELECT l.*, coalesce(disp.q, 0) AS disp_q, jsonb_build_object(
      'line_id', l.id, 'order_number', l.order_number, 'order_date', l.order_date, 'company_name', l.company_name,
      'po_number', l.po_number, 'pi_number', l.pi_number, 'sku', l.sku, 'order_qty', trim_scale(l.order_qty),
      'uom', l.uom, 'rate_usd', trim_scale(l.rate_usd), 'order_value', trim_scale(round(l.order_qty * l.rate_usd, 2)),
      'inco_term', l.inco_term, 'payment_status', l.payment_status, 'advance_payment_date', l.advance_payment_date,
      'balance_payment_date', l.balance_payment_date, 'readiness_lead_time_days', l.readiness_lead_time_days,
      'est_readiness_date', l.est_date, 'dispatched_total', trim_scale(coalesce(disp.q, 0)),
      'pending_qty', trim_scale(l.order_qty - coalesce(disp.q, 0))) AS j
      FROM l LEFT JOIN disp ON disp.order_number = l.order_number AND disp.sku = l.sku
  ),
  rows AS (
    SELECT lj.order_date, lj.order_number, lj.sku, 0 AS o, s.batch, s.shipment_id,
           lj.j || jsonb_build_object('kind', 'shipment', 'shipment_row_id', s.id, 'batch', s.batch,
             'shipment_id', s.shipment_id, 'qty', trim_scale(s.dispatched_qty), 'mode', s.mode,
             'est_departure_date', s.est_departure_date, 'est_arrival_date', s.est_arrival_date,
             'boe_no', s.boe_no, 'boe_date', s.boe_date, 'inward_date', s.inward_date,
             'status', CASE WHEN s.inward_date IS NOT NULL THEN 'Inwarded'
                            WHEN s.boe_date IS NOT NULL THEN 'BOE Filed'
                            WHEN s.est_departure_date > d THEN 'Dispatch Planned'
                            ELSE 'In Transit' END) AS j
      FROM public.import_shipments s
      JOIN line_json lj ON lj.order_number = s.order_number AND lj.sku = s.sku
    UNION ALL
    SELECT lj.order_date, lj.order_number, lj.sku, 1, NULL, NULL,
           lj.j || jsonb_build_object('kind', 'pending', 'qty', trim_scale(lj.order_qty - lj.disp_q),
             'status', CASE WHEN lj.est_date <= d THEN 'Ready' ELSE 'Ordered' END)
      FROM line_json lj
     WHERE lj.order_qty - lj.disp_q > 0
  )
  SELECT coalesce(jsonb_agg(j ORDER BY order_date DESC, order_number, sku, o, batch, shipment_id), '[]') INTO res FROM rows;
  RETURN jsonb_build_object('today', d, 'rows', res);
END $$;

-- ── Grants ───────────────────────────────────────────────────────────────────

REVOKE EXECUTE ON FUNCTION public.import_orders_value(text, text, text),
  public.import_orders_save(text, jsonb, text, text, boolean, boolean),
  public.import_orders_search(text, text[], text, int),
  public.import_orders_tracker(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_orders_save(text, jsonb, text, text, boolean, boolean),
  public.import_orders_search(text, text[], text, int),
  public.import_orders_tracker(date) TO authenticated;
