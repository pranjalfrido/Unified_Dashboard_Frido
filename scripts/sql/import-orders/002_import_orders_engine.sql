-- Import Orders — save engine
-- ===========================
-- Every write to the Import Orders tables goes through these SECURITY DEFINER functions:
--
--   import_orders_save_orders(rows, opts)      Orders upload / Orders grid save
--   import_orders_save_shipments(rows, opts)   Shipments upload / Shipments grid save
--   import_orders_save_shipment(p)             Create shipment / Edit shipment (details, BOEs, lines)
--   import_orders_shipment_action(id, action)  Cancel / restore a shipment
--   import_orders_link(items)                  Needs Linking: link, mark "Not on an order", unlink
--   import_orders_pi_action(pi_keys, action, values)   Update Payment / Readiness, Hold, Close, Reopen
--   import_orders_undo_upload(upload_id, confirm)      Undo upload
--   import_orders_save_header_map(kind, header_key, field)
--   import_orders_next_shipment_id(), import_orders_next_batches(pi_keys)
--   import_orders_context()                    suppliers + aliases + remembered header maps
--
-- The browser reads and cleans the file (src/importOrders/clean.js) and sends rows that are
-- already trimmed, with ISO dates and plain numbers. These functions check every value again,
-- resolve suppliers, split rows into orders / lines or shipments / lines, link shipment lines to
-- order lines, and save. One call = one transaction: all rows save or none do.
--
-- opts: { source: 'upload'|'grid'|'bulk action', file_name, dry_run (default true),
--         confirm_stale (default false), suppliers: { <alias_key>: {supplier_id} | {same_as: <alias_key>} } }
-- Upload: a blank (absent) cell keeps the saved value. Grid: null clears it.
-- Returns { ok, saved, needs_confirm, upload_id, summary, rows: [{line, action, key, row_id, changes,
--           errors, warnings, stale}] }. action: new | update | unchanged.
-- A saved upload gets an import_uploads row; its history rows carry the upload_id (Undo upload).

-- ── Small helpers ────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.import_orders_squash(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT nullif(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), '') $$;

CREATE OR REPLACE FUNCTION public.import_orders_pi_key(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT upper(public.import_orders_squash(p)) $$;

CREATE OR REPLACE FUNCTION public.import_orders_alias_key(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT nullif(regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g'), '') $$;

-- '9', 'ORDER NO. 9', 'order no.09 ' → '9'
CREATE OR REPLACE FUNCTION public.import_orders_digits(p text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN d IS NULL THEN NULL ELSE coalesce(nullif(ltrim(d, '0'), ''), '0') END
    FROM (SELECT nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') AS d) x
$$;

CREATE OR REPLACE FUNCTION public.import_orders_sku_blank(p text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(upper(public.import_orders_squash(p)), '') IN ('', 'NEW SKU', 'NEW', 'NA', 'N/A')
$$;

CREATE OR REPLACE FUNCTION public.import_orders_item_key(p_sku text, p_desc text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN NOT public.import_orders_sku_blank(p_sku) THEN 'SKU:' || upper(public.import_orders_squash(p_sku))
              WHEN public.import_orders_squash(p_desc) IS NOT NULL THEN 'DESC:' || upper(public.import_orders_squash(p_desc)) END
$$;

CREATE OR REPLACE FUNCTION public.import_orders_ts(p timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT to_char(p AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') $$;

CREATE OR REPLACE FUNCTION public.import_orders_today()
RETURNS date LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date $$;

CREATE OR REPLACE FUNCTION public.import_orders_choices(p text)
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'inco' THEN ARRAY['EXW','FCA','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP']
    WHEN 'payment' THEN ARRAY['Unpaid','Sent for Payment','Advance Paid','Fully Paid','Paid - type not stated']
    WHEN 'priority' THEN ARRAY['Normal','Important']
    WHEN 'line_state' THEN ARRAY['Open','Hold','Closed','Cancelled']
    WHEN 'mode' THEN ARRAY['Sea','Air','Road','Courier']
    WHEN 'legacy_status' THEN ARRAY['CLOSED','INTRANSIT']
  END
$$;

-- Field list per upload kind and level (which table the value belongs to).
-- typ: t text · u uppercase text · k digits only · d date · n number >= 0 · i whole number >= 0
--      b yes/no · c choice · j json (original old-file row)
CREATE OR REPLACE FUNCTION public.import_orders_spec()
RETURNS TABLE (kind text, lvl text, col text, label text, typ text, choice text)
LANGUAGE sql IMMUTABLE AS $$
  VALUES
  ('orders'::text, 'order'::text, 'pi_number'::text, 'PI Number'::text, 't'::text, NULL::text),
  ('orders', 'order', 'supplier_order_no', 'Order No.', 'k', NULL),
  ('orders', 'order', 'order_date', 'Order Date', 'd', NULL),
  ('orders', 'order', 'po_number', 'PO Number', 't', NULL),
  ('orders', 'order', 'inco_term', 'Inco Term', 'c', 'inco'),
  ('orders', 'order', 'payment_status', 'Payment Status', 'c', 'payment'),
  ('orders', 'order', 'advance_amount_usd', 'Advance Amount ($)', 'n', NULL),
  ('orders', 'order', 'advance_payment_date', 'Advance Payment Date', 'd', NULL),
  ('orders', 'order', 'balance_amount_usd', 'Balance Amount ($)', 'n', NULL),
  ('orders', 'order', 'balance_payment_date', 'Balance Payment Date', 'd', NULL),
  ('orders', 'line', 'sku', 'SKU', 'u', NULL),
  ('orders', 'line', 'product_description', 'Product Description', 't', NULL),
  ('orders', 'line', 'line_no', 'Line No.', 'i', NULL),
  ('orders', 'line', 'order_qty', 'Order Qty', 'n', NULL),
  ('orders', 'line', 'uom', 'UOM', 'u', NULL),
  ('orders', 'line', 'rate_usd', 'Rate ($)', 'n', NULL),
  ('orders', 'line', 'priority', 'Priority', 'c', 'priority'),
  ('orders', 'line', 'remarks', 'Remarks', 't', NULL),
  ('orders', 'line', 'readiness_lead_time_days', 'Lead Time (days)', 'i', NULL),
  ('orders', 'line', 'est_readiness_date', 'Est. Readiness Date', 'd', NULL),
  ('orders', 'line', 'readiness_confirmed', 'Readiness Confirmed', 'b', NULL),
  ('orders', 'line', 'line_state', 'Line State', 'c', 'line_state'),
  ('orders', 'line', 'legacy_data', 'Original file data', 'j', NULL),
  ('shipments', 'ship', 'shipment_id', 'Shipment Id', 'u', NULL),
  ('shipments', 'ship', 'mode', 'Mode', 'c', 'mode'),
  ('shipments', 'ship', 'load_type', 'LCL / FCL', 'u', NULL),
  ('shipments', 'ship', 'port_of_loading', 'Port of Loading', 'u', NULL),
  ('shipments', 'ship', 'port_of_discharge', 'Port of Discharge', 'u', NULL),
  ('shipments', 'ship', 'inco_term', 'Inco Term', 'c', 'inco'),
  ('shipments', 'ship', 'est_departure_date', 'Est. Departure Date', 'd', NULL),
  ('shipments', 'ship', 'actual_departure_date', 'Actual Departure Date', 'd', NULL),
  ('shipments', 'ship', 'est_arrival_date', 'Est. Arrival Date', 'd', NULL),
  ('shipments', 'ship', 'actual_arrival_date', 'Actual Arrival Date', 'd', NULL),
  ('shipments', 'ship', 'mbl_no', 'MBL No', 't', NULL),
  ('shipments', 'ship', 'hbl_no', 'HBL No', 't', NULL),
  ('shipments', 'ship', 'inward_date', 'Inward Date', 'd', NULL),
  ('shipments', 'ship', 'forwarder', 'Forwarder', 'u', NULL),
  ('shipments', 'ship', 'cha', 'CHA', 'u', NULL),
  ('shipments', 'ship', 'warehouse', 'Warehouse', 't', NULL),
  ('shipments', 'ship', 'is_legacy', 'Old register row', 'b', NULL),
  ('shipments', 'ship', 'legacy_status', 'Old status', 'c', 'legacy_status'),
  ('shipments', 'boe', 'boe_no', 'BOE No', 't', NULL),
  ('shipments', 'boe', 'boe_date', 'BOE Date', 'd', NULL),
  ('shipments', 'line', 'batch', 'Batch', 'k', NULL),
  ('shipments', 'line', 'supplier_invoice_no', 'Invoice No', 't', NULL),
  ('shipments', 'line', 'supplier_invoice_date', 'Invoice Date', 'd', NULL),
  ('shipments', 'line', 'sku', 'SKU', 'u', NULL),
  ('shipments', 'line', 'product_description', 'Product Description', 't', NULL),
  ('shipments', 'line', 'line_no', 'Line No.', 'i', NULL),
  ('shipments', 'line', 'category', 'Category', 'u', NULL),
  ('shipments', 'line', 'dispatched_qty', 'Dispatched Qty', 'n', NULL),
  ('shipments', 'line', 'uom', 'UOM', 'u', NULL),
  ('shipments', 'line', 'rate_usd', 'Rate ($)', 'n', NULL),
  ('shipments', 'line', 'inward_qty', 'Inward Qty', 'n', NULL),
  ('shipments', 'line', 'link_pi_number', 'PI Number', 't', NULL),
  ('shipments', 'line', 'link_order_no', 'Order No.', 'k', NULL),
  ('shipments', 'line', 'legacy_data', 'Original file data', 'j', NULL)
$$;

-- One value checked and normalised: {"v": value} or {"e": "what is wrong"}.
CREATE OR REPLACE FUNCTION public.import_orders_val(p_typ text, p_choice text, p_v text)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  s text := public.import_orders_squash(p_v);
  c text;
  d date;
BEGIN
  IF s IS NULL THEN RETURN jsonb_build_object('v', NULL); END IF;
  IF p_typ = 'd' THEN
    IF s !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN jsonb_build_object('e', 'is not a date (use DD-MM-YYYY)'); END IF;
    BEGIN d := s::date; EXCEPTION WHEN others THEN RETURN jsonb_build_object('e', 'is not a real date'); END;
    IF extract(year FROM d) NOT BETWEEN 2000 AND 2100 THEN RETURN jsonb_build_object('e', 'has an impossible year'); END IF;
    RETURN jsonb_build_object('v', to_char(d, 'YYYY-MM-DD'));
  ELSIF p_typ IN ('n', 'i') THEN
    s := replace(s, ',', '');
    IF s !~ '^-?\d+(\.\d+)?$' AND s !~ '^-?\.\d+$' THEN RETURN jsonb_build_object('e', 'is not a number'); END IF;
    IF s::numeric < 0 THEN RETURN jsonb_build_object('e', 'cannot be negative'); END IF;
    IF p_typ = 'i' AND s::numeric <> trunc(s::numeric) THEN RETURN jsonb_build_object('e', 'must be a whole number'); END IF;
    IF s::numeric >= 1e10 THEN RETURN jsonb_build_object('e', 'is too large'); END IF;
    RETURN jsonb_build_object('v', CASE WHEN p_typ = 'i' THEN to_jsonb(s::numeric::int) ELSE to_jsonb(trim_scale(s::numeric)) END);
  ELSIF p_typ = 'b' THEN
    IF upper(s) IN ('TRUE', 'YES', 'Y', '1') THEN RETURN jsonb_build_object('v', true); END IF;
    IF upper(s) IN ('FALSE', 'NO', 'N', '0') THEN RETURN jsonb_build_object('v', false); END IF;
    RETURN jsonb_build_object('e', 'must be yes or no');
  ELSIF p_typ = 'c' THEN
    SELECT x INTO c FROM unnest(public.import_orders_choices(p_choice)) x WHERE upper(x) = upper(s) LIMIT 1;
    IF c IS NULL THEN RETURN jsonb_build_object('e', 'must be one of: ' || array_to_string(public.import_orders_choices(p_choice), ', ')); END IF;
    RETURN jsonb_build_object('v', c);
  ELSIF p_typ = 'k' THEN
    c := public.import_orders_digits(s);
    IF c IS NULL THEN RETURN jsonb_build_object('e', 'has no number in it'); END IF;
    RETURN jsonb_build_object('v', c);
  ELSIF p_typ = 'u' THEN
    RETURN jsonb_build_object('v', upper(s));
  END IF;
  RETURN jsonb_build_object('v', s);
END $$;

-- The values of one row that belong to one table: {patch: {col: value}, errors: [...]}.
-- A key that is absent is left alone; null/blank clears only when p_clear (grid saves).
CREATE OR REPLACE FUNCTION public.import_orders_patch(p_kind text, p_lvl text, p_row jsonb, p_clear boolean)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  s record;
  v_patch jsonb := '{}';
  v_err text[] := '{}';
  v_raw jsonb;
  v_txt text;
  v_res jsonb;
BEGIN
  FOR s IN SELECT * FROM public.import_orders_spec() x WHERE x.kind = p_kind AND x.lvl = p_lvl LOOP
    IF NOT (p_row ? s.col) THEN CONTINUE; END IF;
    v_raw := p_row -> s.col;
    IF s.typ = 'j' THEN
      IF jsonb_typeof(v_raw) IN ('object', 'array') THEN v_patch := v_patch || jsonb_build_object(s.col, v_raw); END IF;
      CONTINUE;
    END IF;
    v_txt := CASE WHEN jsonb_typeof(v_raw) = 'null' THEN NULL ELSE v_raw #>> '{}' END;
    v_res := public.import_orders_val(s.typ, s.choice, v_txt);
    IF v_res ? 'e' THEN
      v_err := v_err || format('%s "%s" %s', s.label, left(v_txt, 40), v_res->>'e');
    ELSIF jsonb_typeof(v_res->'v') = 'null' THEN
      IF p_clear THEN v_patch := v_patch || jsonb_build_object(s.col, NULL); END IF;
    ELSE
      v_patch := v_patch || jsonb_build_object(s.col, v_res->'v');
    END IF;
  END LOOP;
  RETURN jsonb_build_object('patch', v_patch, 'errors', to_jsonb(v_err));
END $$;

-- [{field, old, new}] for the columns that differ (the original-file json shows as "changed").
CREATE OR REPLACE FUNCTION public.import_orders_diff(p_old jsonb, p_new jsonb, p_cols text[])
RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'field', c,
           'old', CASE WHEN c = 'legacy_data' THEN NULL ELSE p_old -> c END,
           'new', CASE WHEN c = 'legacy_data' THEN to_jsonb('changed'::text) ELSE p_new -> c END) ORDER BY c), '[]'::jsonb)
    FROM unnest(p_cols) c
   WHERE (p_old -> c) IS DISTINCT FROM (p_new -> c)
$$;

CREATE OR REPLACE FUNCTION public.import_orders_uniq(p text[])
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(array_agg(x ORDER BY o), '{}') FROM (SELECT x, min(o) o FROM unnest(p) WITH ORDINALITY u(x, o) GROUP BY x) y
$$;

-- The SKU as written in the SKU master (case-insensitive), else as given.
CREATE OR REPLACE FUNCTION public.import_orders_sku(p text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT im.product_code FROM public.item_master im
                    WHERE upper(btrim(im.product_code)) = upper(public.import_orders_squash(p)) LIMIT 1),
                  upper(public.import_orders_squash(p)))
$$;

CREATE OR REPLACE FUNCTION public.import_orders_sku_known(p text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.item_master im WHERE upper(btrim(im.product_code)) = upper(btrim(p)))
$$;

CREATE OR REPLACE FUNCTION public.import_orders_begin(p_source text, p_file_name text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  IF p_source IS NULL OR p_source NOT IN ('upload', 'grid', 'bulk action', 'undo') THEN RAISE EXCEPTION 'Unknown source %', p_source; END IF;
  PERFORM set_config('import_orders.source', p_source, true);
  PERFORM set_config('import_orders.file_name', coalesce(p_file_name, ''), true);
  PERFORM set_config('import_orders.upload_id', '', true);
END $$;

-- An upload record; history rows written after this carry its id.
CREATE OR REPLACE FUNCTION public.import_orders_start_upload(p_kind text, p_file_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid;
BEGIN
  INSERT INTO public.import_uploads (kind, file_name, created_by) VALUES (p_kind, p_file_name, auth.uid()) RETURNING id INTO v;
  PERFORM set_config('import_orders.upload_id', v::text, true);
  RETURN v;
END $$;

-- Keep the record only if the upload changed something.
CREATE OR REPLACE FUNCTION public.import_orders_finish_upload(p_id uuid, p_summary jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM set_config('import_orders.upload_id', '', true);
  IF p_id IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.import_orders_history WHERE upload_id = p_id) THEN
    DELETE FROM public.import_uploads WHERE id = p_id;
    RETURN NULL;
  END IF;
  UPDATE public.import_uploads SET summary = p_summary WHERE id = p_id;
  RETURN p_id;
END $$;

-- Supplier names in the file → supplier ids, in temp table _io_sup (alias_key, name, supplier_id, created).
-- Known spelling → its supplier. Otherwise the user's answer in opts.suppliers, else a new supplier.
CREATE OR REPLACE FUNCTION public.import_orders_resolve_suppliers(p_names text[], p_decisions jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r record;
  v_id uuid;
  v_target text;
  v_pass int;
BEGIN
  DROP TABLE IF EXISTS _io_sup;
  CREATE TEMP TABLE _io_sup (alias_key text PRIMARY KEY, name text, supplier_id uuid, created boolean DEFAULT false) ON COMMIT DROP;
  INSERT INTO _io_sup (alias_key, name)
  SELECT DISTINCT ON (k) k, n FROM (
    SELECT public.import_orders_alias_key(x) k, public.import_orders_squash(x) n, o FROM unnest(p_names) WITH ORDINALITY u(x, o)) y
   WHERE k IS NOT NULL ORDER BY k, o;
  UPDATE _io_sup s SET supplier_id = a.supplier_id FROM public.import_supplier_aliases a WHERE a.alias_key = s.alias_key;

  -- "Same supplier as <existing>"
  FOR r IN SELECT * FROM _io_sup WHERE supplier_id IS NULL AND (p_decisions -> alias_key ->> 'supplier_id') IS NOT NULL LOOP
    SELECT id INTO v_id FROM public.import_suppliers WHERE id::text = p_decisions -> r.alias_key ->> 'supplier_id';
    IF v_id IS NULL THEN CONTINUE; END IF;
    INSERT INTO public.import_supplier_aliases (alias_key, supplier_id) VALUES (r.alias_key, v_id);
    UPDATE _io_sup SET supplier_id = v_id WHERE alias_key = r.alias_key;
  END LOOP;
  -- New suppliers (no answer, or "a different supplier")
  FOR r IN SELECT * FROM _io_sup WHERE supplier_id IS NULL AND (p_decisions -> alias_key ->> 'same_as') IS NULL ORDER BY name LOOP
    INSERT INTO public.import_suppliers (name) VALUES (r.name) RETURNING id INTO v_id;
    INSERT INTO public.import_supplier_aliases (alias_key, supplier_id) VALUES (r.alias_key, v_id);
    UPDATE _io_sup SET supplier_id = v_id, created = true WHERE alias_key = r.alias_key;
  END LOOP;
  -- "Same supplier as <another name in this file>" (a chain is followed a few steps)
  FOR v_pass IN 1..4 LOOP
    FOR r IN SELECT * FROM _io_sup WHERE supplier_id IS NULL LOOP
      v_target := public.import_orders_alias_key(p_decisions -> r.alias_key ->> 'same_as');
      SELECT supplier_id INTO v_id FROM _io_sup WHERE alias_key = v_target;
      IF v_id IS NULL THEN
        SELECT supplier_id INTO v_id FROM public.import_supplier_aliases WHERE alias_key = v_target;
      END IF;
      IF v_id IS NOT NULL THEN
        INSERT INTO public.import_supplier_aliases (alias_key, supplier_id) VALUES (r.alias_key, v_id);
        UPDATE _io_sup SET supplier_id = v_id WHERE alias_key = r.alias_key;
      END IF;
    END LOOP;
  END LOOP;
  FOR r IN SELECT * FROM _io_sup WHERE supplier_id IS NULL ORDER BY name LOOP
    INSERT INTO public.import_suppliers (name) VALUES (r.name) RETURNING id INTO v_id;
    INSERT INTO public.import_supplier_aliases (alias_key, supplier_id) VALUES (r.alias_key, v_id);
    UPDATE _io_sup SET supplier_id = v_id, created = true WHERE alias_key = r.alias_key;
  END LOOP;
END $$;

-- ── Orders ───────────────────────────────────────────────────────────────────
-- Row keys: line, row_id (order line id from an export / the grid), last_updated_at,
-- supplier_name, and the fields of import_orders_spec('orders').

CREATE OR REPLACE FUNCTION public.import_orders_save_orders(p_rows jsonb, p_opts jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_src text := coalesce(p_opts->>'source', 'upload');
  v_dry boolean := coalesce((p_opts->>'dry_run')::boolean, true);
  v_confirm boolean := coalesce((p_opts->>'confirm_stale')::boolean, false);
  v_clear boolean := coalesce(p_opts->>'source', 'upload') <> 'upload';
  v_out jsonb;
  v_saved boolean := false;
  v_sum jsonb;
  r record;
  g record;
  c record;
  v_ord public.import_orders%ROWTYPE;
  v_new_ord public.import_orders%ROWTYPE;
  v_line public.import_order_lines%ROWTYPE;
  v_new_line public.import_order_lines%ROWTYPE;
  v_patch jsonb;
  v_changes jsonb;
  v_cols text[];
  v_sku text;
  v_desc text;
  v_key text;
  v_no int;
  v_vals text[];
  v_calc date;
  v_warn text[];
  v_last record;
  v_shipped numeric;
  v_upload uuid;
BEGIN
  PERFORM public.import_orders_begin(v_src, p_opts->>'file_name');
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'rows must be a list'; END IF;
  IF jsonb_array_length(p_rows) > 5000 THEN RAISE EXCEPTION 'Upload at most 5,000 rows at a time'; END IF;

  DROP TABLE IF EXISTS _io_in;
  CREATE TEMP TABLE _io_in (
    seq int PRIMARY KEY, line int, rw jsonb,
    pi_key text, sup_key text, supplier_id uuid,
    o_patch jsonb DEFAULT '{}', l_patch jsonb DEFAULT '{}',
    order_id uuid, line_id uuid, row_line_id uuid, gk text, first_of_group boolean DEFAULT false,
    sku text, item_key text, line_no int,
    errors text[] DEFAULT '{}', warnings text[] DEFAULT '{}',
    action text, changes jsonb DEFAULT '[]', stale_candidate boolean DEFAULT false, stale boolean DEFAULT false,
    label text
  ) ON COMMIT DROP;

  BEGIN
    IF v_src = 'upload' THEN v_upload := public.import_orders_start_upload('orders', p_opts->>'file_name'); END IF;
    INSERT INTO _io_in (seq, line, rw)
    SELECT o, coalesce(nullif(e->>'line', '')::int, o::int), e FROM jsonb_array_elements(p_rows) WITH ORDINALITY x(e, o);

    -- Values
    UPDATE _io_in SET o_patch = x.p1->'patch', l_patch = x.p2->'patch',
      errors = ARRAY(SELECT jsonb_array_elements_text(x.p1->'errors')) || ARRAY(SELECT jsonb_array_elements_text(x.p2->'errors'))
      FROM (SELECT seq, public.import_orders_patch('orders', 'order', rw, v_clear) p1, public.import_orders_patch('orders', 'line', rw, v_clear) p2 FROM _io_in) x
     WHERE x.seq = _io_in.seq;
    UPDATE _io_in SET
      pi_key = public.import_orders_pi_key(rw->>'pi_number'),
      sup_key = public.import_orders_alias_key(rw->>'supplier_name');
    -- "NEW SKU", "NA" … mean no SKU yet
    UPDATE _io_in SET l_patch = jsonb_set(l_patch, '{sku}', 'null'::jsonb)
     WHERE l_patch ? 'sku' AND public.import_orders_sku_blank(l_patch->>'sku');
    UPDATE _io_in SET l_patch = l_patch - 'sku'
     WHERE l_patch ? 'sku' AND jsonb_typeof(l_patch->'sku') = 'null' AND NOT v_clear;
    UPDATE _io_in SET l_patch = jsonb_set(l_patch, '{sku}', to_jsonb(public.import_orders_sku(l_patch->>'sku')))
     WHERE jsonb_typeof(l_patch->'sku') = 'string';

    -- Existing line from row_id
    UPDATE _io_in SET errors = errors || 'row_id is not valid'::text
     WHERE nullif(rw->>'row_id', '') IS NOT NULL AND (rw->>'row_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    UPDATE _io_in i SET row_line_id = l.id, line_id = l.id, order_id = l.import_order_id
      FROM public.import_order_lines l
     WHERE (i.rw->>'row_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND l.id = (i.rw->>'row_id')::uuid;
    UPDATE _io_in SET errors = errors || 'This row_id is not in the dashboard any more (clear it to add the row as new)'::text
     WHERE nullif(rw->>'row_id', '') IS NOT NULL AND row_line_id IS NULL AND (rw->>'row_id') ~* '^[0-9a-f-]{36}$';
    -- Exported rows changed in the dashboard after the export
    UPDATE _io_in i SET stale_candidate = true
      FROM public.import_order_lines l JOIN public.import_orders o ON o.id = l.import_order_id
     WHERE l.id = i.row_line_id AND nullif(i.rw->>'last_updated_at', '') IS NOT NULL
       AND greatest(l.updated_at, o.updated_at) > (i.rw->>'last_updated_at')::timestamptz + interval '1 millisecond';

    -- Order from PI
    UPDATE _io_in i SET order_id = o.id FROM public.import_orders o WHERE i.order_id IS NULL AND o.pi_key = i.pi_key;
    UPDATE _io_in SET errors = errors || 'PI Number missing'::text WHERE order_id IS NULL AND pi_key IS NULL;
    UPDATE _io_in SET gk = coalesce(order_id::text, 'PI:' || pi_key);

    -- Suppliers
    PERFORM public.import_orders_resolve_suppliers(
      ARRAY(SELECT rw->>'supplier_name' FROM _io_in WHERE errors = '{}' ORDER BY seq), p_opts->'suppliers');
    UPDATE _io_in i SET supplier_id = s.supplier_id FROM _io_sup s WHERE s.alias_key = i.sup_key;

    -- One PI with two suppliers in the file
    FOR g IN SELECT gk, array_agg(DISTINCT supplier_id) ids FROM _io_in WHERE gk IS NOT NULL AND supplier_id IS NOT NULL GROUP BY gk HAVING count(DISTINCT supplier_id) > 1 LOOP
      UPDATE _io_in SET errors = errors || format('PI %s has two different suppliers in this file: %s',
          coalesce(rw->>'pi_number', ''), (SELECT string_agg(name, ' / ' ORDER BY name) FROM public.import_suppliers WHERE id = ANY (g.ids)))
       WHERE gk = g.gk;
    END LOOP;
    -- PI already saved under another supplier (the grid may correct it; an upload may not)
    UPDATE _io_in i SET errors = errors || format('PI %s is already saved under supplier %s', o.pi_number, s.name)
      FROM public.import_orders o JOIN public.import_suppliers s ON s.id = o.supplier_id
     WHERE o.id = i.order_id AND i.supplier_id IS NOT NULL AND i.supplier_id <> o.supplier_id AND NOT v_clear;
    -- New PI needs a supplier
    UPDATE _io_in SET errors = errors || 'Company Name missing'::text
     WHERE order_id IS NULL AND pi_key IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM _io_in j WHERE j.gk = _io_in.gk AND j.supplier_id IS NOT NULL);

    -- Item key and line no for each row
    UPDATE _io_in i SET
      sku = CASE WHEN i.l_patch ? 'sku' THEN i.l_patch->>'sku' ELSE l.sku END,
      item_key = public.import_orders_item_key(
                   CASE WHEN i.l_patch ? 'sku' THEN i.l_patch->>'sku' ELSE l.sku END,
                   CASE WHEN i.l_patch ? 'product_description' THEN i.l_patch->>'product_description' ELSE l.product_description END),
      line_no = coalesce((i.l_patch->>'line_no')::int, l.line_no, 1)
      FROM public.import_order_lines l
     WHERE l.id = i.row_line_id;
    UPDATE _io_in SET item_key = public.import_orders_item_key(l_patch->>'sku', l_patch->>'product_description'),
                      sku = l_patch->>'sku', line_no = coalesce((l_patch->>'line_no')::int, 1)
     WHERE row_line_id IS NULL;
    UPDATE _io_in SET errors = errors || 'Both SKU and Product Description missing'::text WHERE item_key IS NULL;

    -- Existing line by key; else a saved "NEW SKU" line with the same description now gets its SKU
    UPDATE _io_in i SET line_id = l.id FROM public.import_order_lines l
     WHERE i.line_id IS NULL AND i.order_id IS NOT NULL AND l.import_order_id = i.order_id AND l.item_key = i.item_key AND l.line_no = i.line_no;
    UPDATE _io_in i SET line_id = l.id FROM public.import_order_lines l
     WHERE i.line_id IS NULL AND i.order_id IS NOT NULL AND i.sku IS NOT NULL AND l.import_order_id = i.order_id AND l.sku IS NULL
       AND l.line_no = i.line_no AND l.item_key = public.import_orders_item_key(NULL, i.l_patch->>'product_description')
       AND NOT EXISTS (SELECT 1 FROM _io_in j WHERE j.seq <> i.seq AND j.gk = i.gk AND j.item_key = l.item_key AND j.line_no = l.line_no);

    -- A row with no SKU ("NEW SKU") whose line has since been given its SKU (Needs Linking): same description
    UPDATE _io_in i SET line_id = (SELECT l.id FROM public.import_order_lines l
        WHERE l.import_order_id = i.order_id AND l.line_no = i.line_no AND upper(public.import_orders_squash(l.product_description)) = substr(i.item_key, 6)
          AND l.sku IS NOT NULL AND NOT EXISTS (SELECT 1 FROM _io_in j WHERE j.line_id = l.id) LIMIT 1)
     WHERE i.line_id IS NULL AND i.order_id IS NOT NULL AND i.sku IS NULL AND i.item_key LIKE 'DESC:%'
       AND (SELECT count(*) FROM public.import_order_lines l WHERE l.import_order_id = i.order_id AND l.line_no = i.line_no
              AND upper(public.import_orders_squash(l.product_description)) = substr(i.item_key, 6) AND l.sku IS NOT NULL) = 1;
    -- The same product twice in one PI
    FOR g IN SELECT gk, coalesce(line_id::text, item_key || '#' || line_no) k, array_agg(line ORDER BY seq) lines
               FROM _io_in WHERE gk IS NOT NULL AND item_key IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1 LOOP
      UPDATE _io_in SET errors = errors || format('Rows %s are the same product in one PI — choose Combine, Keep as separate lines or Remove duplicate',
                                                  array_to_string(g.lines, ', '))
       WHERE gk = g.gk AND coalesce(line_id::text, item_key || '#' || line_no) = g.k;
    END LOOP;

    UPDATE _io_in SET first_of_group = true
     WHERE seq IN (SELECT DISTINCT ON (gk) seq FROM _io_in WHERE gk IS NOT NULL ORDER BY gk, seq);
    CREATE INDEX ON _io_in (gk);
    ANALYZE _io_in;
    DROP TABLE IF EXISTS _io_bad;
    CREATE TEMP TABLE _io_bad ON COMMIT DROP AS SELECT DISTINCT gk FROM _io_in WHERE errors <> '{}' AND gk IS NOT NULL;

    -- ── Orders: one per group (PI) ──
    FOR g IN SELECT gk, min(seq) fseq, bool_or(errors <> '{}') bad, (array_agg(order_id))[1] order_id,
                    (array_agg(pi_key ORDER BY seq))[1] pi_key,
                    (array_agg(supplier_id ORDER BY seq) FILTER (WHERE supplier_id IS NOT NULL))[1] supplier_id
               FROM _io_in WHERE gk IS NOT NULL GROUP BY gk LOOP
      IF g.bad THEN CONTINUE; END IF;
      -- Merge the order columns of the group's rows: the first value wins; a different value is a warning.
      -- The group's rows: for each column the first value wins; a different value is a warning.
      SELECT coalesce(jsonb_object_agg(f.key, f.val), '{}') INTO v_patch FROM (
        SELECT DISTINCT ON (e.key) e.key, e.value val FROM _io_in i, jsonb_each(i.o_patch) e WHERE i.gk = g.gk ORDER BY e.key, i.seq) f;
      FOR c IN SELECT e.key, sp.label, array_agg(DISTINCT e.value #>> '{}') vals
                 FROM _io_in i, jsonb_each(i.o_patch) e
                 JOIN public.import_orders_spec() sp ON sp.col = e.key AND sp.lvl = 'order'
                WHERE i.gk = g.gk AND jsonb_typeof(e.value) <> 'null' GROUP BY e.key, sp.label HAVING count(DISTINCT e.value) > 1 LOOP
        UPDATE _io_in SET warnings = warnings || format('PI %s has different %s values in this file (%s) — saved %s',
                  coalesce(v_patch->>'pi_number', g.pi_key), c.label, array_to_string(c.vals, ' / '), v_patch->>c.key)
         WHERE gk = g.gk AND first_of_group;
      END LOOP;
      IF g.supplier_id IS NOT NULL THEN v_patch := v_patch || jsonb_build_object('supplier_id', g.supplier_id); END IF;
      IF v_patch ? 'pi_number' THEN
        IF jsonb_typeof(v_patch->'pi_number') = 'null' THEN v_patch := v_patch - 'pi_number';
        ELSE v_patch := v_patch || jsonb_build_object('pi_key', public.import_orders_pi_key(v_patch->>'pi_number'));
        END IF;
      END IF;

      IF g.order_id IS NULL THEN
        v_new_ord := jsonb_populate_record(NULL::public.import_orders,
                       jsonb_build_object('id', gen_random_uuid(), 'pi_key', g.pi_key) || v_patch);
        INSERT INTO public.import_orders SELECT (v_new_ord).*;
        UPDATE _io_in SET order_id = v_new_ord.id WHERE gk = g.gk;
        UPDATE _io_in SET changes = '[]', action = 'new' WHERE gk = g.gk AND first_of_group;
      ELSE
        SELECT * INTO v_ord FROM public.import_orders WHERE id = g.order_id;
        IF v_patch ? 'pi_key' AND v_patch->>'pi_key' <> v_ord.pi_key
           AND EXISTS (SELECT 1 FROM public.import_orders WHERE pi_key = v_patch->>'pi_key' AND id <> v_ord.id) THEN
          UPDATE _io_in SET errors = errors || format('PI %s already exists', v_patch->>'pi_number') WHERE gk = g.gk AND first_of_group;
          INSERT INTO _io_bad VALUES (g.gk);
          CONTINUE;
        END IF;
        v_new_ord := jsonb_populate_record(v_ord, v_patch);
        v_cols := ARRAY(SELECT jsonb_object_keys(v_patch));
        v_changes := public.import_orders_diff(to_jsonb(v_ord), to_jsonb(v_new_ord), array_remove(v_cols, 'pi_key'));
        IF v_changes <> '[]' THEN
          UPDATE public.import_orders SET pi_number = v_new_ord.pi_number, pi_key = v_new_ord.pi_key, supplier_id = v_new_ord.supplier_id,
            supplier_order_no = v_new_ord.supplier_order_no, order_date = v_new_ord.order_date, po_number = v_new_ord.po_number,
            inco_term = v_new_ord.inco_term, payment_status = v_new_ord.payment_status,
            advance_amount_usd = v_new_ord.advance_amount_usd, advance_payment_date = v_new_ord.advance_payment_date,
            balance_amount_usd = v_new_ord.balance_amount_usd, balance_payment_date = v_new_ord.balance_payment_date
           WHERE id = v_ord.id;
        END IF;
        UPDATE _io_in SET changes = v_changes WHERE gk = g.gk AND first_of_group;
      END IF;
    END LOOP;

    -- ── Lines ──
    FOR r IN SELECT * FROM _io_in WHERE gk IS NOT NULL ORDER BY seq LOOP
      IF r.errors <> '{}' OR EXISTS (SELECT 1 FROM _io_bad b WHERE b.gk = r.gk) THEN CONTINUE; END IF;
      v_patch := r.l_patch || jsonb_build_object('line_no', r.line_no);
      -- NOT NULL columns: a cleared cell keeps the saved value
      IF jsonb_typeof(v_patch->'priority') = 'null' THEN v_patch := v_patch - 'priority'; END IF;
      IF jsonb_typeof(v_patch->'line_state') = 'null' THEN v_patch := v_patch - 'line_state'; END IF;
      IF jsonb_typeof(v_patch->'readiness_confirmed') = 'null' THEN v_patch := v_patch - 'readiness_confirmed'; END IF;
      SELECT * INTO v_ord FROM public.import_orders WHERE id = r.order_id;

      IF r.line_id IS NULL THEN
        v_new_line := jsonb_populate_record(NULL::public.import_order_lines,
          jsonb_build_object('id', gen_random_uuid(), 'import_order_id', r.order_id, 'priority', 'Normal',
                             'readiness_confirmed', false, 'line_state', 'Open') || v_patch);
        v_new_line.item_key := public.import_orders_item_key(v_new_line.sku, v_new_line.product_description);
        INSERT INTO public.import_order_lines SELECT (v_new_line).*;
        UPDATE _io_in SET line_id = v_new_line.id, action = 'new' WHERE seq = r.seq;
      ELSE
        SELECT * INTO v_line FROM public.import_order_lines WHERE id = r.line_id;
        -- An exported calculated readiness date (order date + lead time) is not an entered date.
        IF v_line.est_readiness_date IS NULL AND v_patch ? 'est_readiness_date' AND v_ord.order_date IS NOT NULL THEN
          v_calc := v_ord.order_date + coalesce((v_patch->>'readiness_lead_time_days')::int, v_line.readiness_lead_time_days);
          IF v_calc IS NOT NULL AND (v_patch->>'est_readiness_date')::date = v_calc THEN v_patch := v_patch - 'est_readiness_date'; END IF;
        END IF;
        v_new_line := jsonb_populate_record(v_line, v_patch);
        v_new_line.item_key := public.import_orders_item_key(v_new_line.sku, v_new_line.product_description);
        v_cols := ARRAY(SELECT jsonb_object_keys(v_patch)) || ARRAY['item_key'];
        v_changes := public.import_orders_diff(to_jsonb(v_line), to_jsonb(v_new_line), v_cols);
        IF v_changes <> '[]' THEN
          UPDATE public.import_order_lines SET sku = v_new_line.sku, product_description = v_new_line.product_description,
            item_key = v_new_line.item_key, line_no = v_new_line.line_no, order_qty = v_new_line.order_qty, uom = v_new_line.uom,
            rate_usd = v_new_line.rate_usd, priority = v_new_line.priority, remarks = v_new_line.remarks,
            readiness_lead_time_days = v_new_line.readiness_lead_time_days, est_readiness_date = v_new_line.est_readiness_date,
            readiness_confirmed = v_new_line.readiness_confirmed, line_state = v_new_line.line_state, legacy_data = v_new_line.legacy_data
           WHERE id = v_line.id;
        END IF;
        UPDATE _io_in SET changes = changes || v_changes WHERE seq = r.seq;
        UPDATE _io_in SET action = CASE WHEN action = 'new' THEN 'new' WHEN changes <> '[]' THEN 'update' ELSE 'unchanged' END WHERE seq = r.seq;
      END IF;
    END LOOP;
    UPDATE _io_in SET stale = true WHERE stale_candidate AND action = 'update';

    -- ── Warnings, on the saved state ──
    FOR r IN SELECT i.seq, i.first_of_group, l.*, o.order_date AS o_date, o.inco_term AS o_inco, o.supplier_id AS o_sup, o.pi_number AS o_pi
               FROM _io_in i JOIN public.import_order_lines l ON l.id = i.line_id JOIN public.import_orders o ON o.id = l.import_order_id
              WHERE i.errors = '{}' LOOP
      v_warn := '{}';
      IF r.first_of_group AND r.o_date IS NULL THEN v_warn := v_warn || 'Order Date missing'::text; END IF;
      IF r.first_of_group AND r.o_inco IS NULL THEN v_warn := v_warn || 'Inco Term missing'::text; END IF;
      IF r.order_qty IS NULL THEN v_warn := v_warn || 'Order Qty missing'::text; END IF;
      IF r.rate_usd IS NULL THEN v_warn := v_warn || 'Rate missing'::text; END IF;
      IF r.uom IS NULL THEN v_warn := v_warn || 'UOM missing'::text; END IF;
      IF r.line_state IN ('Open', 'Hold') AND r.est_readiness_date IS NULL AND NOT r.readiness_confirmed
         AND (r.o_date IS NULL OR r.readiness_lead_time_days IS NULL) THEN
        v_warn := v_warn || 'Est. Readiness Date missing'::text;
      END IF;
      IF r.sku IS NULL THEN v_warn := v_warn || 'No SKU assigned yet'::text;
      ELSIF NOT public.import_orders_sku_known(r.sku) THEN v_warn := v_warn || format('SKU %s is not in the SKU master', r.sku);
      END IF;
      IF r.rate_usd IS NOT NULL AND r.sku IS NOT NULL THEN
        SELECT l2.rate_usd, o2.pi_number INTO v_last
          FROM public.import_order_lines l2 JOIN public.import_orders o2 ON o2.id = l2.import_order_id
         WHERE l2.sku = r.sku AND o2.supplier_id = r.o_sup AND l2.id <> r.id AND l2.rate_usd IS NOT NULL AND o2.id <> r.import_order_id
         ORDER BY o2.order_date DESC NULLS LAST, o2.created_at DESC LIMIT 1;
        IF FOUND AND v_last.rate_usd <> r.rate_usd THEN
          v_warn := v_warn || format('Rate %s differs from the last rate %s for this SKU and supplier (PI %s)', trim_scale(r.rate_usd), trim_scale(v_last.rate_usd), v_last.pi_number);
        END IF;
      END IF;
      SELECT t.shipped_qty INTO v_shipped FROM public.import_order_line_totals t WHERE t.order_line_id = r.id;
      IF v_shipped > r.order_qty THEN v_warn := v_warn || format('Total shipped %s is above the order qty %s (all shipments and batches)', trim_scale(v_shipped), trim_scale(r.order_qty)); END IF;
      IF r.est_readiness_date < r.o_date THEN v_warn := v_warn || 'Dates in the wrong order: readiness date is before the order date'::text; END IF;
      UPDATE _io_in SET warnings = warnings || v_warn,
                        label = concat_ws(' · ', r.o_pi, coalesce(r.sku, r.product_description), CASE WHEN r.line_no > 1 THEN 'line ' || r.line_no END)
       WHERE seq = r.seq;
    END LOOP;
    UPDATE _io_in SET label = concat_ws(' · ', rw->>'pi_number', coalesce(nullif(rw->>'sku', ''), rw->>'product_description')) WHERE label IS NULL;

    SELECT jsonb_build_object(
             'rows', coalesce(jsonb_agg(jsonb_build_object('line', line, 'action', CASE WHEN errors <> '{}' THEN 'error' ELSE action END,
                       'key', label, 'row_id', line_id, 'changes', changes, 'errors', to_jsonb(public.import_orders_uniq(errors)),
                       'warnings', to_jsonb(public.import_orders_uniq(warnings)), 'stale', stale) ORDER BY seq), '[]'),
             'summary', jsonb_build_object(
               'rows', count(*),
               'added', count(*) FILTER (WHERE errors = '{}' AND action = 'new'),
               'updated', count(*) FILTER (WHERE errors = '{}' AND action = 'update'),
               'unchanged', count(*) FILTER (WHERE errors = '{}' AND action = 'unchanged'),
               'errors', count(*) FILTER (WHERE errors <> '{}'),
               'warnings', count(*) FILTER (WHERE warnings <> '{}'),
               'stale', count(*) FILTER (WHERE stale),
               'orders_added', (SELECT count(*) FROM public.import_orders o WHERE o.created_at = now()),
               'suppliers_added', (SELECT count(*) FROM _io_sup WHERE created)))
      INTO v_out FROM _io_in;

    IF (v_out->'summary'->>'errors')::int > 0 OR v_dry OR ((v_out->'summary'->>'stale')::int > 0 AND NOT v_confirm) THEN
      RAISE EXCEPTION 'import_orders_rollback';
    END IF;
    v_upload := public.import_orders_finish_upload(v_upload, v_out->'summary');
    v_saved := true;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'import_orders_rollback' THEN RAISE; END IF;
  END;

  v_sum := v_out->'summary';
  RETURN jsonb_build_object('ok', (v_sum->>'errors')::int = 0, 'saved', v_saved,
           'needs_confirm', (v_sum->>'stale')::int > 0 AND NOT v_confirm AND (v_sum->>'errors')::int = 0,
           'upload_id', CASE WHEN v_saved THEN v_upload END,
           'summary', v_sum, 'rows', v_out->'rows');
END $$;

-- ── Linking a shipment line to an order line ─────────────────────────────────
-- In this order, stopping at the first single match:
--   1. PI Number + item. "XH20260522-FY8-3" = PI XH20260522-FY8 batch 3, but only if the shorter PI exists.
--   2. Supplier + Order No. + item.
--   3. Supplier invoice number, read like a PI, + item.
-- Returns {order_line_id, step} or {order_ids: [orders found but no single item match]}.

CREATE OR REPLACE FUNCTION public.import_orders_pi_orders(p text)
RETURNS uuid[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid[];
BEGIN
  IF public.import_orders_pi_key(p) IS NULL THEN RETURN '{}'; END IF;
  v := ARRAY(SELECT id FROM public.import_orders WHERE pi_key = public.import_orders_pi_key(p));
  IF v = '{}' AND public.import_orders_pi_key(p) ~ '-\d+$' THEN
    v := ARRAY(SELECT id FROM public.import_orders WHERE pi_key = regexp_replace(public.import_orders_pi_key(p), '-\d+$', ''));
  END IF;
  RETURN v;
END $$;

CREATE OR REPLACE FUNCTION public.import_orders_find_link(p_supplier uuid, p_item_key text, p_pi text, p_order_no text, p_invoice text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_orders uuid[];
  v_all uuid[] := '{}';
  v_lines uuid[];
  v_step int;
BEGIN
  FOR v_step IN 1..3 LOOP
    v_orders := CASE v_step
      WHEN 1 THEN public.import_orders_pi_orders(p_pi)
      WHEN 2 THEN CASE WHEN p_supplier IS NOT NULL AND public.import_orders_digits(p_order_no) IS NOT NULL THEN
                    ARRAY(SELECT id FROM public.import_orders WHERE supplier_id = p_supplier AND supplier_order_no = public.import_orders_digits(p_order_no))
                  ELSE '{}' END
      ELSE public.import_orders_pi_orders(p_invoice) END;
    IF v_orders = '{}' THEN CONTINUE; END IF;
    v_all := v_all || v_orders;
    v_lines := ARRAY(SELECT id FROM public.import_order_lines WHERE import_order_id = ANY (v_orders) AND item_key = p_item_key);
    IF array_length(v_lines, 1) = 1 THEN RETURN jsonb_build_object('order_line_id', v_lines[1], 'step', v_step); END IF;
  END LOOP;
  RETURN jsonb_build_object('order_ids', to_jsonb(public.import_orders_uniq(v_all::text[])));
END $$;

-- ── Shipments ────────────────────────────────────────────────────────────────
-- Row keys: line, row_id (shipment line id), last_updated_at, supplier_name, order_line_id (link
-- straight to this order line: Create shipment), not_on_order (true = "Not on an order"), and the
-- fields of import_orders_spec('shipments'). link_pi_number / link_order_no / supplier_invoice_no
-- are used to find the order line.
--
-- One shipment can carry lines of many orders, batches and suppliers. Supplier, batch, invoice and
-- the order reference are saved on each line; mode, dates, MBL, inward … once on the shipment;
-- BOE No / BOE Date in import_shipment_boes (one BOE for the whole shipment unless the file has
-- several, then each BOE belongs to the supplier of its rows).
-- An existing line is found by row_id, else shipment + linked order line + batch + line no, else
-- shipment + order_ref + batch + item + line no, so a line linked by hand is not added again.

CREATE OR REPLACE FUNCTION public.import_orders_save_shipments(p_rows jsonb, p_opts jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_src text := coalesce(p_opts->>'source', 'upload');
  v_dry boolean := coalesce((p_opts->>'dry_run')::boolean, true);
  v_confirm boolean := coalesce((p_opts->>'confirm_stale')::boolean, false);
  v_clear boolean := coalesce(p_opts->>'source', 'upload') <> 'upload';
  v_out jsonb;
  v_saved boolean := false;
  v_sum jsonb;
  v_upload uuid;
  r record;
  g record;
  c record;
  bo record;
  v_sh public.import_shipments%ROWTYPE;
  v_new_sh public.import_shipments%ROWTYPE;
  v_line public.import_shipment_lines%ROWTYPE;
  v_new_line public.import_shipment_lines%ROWTYPE;
  v_boe public.import_shipment_boes%ROWTYPE;
  v_patch jsonb;
  v_changes jsonb;
  v_cols text[];
  v_warn text[];
  v_shipped numeric;
  v_dep date;
  v_arr date;
  v_boe_date date;
  v_nboe int;
  v_bsup uuid;
BEGIN
  PERFORM public.import_orders_begin(v_src, p_opts->>'file_name');
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'rows must be a list'; END IF;
  IF jsonb_array_length(p_rows) > 5000 THEN RAISE EXCEPTION 'Upload at most 5,000 rows at a time'; END IF;

  DROP TABLE IF EXISTS _io_in;
  CREATE TEMP TABLE _io_in (
    seq int PRIMARY KEY, line int, rw jsonb,
    sid text, sup_key text, supplier_id uuid,
    s_patch jsonb DEFAULT '{}', l_patch jsonb DEFAULT '{}', b_patch jsonb DEFAULT '{}',
    shipment_pk uuid, shipment_existed boolean DEFAULT false, line_id uuid, row_line_id uuid, gk text, first_of_group boolean DEFAULT false,
    sku text, item_key text, line_no int, batch text, order_ref text, link_pi text, link_no text, invoice text,
    explicit_line uuid, cand_line uuid, legacy boolean,
    errors text[] DEFAULT '{}', warnings text[] DEFAULT '{}',
    action text, changes jsonb DEFAULT '[]', stale_candidate boolean DEFAULT false, stale boolean DEFAULT false,
    label text
  ) ON COMMIT DROP;

  BEGIN
    IF v_src = 'upload' THEN v_upload := public.import_orders_start_upload('shipments', p_opts->>'file_name'); END IF;
    INSERT INTO _io_in (seq, line, rw)
    SELECT o, coalesce(nullif(e->>'line', '')::int, o::int), e FROM jsonb_array_elements(p_rows) WITH ORDINALITY x(e, o);

    UPDATE _io_in SET s_patch = x.p1->'patch', l_patch = x.p2->'patch', b_patch = x.p3->'patch',
      errors = ARRAY(SELECT jsonb_array_elements_text(x.p1->'errors')) || ARRAY(SELECT jsonb_array_elements_text(x.p2->'errors'))
               || ARRAY(SELECT jsonb_array_elements_text(x.p3->'errors'))
      FROM (SELECT seq, public.import_orders_patch('shipments', 'ship', rw, v_clear) p1, public.import_orders_patch('shipments', 'line', rw, v_clear) p2,
                   public.import_orders_patch('shipments', 'boe', rw, false) p3 FROM _io_in) x
     WHERE x.seq = _io_in.seq;
    UPDATE _io_in SET
      sid = upper(public.import_orders_squash(rw->>'shipment_id')),
      sup_key = public.import_orders_alias_key(rw->>'supplier_name'),
      legacy = coalesce((rw->>'is_legacy')::boolean, false);
    UPDATE _io_in SET l_patch = jsonb_set(l_patch, '{sku}', 'null'::jsonb)
     WHERE l_patch ? 'sku' AND public.import_orders_sku_blank(l_patch->>'sku');
    UPDATE _io_in SET l_patch = l_patch - 'sku'
     WHERE l_patch ? 'sku' AND jsonb_typeof(l_patch->'sku') = 'null' AND NOT v_clear;
    UPDATE _io_in SET l_patch = jsonb_set(l_patch, '{sku}', to_jsonb(public.import_orders_sku(l_patch->>'sku')))
     WHERE jsonb_typeof(l_patch->'sku') = 'string';

    -- Existing line from row_id; exported rows changed in the dashboard after the export
    UPDATE _io_in SET errors = errors || 'row_id is not valid'::text
     WHERE nullif(rw->>'row_id', '') IS NOT NULL AND (rw->>'row_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
    UPDATE _io_in i SET row_line_id = l.id, line_id = l.id, shipment_pk = l.import_shipment_id
      FROM public.import_shipment_lines l
     WHERE (i.rw->>'row_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND l.id = (i.rw->>'row_id')::uuid;
    UPDATE _io_in SET errors = errors || 'This row_id is not in the dashboard any more (clear it to add the row as new)'::text
     WHERE nullif(rw->>'row_id', '') IS NOT NULL AND row_line_id IS NULL AND (rw->>'row_id') ~* '^[0-9a-f-]{36}$';
    UPDATE _io_in i SET stale_candidate = true
      FROM public.import_shipment_lines l JOIN public.import_shipments s ON s.id = l.import_shipment_id
     WHERE l.id = i.row_line_id AND nullif(i.rw->>'last_updated_at', '') IS NOT NULL
       AND greatest(l.updated_at, s.updated_at) > (i.rw->>'last_updated_at')::timestamptz + interval '1 millisecond';

    UPDATE _io_in i SET shipment_pk = s.id FROM public.import_shipments s WHERE i.shipment_pk IS NULL AND s.shipment_id = i.sid;
    UPDATE _io_in SET shipment_existed = shipment_pk IS NOT NULL;
    UPDATE _io_in SET errors = errors || 'Shipment Id missing'::text WHERE shipment_pk IS NULL AND sid IS NULL;
    UPDATE _io_in SET gk = coalesce(shipment_pk::text, 'SH:' || sid);

    -- An explicit order line (Create shipment / Edit shipment) must exist; it also gives the supplier and PI
    UPDATE _io_in SET errors = errors || 'order_line_id is not an order line'::text
     WHERE nullif(rw->>'order_line_id', '') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.import_order_lines l WHERE l.id::text = _io_in.rw->>'order_line_id');
    UPDATE _io_in i SET explicit_line = l.id FROM public.import_order_lines l WHERE l.id::text = i.rw->>'order_line_id';

    -- Suppliers (per line)
    PERFORM public.import_orders_resolve_suppliers(
      ARRAY(SELECT rw->>'supplier_name' FROM _io_in WHERE errors = '{}' ORDER BY seq), p_opts->'suppliers');
    UPDATE _io_in i SET supplier_id = s.supplier_id FROM _io_sup s WHERE s.alias_key = i.sup_key;
    UPDATE _io_in i SET supplier_id = o.supplier_id
      FROM public.import_order_lines l JOIN public.import_orders o ON o.id = l.import_order_id
     WHERE l.id = i.explicit_line AND i.supplier_id IS NULL;
    UPDATE _io_in i SET l_patch = l_patch || jsonb_build_object('link_pi_number', o.pi_number)
      FROM public.import_order_lines l JOIN public.import_orders o ON o.id = l.import_order_id
     WHERE l.id = i.explicit_line AND public.import_orders_squash(i.l_patch->>'link_pi_number') IS NULL;
    UPDATE _io_in SET l_patch = l_patch || jsonb_build_object('supplier_id', supplier_id) WHERE supplier_id IS NOT NULL;
    -- A new line for an order line with no SKU / description typed: take them (and UOM, rate) from the order line
    UPDATE _io_in i SET l_patch = jsonb_strip_nulls(jsonb_build_object('sku', l.sku, 'product_description', l.product_description,
                                    'uom', l.uom, 'rate_usd', l.rate_usd)) || i.l_patch
      FROM public.import_order_lines l
     WHERE l.id = i.explicit_line AND i.row_line_id IS NULL
       AND public.import_orders_squash(i.l_patch->>'sku') IS NULL AND public.import_orders_squash(i.l_patch->>'product_description') IS NULL;

    -- Effective line values (the saved line's value when the row leaves a cell out)
    UPDATE _io_in i SET
      supplier_id = coalesce(i.supplier_id, CASE WHEN i.l_patch ? 'supplier_id' THEN NULL ELSE l.supplier_id END),
      sku = CASE WHEN i.l_patch ? 'sku' THEN i.l_patch->>'sku' ELSE l.sku END,
      item_key = public.import_orders_item_key(
                   CASE WHEN i.l_patch ? 'sku' THEN i.l_patch->>'sku' ELSE l.sku END,
                   CASE WHEN i.l_patch ? 'product_description' THEN i.l_patch->>'product_description' ELSE l.product_description END),
      line_no = coalesce((i.l_patch->>'line_no')::int, l.line_no, 1),
      batch = CASE WHEN i.l_patch ? 'batch' THEN coalesce(i.l_patch->>'batch', '') ELSE l.batch END,
      link_pi = CASE WHEN i.l_patch ? 'link_pi_number' THEN i.l_patch->>'link_pi_number' ELSE l.link_pi_number END,
      link_no = CASE WHEN i.l_patch ? 'link_order_no' THEN i.l_patch->>'link_order_no' ELSE l.link_order_no END,
      invoice = CASE WHEN i.l_patch ? 'supplier_invoice_no' THEN i.l_patch->>'supplier_invoice_no' ELSE l.supplier_invoice_no END
      FROM public.import_shipment_lines l
     WHERE l.id = i.row_line_id;
    UPDATE _io_in SET item_key = public.import_orders_item_key(l_patch->>'sku', l_patch->>'product_description'),
                      sku = l_patch->>'sku', line_no = coalesce((l_patch->>'line_no')::int, 1), batch = coalesce(l_patch->>'batch', ''),
                      link_pi = l_patch->>'link_pi_number', link_no = l_patch->>'link_order_no', invoice = l_patch->>'supplier_invoice_no'
     WHERE row_line_id IS NULL;
    UPDATE _io_in SET errors = errors || 'Both SKU and Product Description missing'::text WHERE item_key IS NULL;

    -- "XH20260522-FY8-3" = PI XH20260522-FY8, batch 3 (only when the shorter PI exists and no batch is given)
    UPDATE _io_in SET batch = substring(public.import_orders_pi_key(link_pi) FROM '-(\d+)$')
     WHERE batch = '' AND public.import_orders_pi_key(link_pi) ~ '-\d+$'
       AND NOT EXISTS (SELECT 1 FROM public.import_orders o WHERE o.pi_key = public.import_orders_pi_key(link_pi))
       AND EXISTS (SELECT 1 FROM public.import_orders o WHERE o.pi_key = regexp_replace(public.import_orders_pi_key(link_pi), '-\d+$', ''));
    UPDATE _io_in SET batch = public.import_orders_digits(batch) WHERE batch <> '';
    -- What the file said about the order: PI, else supplier + order no.
    UPDATE _io_in i SET order_ref = coalesce(public.import_orders_pi_key(i.link_pi),
        (SELECT public.import_orders_alias_key(s.name) || '/' || public.import_orders_digits(i.link_no)
           FROM public.import_suppliers s WHERE s.id = i.supplier_id AND public.import_orders_digits(i.link_no) IS NOT NULL), '');

    -- The order line this row belongs to (explicit, else the three linking steps)
    UPDATE _io_in SET cand_line = coalesce(explicit_line,
        (public.import_orders_find_link(supplier_id, item_key, link_pi, link_no, invoice)->>'order_line_id')::uuid)
     WHERE errors = '{}' AND NOT coalesce((rw->>'not_on_order')::boolean, false);

    -- Existing line: linked order line + batch + line no; the unique key; a "NEW SKU" line that now has its SKU
    UPDATE _io_in i SET line_id = (SELECT l.id FROM public.import_shipment_lines l
        WHERE l.import_shipment_id = i.shipment_pk AND l.order_line_id = i.cand_line AND l.batch = i.batch AND l.line_no = i.line_no
        ORDER BY (l.item_key = i.item_key) DESC LIMIT 1)
     WHERE i.line_id IS NULL AND i.shipment_pk IS NOT NULL AND i.cand_line IS NOT NULL;
    UPDATE _io_in i SET line_id = l.id FROM public.import_shipment_lines l
     WHERE i.line_id IS NULL AND i.shipment_pk IS NOT NULL AND l.import_shipment_id = i.shipment_pk
       AND l.order_ref = i.order_ref AND l.batch = i.batch AND l.item_key = i.item_key AND l.line_no = i.line_no;
    UPDATE _io_in i SET line_id = l.id FROM public.import_shipment_lines l
     WHERE i.line_id IS NULL AND i.shipment_pk IS NOT NULL AND i.sku IS NOT NULL AND l.import_shipment_id = i.shipment_pk AND l.sku IS NULL
       AND l.order_ref = i.order_ref AND l.batch = i.batch AND l.line_no = i.line_no
       AND l.item_key = public.import_orders_item_key(NULL, i.l_patch->>'product_description')
       AND NOT EXISTS (SELECT 1 FROM _io_in j WHERE j.seq <> i.seq AND j.gk = i.gk AND j.item_key = l.item_key AND j.line_no = l.line_no
                         AND j.order_ref = l.order_ref AND j.batch = l.batch);
    UPDATE _io_in i SET line_id = (SELECT l.id FROM public.import_shipment_lines l
        WHERE l.import_shipment_id = i.shipment_pk AND l.order_ref = i.order_ref AND l.batch = i.batch AND l.line_no = i.line_no
          AND upper(public.import_orders_squash(l.product_description)) = substr(i.item_key, 6)
          AND l.sku IS NOT NULL AND NOT EXISTS (SELECT 1 FROM _io_in j WHERE j.line_id = l.id) LIMIT 1)
     WHERE i.line_id IS NULL AND i.shipment_pk IS NOT NULL AND i.sku IS NULL AND i.item_key LIKE 'DESC:%'
       AND (SELECT count(*) FROM public.import_shipment_lines l WHERE l.import_shipment_id = i.shipment_pk AND l.order_ref = i.order_ref
              AND l.batch = i.batch AND l.line_no = i.line_no
              AND upper(public.import_orders_squash(l.product_description)) = substr(i.item_key, 6) AND l.sku IS NOT NULL) = 1;
    -- The same product (same order and batch) twice in one shipment
    FOR g IN SELECT gk, coalesce(line_id::text, order_ref || '|' || batch || '|' || item_key || '#' || line_no) k, array_agg(line ORDER BY seq) lines
               FROM _io_in WHERE gk IS NOT NULL AND item_key IS NOT NULL GROUP BY 1, 2 HAVING count(*) > 1 LOOP
      UPDATE _io_in SET errors = errors || format('Rows %s are the same product of the same order and batch in one shipment — choose Combine, Keep as separate lines or Remove duplicate',
                                                  array_to_string(g.lines, ', '))
       WHERE gk = g.gk AND coalesce(line_id::text, order_ref || '|' || batch || '|' || item_key || '#' || line_no) = g.k;
    END LOOP;

    UPDATE _io_in SET first_of_group = true
     WHERE seq IN (SELECT DISTINCT ON (gk) seq FROM _io_in WHERE gk IS NOT NULL ORDER BY gk, seq);
    CREATE INDEX ON _io_in (gk);
    ANALYZE _io_in;
    DROP TABLE IF EXISTS _io_bad;
    CREATE TEMP TABLE _io_bad ON COMMIT DROP AS SELECT DISTINCT gk FROM _io_in WHERE errors <> '{}' AND gk IS NOT NULL;
    -- Suppliers already on each existing shipment (for "a new supplier in a shipment that already exists")
    DROP TABLE IF EXISTS _io_presup;
    CREATE TEMP TABLE _io_presup ON COMMIT DROP AS
      SELECT DISTINCT sl.import_shipment_id, sl.supplier_id FROM public.import_shipment_lines sl
       WHERE sl.import_shipment_id IN (SELECT shipment_pk FROM _io_in WHERE shipment_existed);

    -- ── Shipments: one per Shipment Id ──
    FOR g IN SELECT gk, bool_or(errors <> '{}') bad, (array_agg(shipment_pk))[1] shipment_pk, (array_agg(sid ORDER BY seq))[1] sid
               FROM _io_in WHERE gk IS NOT NULL GROUP BY gk LOOP
      IF g.bad THEN CONTINUE; END IF;
      -- Shipment details: for each column the first value wins; a different value is a warning.
      SELECT coalesce(jsonb_object_agg(f.key, f.val), '{}') INTO v_patch FROM (
        SELECT DISTINCT ON (e.key) e.key, e.value val FROM _io_in i, jsonb_each(i.s_patch) e WHERE i.gk = g.gk ORDER BY e.key, i.seq) f;
      FOR c IN SELECT e.key, sp.label, array_agg(DISTINCT e.value #>> '{}') vals
                 FROM _io_in i, jsonb_each(i.s_patch) e
                 JOIN public.import_orders_spec() sp ON sp.col = e.key AND sp.lvl = 'ship'
                WHERE i.gk = g.gk AND jsonb_typeof(e.value) <> 'null' AND e.key NOT IN ('is_legacy', 'legacy_status')
                GROUP BY e.key, sp.label HAVING count(DISTINCT e.value) > 1 LOOP
        UPDATE _io_in SET warnings = warnings || format('Shipment %s has different %s values in this file (%s) — saved %s',
                  g.sid, c.label, array_to_string(c.vals, ' / '), v_patch->>c.key)
         WHERE gk = g.gk AND first_of_group;
      END LOOP;
      IF jsonb_typeof(v_patch->'shipment_id') = 'null' THEN v_patch := v_patch - 'shipment_id'; END IF;
      IF jsonb_typeof(v_patch->'is_legacy') = 'null' THEN v_patch := v_patch - 'is_legacy'; END IF;

      IF g.shipment_pk IS NULL THEN
        v_new_sh := jsonb_populate_record(NULL::public.import_shipments,
                      jsonb_build_object('id', gen_random_uuid(), 'shipment_id', g.sid, 'is_legacy', false, 'is_cancelled', false) || v_patch);
        INSERT INTO public.import_shipments SELECT (v_new_sh).*;
        UPDATE _io_in SET shipment_pk = v_new_sh.id WHERE gk = g.gk;
        UPDATE _io_in SET action = 'new' WHERE gk = g.gk AND first_of_group;
        IF NOT v_new_sh.is_legacy AND v_new_sh.legacy_status IS NULL AND v_new_sh.est_arrival_date IS NULL AND v_new_sh.actual_arrival_date IS NULL AND v_new_sh.inward_date IS NULL THEN
          UPDATE _io_in SET warnings = warnings || 'New shipment with no Est. Arrival Date'::text WHERE gk = g.gk AND first_of_group;
        END IF;
      ELSE
        SELECT * INTO v_sh FROM public.import_shipments WHERE id = g.shipment_pk;
        IF v_patch ? 'shipment_id' AND v_patch->>'shipment_id' <> v_sh.shipment_id
           AND EXISTS (SELECT 1 FROM public.import_shipments WHERE shipment_id = v_patch->>'shipment_id' AND id <> v_sh.id) THEN
          UPDATE _io_in SET errors = errors || format('Shipment %s already exists', v_patch->>'shipment_id') WHERE gk = g.gk AND first_of_group;
          INSERT INTO _io_bad VALUES (g.gk);
          CONTINUE;
        END IF;
        v_new_sh := jsonb_populate_record(v_sh, v_patch);
        v_changes := public.import_orders_diff(to_jsonb(v_sh), to_jsonb(v_new_sh), ARRAY(SELECT jsonb_object_keys(v_patch)));
        IF v_changes <> '[]' THEN
          UPDATE public.import_shipments SET shipment_id = v_new_sh.shipment_id,
            mode = v_new_sh.mode, load_type = v_new_sh.load_type, port_of_loading = v_new_sh.port_of_loading,
            port_of_discharge = v_new_sh.port_of_discharge, inco_term = v_new_sh.inco_term,
            est_departure_date = v_new_sh.est_departure_date, actual_departure_date = v_new_sh.actual_departure_date,
            est_arrival_date = v_new_sh.est_arrival_date, actual_arrival_date = v_new_sh.actual_arrival_date,
            mbl_no = v_new_sh.mbl_no, hbl_no = v_new_sh.hbl_no,
            inward_date = v_new_sh.inward_date, forwarder = v_new_sh.forwarder, cha = v_new_sh.cha, warehouse = v_new_sh.warehouse,
            is_legacy = v_new_sh.is_legacy, legacy_status = v_new_sh.legacy_status
           WHERE id = v_sh.id;
        END IF;
        UPDATE _io_in SET changes = v_changes WHERE gk = g.gk AND first_of_group;
      END IF;

      -- BOEs of this shipment from the file. One BOE No in the shipment = the whole shipment; several =
      -- each belongs to the supplier of its rows. A blank BOE Date keeps the saved one.
      SELECT count(*) INTO v_nboe FROM (
        SELECT upper(b_patch->>'boe_no') FROM _io_in WHERE gk = g.gk AND b_patch->>'boe_no' IS NOT NULL
        UNION SELECT upper(x.boe_no) FROM public.import_shipment_boes x WHERE x.import_shipment_id = (SELECT shipment_pk FROM _io_in WHERE gk = g.gk LIMIT 1)) y;
      FOR bo IN SELECT upper(b_patch->>'boe_no') no, min(seq) fseq,
                      (array_agg(b_patch->>'boe_date' ORDER BY seq) FILTER (WHERE b_patch->>'boe_date' IS NOT NULL))[1] dt,
                      array_agg(DISTINCT supplier_id) FILTER (WHERE supplier_id IS NOT NULL) sups, (array_agg(shipment_pk))[1] spk
                 FROM _io_in WHERE gk = g.gk AND b_patch->>'boe_no' IS NOT NULL GROUP BY 1 LOOP
        SELECT * INTO v_boe FROM public.import_shipment_boes WHERE import_shipment_id = bo.spk AND upper(boe_no) = bo.no;
        IF NOT FOUND THEN
          v_bsup := CASE WHEN v_nboe > 1 AND array_length(bo.sups, 1) = 1 THEN bo.sups[1] END;
          INSERT INTO public.import_shipment_boes (import_shipment_id, supplier_id, boe_no, boe_date) VALUES (bo.spk, v_bsup, bo.no, bo.dt::date);
          UPDATE _io_in SET changes = changes || jsonb_build_array(jsonb_build_object('field', 'BOE ' || bo.no, 'old', NULL, 'new', coalesce(bo.dt, 'added')))
           WHERE seq = bo.fseq AND action IS DISTINCT FROM 'new';
        ELSIF bo.dt IS NOT NULL AND v_boe.boe_date IS DISTINCT FROM bo.dt::date THEN
          UPDATE public.import_shipment_boes SET boe_date = bo.dt::date WHERE id = v_boe.id;
          UPDATE _io_in SET changes = changes || jsonb_build_array(jsonb_build_object('field', 'BOE ' || bo.no || ' date', 'old', v_boe.boe_date, 'new', bo.dt))
           WHERE seq = bo.fseq;
        END IF;
      END LOOP;
      -- A BOE Date with no BOE No: goes on the shipment's only BOE
      FOR bo IN SELECT seq, b_patch->>'boe_date' dt, shipment_pk spk FROM _io_in
                WHERE gk = g.gk AND b_patch->>'boe_no' IS NULL AND b_patch->>'boe_date' IS NOT NULL ORDER BY seq LOOP
        IF (SELECT count(*) FROM public.import_shipment_boes WHERE import_shipment_id = bo.spk) = 1 THEN
          SELECT * INTO v_boe FROM public.import_shipment_boes WHERE import_shipment_id = bo.spk;
          IF v_boe.boe_date IS DISTINCT FROM bo.dt::date THEN
            UPDATE public.import_shipment_boes SET boe_date = bo.dt::date WHERE id = v_boe.id;
            UPDATE _io_in SET changes = changes || jsonb_build_array(jsonb_build_object('field', 'BOE ' || v_boe.boe_no || ' date', 'old', v_boe.boe_date, 'new', bo.dt))
             WHERE seq = bo.seq;
          END IF;
        ELSE
          UPDATE _io_in SET warnings = warnings || 'BOE Date given without a BOE No — not saved'::text WHERE seq = bo.seq;
        END IF;
      END LOOP;
    END LOOP;

    -- ── Lines ──
    FOR r IN SELECT * FROM _io_in WHERE gk IS NOT NULL ORDER BY seq LOOP
      IF r.errors <> '{}' OR EXISTS (SELECT 1 FROM _io_bad b WHERE b.gk = r.gk) THEN CONTINUE; END IF;
      v_patch := r.l_patch || jsonb_build_object('line_no', r.line_no, 'batch', r.batch, 'order_ref', r.order_ref);

      IF r.line_id IS NULL THEN
        v_new_line := jsonb_populate_record(NULL::public.import_shipment_lines,
          jsonb_build_object('id', gen_random_uuid(), 'import_shipment_id', r.shipment_pk, 'link_status', 'Needs linking') || v_patch);
      ELSE
        SELECT * INTO v_line FROM public.import_shipment_lines WHERE id = r.line_id;
        v_new_line := jsonb_populate_record(v_line, v_patch);
      END IF;
      v_new_line.item_key := public.import_orders_item_key(v_new_line.sku, v_new_line.product_description);

      -- Link: an explicit order line or "Not on an order" from the row; otherwise the order line found,
      -- while the line still needs linking (a line linked or marked by a person is kept).
      IF r.explicit_line IS NOT NULL THEN
        v_new_line.order_line_id := r.explicit_line; v_new_line.link_status := 'Linked';
      ELSIF coalesce((r.rw->>'not_on_order')::boolean, false) THEN
        v_new_line.order_line_id := NULL; v_new_line.link_status := 'Not on an order';
      ELSIF v_new_line.link_status = 'Needs linking' AND r.cand_line IS NOT NULL THEN
        v_new_line.order_line_id := r.cand_line; v_new_line.link_status := 'Linked';
      END IF;

      IF r.line_id IS NULL THEN
        INSERT INTO public.import_shipment_lines SELECT (v_new_line).*;
        UPDATE _io_in SET line_id = v_new_line.id, action = 'new' WHERE seq = r.seq;
      ELSE
        v_cols := ARRAY(SELECT jsonb_object_keys(v_patch)) || ARRAY['item_key', 'order_line_id', 'link_status'];
        v_changes := public.import_orders_diff(to_jsonb(v_line), to_jsonb(v_new_line), v_cols);
        IF v_changes <> '[]' THEN
          UPDATE public.import_shipment_lines SET order_line_id = v_new_line.order_line_id, supplier_id = v_new_line.supplier_id,
            order_ref = v_new_line.order_ref, batch = v_new_line.batch, sku = v_new_line.sku,
            product_description = v_new_line.product_description, item_key = v_new_line.item_key, line_no = v_new_line.line_no,
            category = v_new_line.category, dispatched_qty = v_new_line.dispatched_qty, uom = v_new_line.uom,
            rate_usd = v_new_line.rate_usd, inward_qty = v_new_line.inward_qty,
            supplier_invoice_no = v_new_line.supplier_invoice_no, supplier_invoice_date = v_new_line.supplier_invoice_date,
            link_pi_number = v_new_line.link_pi_number, link_order_no = v_new_line.link_order_no,
            link_status = v_new_line.link_status, legacy_data = v_new_line.legacy_data
           WHERE id = v_line.id;
        END IF;
        UPDATE _io_in SET changes = changes || v_changes WHERE seq = r.seq;
        UPDATE _io_in SET action = CASE WHEN action = 'new' THEN 'new' WHEN changes <> '[]' THEN 'update' ELSE 'unchanged' END WHERE seq = r.seq;
      END IF;
    END LOOP;
    UPDATE _io_in SET action = 'update' WHERE action = 'unchanged' AND changes <> '[]';
    UPDATE _io_in SET stale = true WHERE stale_candidate AND action = 'update';

    -- ── Warnings, on the saved state ──
    FOR r IN SELECT i.seq, i.first_of_group, i.shipment_existed, sl.*, s.shipment_id AS s_id, s.est_departure_date, s.actual_departure_date,
                    s.est_arrival_date, s.actual_arrival_date, s.inward_date, s.is_cancelled,
                    ol.order_qty AS o_qty, ol.rate_usd AS o_rate, o.pi_number AS o_pi, o.id AS o_id
               FROM _io_in i JOIN public.import_shipment_lines sl ON sl.id = i.line_id
               JOIN public.import_shipments s ON s.id = sl.import_shipment_id
               LEFT JOIN public.import_order_lines ol ON ol.id = sl.order_line_id
               LEFT JOIN public.import_orders o ON o.id = ol.import_order_id
              WHERE i.errors = '{}' LOOP
      v_warn := '{}';
      IF r.supplier_id IS NULL THEN v_warn := v_warn || 'Company Name missing'::text; END IF;
      IF r.sku IS NULL THEN v_warn := v_warn || 'No SKU assigned yet'::text;
      ELSIF NOT public.import_orders_sku_known(r.sku) THEN v_warn := v_warn || format('SKU %s is not in the SKU master', r.sku);
      END IF;
      IF r.link_status = 'Needs linking' THEN v_warn := v_warn || 'Needs linking: no single order line found'::text; END IF;
      IF r.order_line_id IS NOT NULL THEN
        SELECT t.shipped_qty INTO v_shipped FROM public.import_order_line_totals t WHERE t.order_line_id = r.order_line_id;
        IF v_shipped > r.o_qty THEN
          v_warn := v_warn || format('Total shipped %s is above the order qty %s (PI %s, all shipments and batches)', trim_scale(v_shipped), trim_scale(r.o_qty), r.o_pi);
        END IF;
        IF r.rate_usd IS NOT NULL AND r.o_rate IS NOT NULL AND r.rate_usd <> r.o_rate THEN
          v_warn := v_warn || format('Rate %s differs from the order rate %s (PI %s)', trim_scale(r.rate_usd), trim_scale(r.o_rate), r.o_pi);
        END IF;
      END IF;
      IF r.shipment_existed AND r.supplier_id IS NOT NULL
         AND EXISTS (SELECT 1 FROM _io_presup p WHERE p.import_shipment_id = r.import_shipment_id)
         AND NOT EXISTS (SELECT 1 FROM _io_presup p WHERE p.import_shipment_id = r.import_shipment_id AND p.supplier_id = r.supplier_id) THEN
        v_warn := v_warn || format('A new supplier (%s) in shipment %s, which already exists', (SELECT name FROM public.import_suppliers WHERE id = r.supplier_id), r.s_id);
      END IF;
      IF r.batch <> '' AND EXISTS (
           SELECT 1 FROM public.import_shipment_lines x
             JOIN public.import_shipments xs ON xs.id = x.import_shipment_id AND NOT xs.is_cancelled
             LEFT JOIN public.import_order_lines xl ON xl.id = x.order_line_id
            WHERE x.import_shipment_id <> r.import_shipment_id AND x.batch = r.batch
              AND ((r.order_ref <> '' AND x.order_ref = r.order_ref) OR (r.o_id IS NOT NULL AND xl.import_order_id = r.o_id))) THEN
        v_warn := v_warn || format('Batch %s of %s is also in another shipment', r.batch, coalesce(r.o_pi, r.order_ref));
      END IF;
      IF r.first_of_group THEN
        SELECT min(boe_date), count(*) INTO v_boe_date, v_nboe FROM public.import_shipment_boes WHERE import_shipment_id = r.import_shipment_id;
        v_dep := coalesce(r.actual_departure_date, r.est_departure_date);
        v_arr := coalesce(r.actual_arrival_date, r.est_arrival_date);
        IF v_arr < v_dep THEN v_warn := v_warn || 'Dates in the wrong order: arrival is before departure'::text; END IF;
        IF v_boe_date < v_dep THEN v_warn := v_warn || 'Dates in the wrong order: BOE date is before departure'::text; END IF;
        IF r.inward_date < coalesce(v_boe_date, v_arr, v_dep) THEN v_warn := v_warn || 'Dates in the wrong order: inward date is before BOE / arrival'::text; END IF;
        IF r.inward_date IS NOT NULL AND v_nboe = 0 THEN v_warn := v_warn || 'Inward date with no BOE'::text; END IF;
      END IF;
      UPDATE _io_in SET warnings = warnings || v_warn,
                        label = concat_ws(' · ', r.s_id, coalesce(r.o_pi, nullif(r.order_ref, '')), CASE WHEN r.batch <> '' THEN 'batch ' || r.batch END,
                                          coalesce(r.sku, r.product_description), CASE WHEN r.line_no > 1 THEN 'line ' || r.line_no END)
       WHERE seq = r.seq;
    END LOOP;
    UPDATE _io_in SET label = concat_ws(' · ', rw->>'shipment_id', coalesce(nullif(rw->>'sku', ''), rw->>'product_description')) WHERE label IS NULL;

    SELECT jsonb_build_object(
             'rows', coalesce(jsonb_agg(jsonb_build_object('line', i.line, 'action', CASE WHEN i.errors <> '{}' THEN 'error' ELSE i.action END,
                       'key', i.label, 'row_id', i.line_id, 'changes', i.changes, 'errors', to_jsonb(public.import_orders_uniq(i.errors)),
                       'warnings', to_jsonb(public.import_orders_uniq(i.warnings)), 'stale', i.stale,
                       'link_status', sl.link_status) ORDER BY i.seq), '[]'),
             'summary', jsonb_build_object(
               'rows', count(*),
               'added', count(*) FILTER (WHERE i.errors = '{}' AND i.action = 'new'),
               'updated', count(*) FILTER (WHERE i.errors = '{}' AND i.action = 'update'),
               'unchanged', count(*) FILTER (WHERE i.errors = '{}' AND i.action = 'unchanged'),
               'errors', count(*) FILTER (WHERE i.errors <> '{}'),
               'warnings', count(*) FILTER (WHERE i.warnings <> '{}'),
               'stale', count(*) FILTER (WHERE i.stale),
               'linked', count(*) FILTER (WHERE sl.link_status = 'Linked'),
               'needs_linking', count(*) FILTER (WHERE sl.link_status = 'Needs linking'),
               'not_on_order', count(*) FILTER (WHERE sl.link_status = 'Not on an order'),
               'shipments_added', (SELECT count(*) FROM import_shipments s WHERE s.created_at = now()),
               'boes_added', (SELECT count(*) FROM import_shipment_boes x WHERE x.created_at = now()),
               'suppliers_added', (SELECT count(*) FROM _io_sup WHERE created)))
      INTO v_out FROM _io_in i LEFT JOIN public.import_shipment_lines sl ON sl.id = i.line_id;

    IF (v_out->'summary'->>'errors')::int > 0 OR v_dry OR ((v_out->'summary'->>'stale')::int > 0 AND NOT v_confirm) THEN
      RAISE EXCEPTION 'import_orders_rollback';
    END IF;
    v_upload := public.import_orders_finish_upload(v_upload, v_out->'summary');
    v_saved := true;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'import_orders_rollback' THEN RAISE; END IF;
  END;

  v_sum := v_out->'summary';
  RETURN jsonb_build_object('ok', (v_sum->>'errors')::int = 0, 'saved', v_saved,
           'needs_confirm', (v_sum->>'stale')::int > 0 AND NOT v_confirm AND (v_sum->>'errors')::int = 0,
           'upload_id', CASE WHEN v_saved THEN v_upload END,
           'summary', v_sum, 'rows', v_out->'rows');
END $$;

-- ── Needs Linking: link, "Not on an order", back to "Needs linking" ─────────
-- items: [{shipment_line_id, order_line_id?, not_on_order?, fill_sku?}]
--   order_line_id         link to that order line
--   not_on_order = true   spare parts, samples, moulds …
--   neither               back to Needs linking
--   fill_sku = true       the order line has no SKU yet ("NEW SKU"): give it the shipment line's SKU
CREATE OR REPLACE FUNCTION public.import_orders_link(p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  it jsonb;
  v_sl public.import_shipment_lines%ROWTYPE;
  v_ol public.import_order_lines%ROWTYPE;
  v_n int := 0;
  v_filled int := 0;
  v_key text;
BEGIN
  PERFORM public.import_orders_begin('bulk action', NULL);
  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]')) LOOP
    SELECT * INTO v_sl FROM public.import_shipment_lines WHERE id::text = it->>'shipment_line_id';
    IF NOT FOUND THEN RAISE EXCEPTION 'Shipment line % not found', it->>'shipment_line_id'; END IF;
    IF nullif(it->>'order_line_id', '') IS NOT NULL THEN
      SELECT * INTO v_ol FROM public.import_order_lines WHERE id::text = it->>'order_line_id';
      IF NOT FOUND THEN RAISE EXCEPTION 'Order line % not found', it->>'order_line_id'; END IF;
      IF coalesce((it->>'fill_sku')::boolean, false) AND v_ol.sku IS NULL AND v_sl.sku IS NOT NULL THEN
        v_key := public.import_orders_item_key(v_sl.sku, NULL);
        IF EXISTS (SELECT 1 FROM public.import_order_lines WHERE import_order_id = v_ol.import_order_id AND item_key = v_key AND line_no = v_ol.line_no AND id <> v_ol.id) THEN
          RAISE EXCEPTION 'That PI already has a line for SKU %', v_sl.sku;
        END IF;
        UPDATE public.import_order_lines SET sku = v_sl.sku, item_key = v_key WHERE id = v_ol.id;
        v_filled := v_filled + 1;
      END IF;
      UPDATE public.import_shipment_lines SET order_line_id = v_ol.id, link_status = 'Linked' WHERE id = v_sl.id
         AND (order_line_id IS DISTINCT FROM v_ol.id OR link_status <> 'Linked');
    ELSIF coalesce((it->>'not_on_order')::boolean, false) THEN
      UPDATE public.import_shipment_lines SET order_line_id = NULL, link_status = 'Not on an order' WHERE id = v_sl.id AND link_status <> 'Not on an order';
    ELSE
      UPDATE public.import_shipment_lines SET order_line_id = NULL, link_status = 'Needs linking' WHERE id = v_sl.id AND link_status <> 'Needs linking';
    END IF;
    v_n := v_n + 1;
  END LOOP;
  RETURN jsonb_build_object('done', v_n, 'skus_filled', v_filled);
END $$;

-- ── Actions on whole PIs ─────────────────────────────────────────────────────
-- action: payment (values: payment_status, advance_amount_usd, advance_payment_date, balance_amount_usd,
--         balance_payment_date) · readiness (values: est_readiness_date, readiness_confirmed) on lines
--         that are Open or on Hold · hold (Open lines) · close (Open / Hold lines) · reopen (Hold lines)
CREATE OR REPLACE FUNCTION public.import_orders_pi_action(p_pi_keys text[], p_action text, p_values jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_ids uuid[];
  v_p jsonb;
  v_n int := 0;
  v_o public.import_orders%ROWTYPE;
  v_new public.import_orders%ROWTYPE;
  v_d jsonb;
BEGIN
  PERFORM public.import_orders_begin('bulk action', NULL);
  v_ids := ARRAY(SELECT id FROM public.import_orders WHERE pi_key = ANY (ARRAY(SELECT public.import_orders_pi_key(x) FROM unnest(p_pi_keys) x)));
  IF v_ids = '{}' THEN RAISE EXCEPTION 'No PI found'; END IF;
  IF p_action = 'payment' THEN
    v_p := public.import_orders_patch('orders', 'order', p_values - 'pi_number' - 'supplier_order_no' - 'order_date' - 'po_number' - 'inco_term', true);
    IF v_p->'errors' <> '[]' THEN RAISE EXCEPTION '%', v_p->'errors'->>0; END IF;
    FOR v_o IN SELECT * FROM public.import_orders WHERE id = ANY (v_ids) LOOP
      v_new := jsonb_populate_record(v_o, v_p->'patch');
      IF to_jsonb(v_new) <> to_jsonb(v_o) THEN
        UPDATE public.import_orders SET payment_status = v_new.payment_status, advance_amount_usd = v_new.advance_amount_usd,
          advance_payment_date = v_new.advance_payment_date, balance_amount_usd = v_new.balance_amount_usd,
          balance_payment_date = v_new.balance_payment_date WHERE id = v_o.id;
        v_n := v_n + 1;
      END IF;
    END LOOP;
  ELSIF p_action = 'readiness' THEN
    v_d := public.import_orders_val('d', NULL, p_values->>'est_readiness_date');
    IF v_d ? 'e' THEN RAISE EXCEPTION 'Readiness date %', v_d->>'e'; END IF;
    -- no date given = keep each line's date (e.g. only "goods are ready")
    UPDATE public.import_order_lines SET est_readiness_date = coalesce((v_d->>'v')::date, est_readiness_date),
           readiness_confirmed = coalesce((p_values->>'readiness_confirmed')::boolean, readiness_confirmed)
     WHERE import_order_id = ANY (v_ids) AND line_state IN ('Open', 'Hold')
       AND (est_readiness_date IS DISTINCT FROM coalesce((v_d->>'v')::date, est_readiness_date)
            OR readiness_confirmed IS DISTINCT FROM coalesce((p_values->>'readiness_confirmed')::boolean, readiness_confirmed));
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_action = 'hold' THEN
    UPDATE public.import_order_lines SET line_state = 'Hold' WHERE import_order_id = ANY (v_ids) AND line_state = 'Open';
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_action = 'close' THEN
    UPDATE public.import_order_lines SET line_state = 'Closed' WHERE import_order_id = ANY (v_ids) AND line_state IN ('Open', 'Hold');
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_action = 'reopen' THEN
    UPDATE public.import_order_lines SET line_state = 'Open' WHERE import_order_id = ANY (v_ids) AND line_state = 'Hold';
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSE
    RAISE EXCEPTION 'Unknown action %', p_action;
  END IF;
  RETURN jsonb_build_object('pis', array_length(v_ids, 1), 'changed', v_n);
END $$;

-- ── Create / Edit a shipment (one form: details typed once, BOEs, lines) ─────
-- p: { shipment_id, is_new, last_updated_at, confirm_stale,
--      values: { shipment fields },                       null clears a field
--      boes:   [{ id?, boe_no, boe_date, supplier_id?, remove? }],
--      lines:  [{ row_id?, order_line_id?, not_on_order?, supplier_name?, batch, sku, product_description,
--                 dispatched_qty, uom, rate_usd, inward_qty, category, line_no, remove? }] }
-- Lines are saved by import_orders_save_shipments (same checks and links); remove = delete the line
-- (kept in history). All or nothing.
CREATE OR REPLACE FUNCTION public.import_orders_save_shipment(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sid text := upper(public.import_orders_squash(p->>'shipment_id'));
  v_new boolean := coalesce((p->>'is_new')::boolean, false);
  v_sh public.import_shipments%ROWTYPE;
  v_nsh public.import_shipments%ROWTYPE;
  v_pt jsonb;
  v_changes jsonb := '[]';
  v_res jsonb := NULL;
  v_rows jsonb;
  v_last timestamptz;
  it jsonb;
  v_d jsonb;
  v_n int;
  v_removed int := 0;
  v_out jsonb;
BEGIN
  PERFORM public.import_orders_begin('grid', NULL);
  IF v_sid IS NULL THEN RAISE EXCEPTION 'Shipment Id missing'; END IF;
  SELECT * INTO v_sh FROM public.import_shipments WHERE shipment_id = v_sid;
  IF FOUND AND v_new THEN RETURN jsonb_build_object('saved', false, 'errors', jsonb_build_array(format('Shipment %s already exists', v_sid))); END IF;
  IF NOT FOUND AND NOT v_new THEN RAISE EXCEPTION 'Shipment % not found', v_sid; END IF;

  -- Changed by someone else since the form was opened
  IF NOT v_new AND nullif(p->>'last_updated_at', '') IS NOT NULL AND NOT coalesce((p->>'confirm_stale')::boolean, false) THEN
    SELECT greatest(v_sh.updated_at, (SELECT max(updated_at) FROM public.import_shipment_lines WHERE import_shipment_id = v_sh.id),
                    (SELECT max(updated_at) FROM public.import_shipment_boes WHERE import_shipment_id = v_sh.id)) INTO v_last;
    IF v_last > (p->>'last_updated_at')::timestamptz + interval '1 millisecond' THEN
      RETURN jsonb_build_object('saved', false, 'needs_confirm', true, 'errors', '[]'::jsonb);
    END IF;
  END IF;

  v_pt := public.import_orders_patch('shipments', 'ship', coalesce(p->'values', '{}') - 'shipment_id' - 'is_legacy' - 'legacy_status', true);
  IF v_pt->'errors' <> '[]' THEN RETURN jsonb_build_object('saved', false, 'errors', v_pt->'errors'); END IF;

  BEGIN
    -- Details
    IF v_new THEN
      v_nsh := jsonb_populate_record(NULL::public.import_shipments,
                 jsonb_build_object('id', gen_random_uuid(), 'shipment_id', v_sid, 'is_legacy', false, 'is_cancelled', false) || (v_pt->'patch'));
      INSERT INTO public.import_shipments SELECT (v_nsh).*;
      v_sh := v_nsh;
    ELSE
      v_nsh := jsonb_populate_record(v_sh, v_pt->'patch');
      v_changes := public.import_orders_diff(to_jsonb(v_sh), to_jsonb(v_nsh), ARRAY(SELECT jsonb_object_keys(v_pt->'patch')));
      IF v_changes <> '[]' THEN
        UPDATE public.import_shipments SET mode = v_nsh.mode, load_type = v_nsh.load_type,
          port_of_loading = v_nsh.port_of_loading, port_of_discharge = v_nsh.port_of_discharge, inco_term = v_nsh.inco_term,
          est_departure_date = v_nsh.est_departure_date, actual_departure_date = v_nsh.actual_departure_date,
          est_arrival_date = v_nsh.est_arrival_date, actual_arrival_date = v_nsh.actual_arrival_date,
          mbl_no = v_nsh.mbl_no, hbl_no = v_nsh.hbl_no, inward_date = v_nsh.inward_date,
          forwarder = v_nsh.forwarder, cha = v_nsh.cha, warehouse = v_nsh.warehouse
         WHERE id = v_sh.id;
      END IF;
    END IF;

    -- Lines removed
    FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p->'lines', '[]')) LOOP
      IF coalesce((it->>'remove')::boolean, false) AND nullif(it->>'row_id', '') IS NOT NULL THEN
        DELETE FROM public.import_shipment_lines WHERE id::text = it->>'row_id' AND import_shipment_id = v_sh.id;
        GET DIAGNOSTICS v_n = ROW_COUNT; v_removed := v_removed + v_n;
      END IF;
    END LOOP;

    -- Lines kept / added
    SELECT coalesce(jsonb_agg(e || jsonb_build_object('shipment_id', v_sid, 'line', o) ORDER BY o), '[]') INTO v_rows
      FROM jsonb_array_elements(coalesce(p->'lines', '[]')) WITH ORDINALITY x(e, o)
     WHERE NOT coalesce((e->>'remove')::boolean, false);
    IF jsonb_array_length(v_rows) > 0 THEN
      v_res := public.import_orders_save_shipments(v_rows, jsonb_build_object('source', 'grid', 'dry_run', false, 'confirm_stale', true));
      IF NOT (v_res->>'saved')::boolean THEN RAISE EXCEPTION 'import_orders_rollback'; END IF;
    END IF;

    -- BOEs
    FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p->'boes', '[]')) LOOP
      IF coalesce((it->>'remove')::boolean, false) THEN
        DELETE FROM public.import_shipment_boes WHERE id::text = it->>'id' AND import_shipment_id = v_sh.id;
        CONTINUE;
      END IF;
      IF public.import_orders_squash(it->>'boe_no') IS NULL THEN
        IF public.import_orders_squash(it->>'boe_date') IS NULL THEN CONTINUE; END IF;
        RAISE EXCEPTION 'BOE No missing for the BOE dated %', it->>'boe_date';
      END IF;
      v_d := public.import_orders_val('d', NULL, it->>'boe_date');
      IF v_d ? 'e' THEN RAISE EXCEPTION 'BOE Date "%" %', it->>'boe_date', v_d->>'e'; END IF;
      IF nullif(it->>'id', '') IS NOT NULL THEN
        UPDATE public.import_shipment_boes SET boe_no = upper(public.import_orders_squash(it->>'boe_no')), boe_date = (v_d->>'v')::date,
               supplier_id = nullif(it->>'supplier_id', '')::uuid
         WHERE id::text = it->>'id' AND import_shipment_id = v_sh.id
           AND (boe_no, boe_date, supplier_id) IS DISTINCT FROM (upper(public.import_orders_squash(it->>'boe_no')), (v_d->>'v')::date, nullif(it->>'supplier_id', '')::uuid);
      ELSE
        INSERT INTO public.import_shipment_boes (import_shipment_id, supplier_id, boe_no, boe_date)
        VALUES (v_sh.id, nullif(it->>'supplier_id', '')::uuid, upper(public.import_orders_squash(it->>'boe_no')), (v_d->>'v')::date);
      END IF;
    END LOOP;
    v_out := jsonb_build_object('saved', true, 'shipment_id', v_sid, 'changes', v_changes, 'removed', v_removed,
                                'lines', coalesce(v_res->'summary', '{}'), 'rows', coalesce(v_res->'rows', '[]'), 'errors', '[]'::jsonb);
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM <> 'import_orders_rollback' THEN RAISE; END IF;
      v_out := jsonb_build_object('saved', false, 'rows', v_res->'rows',
                 'errors', coalesce((SELECT jsonb_agg(DISTINCT x) FROM jsonb_array_elements(v_res->'rows') r, jsonb_array_elements_text(r->'errors') x), '[]'::jsonb));
    WHEN unique_violation THEN
      v_out := jsonb_build_object('saved', false, 'errors', jsonb_build_array('The same BOE No is entered twice for this shipment'));
  END;
  RETURN v_out;
END $$;

-- Cancel a shipment (it then counts for nothing) or restore it.
CREATE OR REPLACE FUNCTION public.import_orders_shipment_action(p_shipment_id text, p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n int;
BEGIN
  PERFORM public.import_orders_begin('bulk action', NULL);
  IF p_action NOT IN ('cancel', 'restore') THEN RAISE EXCEPTION 'Unknown action %', p_action; END IF;
  UPDATE public.import_shipments SET is_cancelled = (p_action = 'cancel')
   WHERE shipment_id = upper(public.import_orders_squash(p_shipment_id)) AND is_cancelled <> (p_action = 'cancel');
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 AND NOT EXISTS (SELECT 1 FROM public.import_shipments WHERE shipment_id = upper(public.import_orders_squash(p_shipment_id))) THEN
    RAISE EXCEPTION 'Shipment % not found', p_shipment_id;
  END IF;
  RETURN jsonb_build_object('changed', v_n);
END $$;

-- Next batch number of each PI: highest batch already used for it (any shipment) + 1.
CREATE OR REPLACE FUNCTION public.import_orders_next_batches(p_pi_keys text[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  RETURN (
    WITH o AS (SELECT id, pi_key FROM public.import_orders WHERE pi_key = ANY (ARRAY(SELECT public.import_orders_pi_key(x) FROM unnest(p_pi_keys) x))),
    b AS (
      SELECT o.pi_key, sl.batch FROM o JOIN public.import_order_lines l ON l.import_order_id = o.id
        JOIN public.import_shipment_lines sl ON sl.order_line_id = l.id
      UNION ALL
      SELECT o.pi_key, sl.batch FROM o JOIN public.import_shipment_lines sl
        ON sl.order_ref = o.pi_key OR regexp_replace(sl.order_ref, '-\d+$', '') = o.pi_key)
    SELECT coalesce(jsonb_object_agg(o.pi_key, coalesce((SELECT max(b.batch::int) FROM b WHERE b.pi_key = o.pi_key AND b.batch <> ''), 0) + 1), '{}')
      FROM o);
END $$;

-- ── Undo upload ──────────────────────────────────────────────────────────────
-- Puts every row the upload changed back to its value from before, and removes the rows it added
-- (their full record stays in history). Rows changed again after the upload are listed first and
-- need p_confirm. A row it added that something saved later still uses is kept (reported).

CREATE OR REPLACE FUNCTION public.import_orders_restore_row(p_table text, p_old jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_cols text[];
  v_n int;
BEGIN
  v_cols := ARRAY(SELECT quote_ident(column_name::text) FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = p_table
                     AND column_name NOT IN ('id', 'created_at', 'updated_at', 'updated_by') ORDER BY ordinal_position);
  EXECUTE format('UPDATE public.%I t SET (%s) = ROW(%s) FROM jsonb_populate_record(NULL::public.%I, $1) r WHERE t.id = $2 AND ROW(%s) IS DISTINCT FROM ROW(%s)',
                 p_table, array_to_string(v_cols, ', '),
                 (SELECT string_agg('r.' || c, ', ') FROM unnest(v_cols) c), p_table,
                 (SELECT string_agg('t.' || c, ', ') FROM unnest(v_cols) c), (SELECT string_agg('r.' || c, ', ') FROM unnest(v_cols) c))
    USING p_old, (p_old->>'id')::uuid;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END $$;

CREATE OR REPLACE FUNCTION public.import_orders_undo_upload(p_upload_id uuid, p_confirm boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  u public.import_uploads%ROWTYPE;
  h record;
  v_last bigint;
  v_conf jsonb;
  v_restored int := 0;
  v_removed int := 0;
  v_kept int := 0;
  v_n int;
  v_res jsonb;
BEGIN
  PERFORM public.import_orders_begin('undo', NULL);
  SELECT * INTO u FROM public.import_uploads WHERE id = p_upload_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Upload not found'; END IF;
  IF u.undone_at IS NOT NULL THEN RAISE EXCEPTION 'This upload was already undone'; END IF;
  SELECT max(id) INTO v_last FROM public.import_orders_history WHERE upload_id = u.id;

  -- Rows of this upload changed again afterwards (by anyone, any way)
  SELECT coalesce(jsonb_agg(jsonb_build_object('table', z.table_name, 'row_id', z.row_id, 'what', z.what, 'changed_at', z.changed_at, 'source', z.source)
                            ORDER BY z.changed_at), '[]')
    INTO v_conf
    FROM (SELECT DISTINCT ON (x.table_name, x.row_id) x.table_name, x.row_id, x.changed_at, x.source,
                 concat_ws(' · ', coalesce(x.new_data, x.old_data)->>'shipment_id', coalesce(x.new_data, x.old_data)->>'pi_number',
                           coalesce(x.new_data, x.old_data)->>'boe_no', coalesce(x.new_data, x.old_data)->>'name',
                           coalesce(coalesce(x.new_data, x.old_data)->>'sku', coalesce(x.new_data, x.old_data)->>'product_description')) AS what
            FROM (SELECT DISTINCT table_name, row_id FROM public.import_orders_history WHERE upload_id = u.id AND row_id IS NOT NULL) t
            JOIN public.import_orders_history x ON x.table_name = t.table_name AND x.row_id = t.row_id
                 AND x.id > v_last AND x.upload_id IS DISTINCT FROM u.id AND x.source <> 'undo'
                 -- a later upload that was itself undone does not count
                 AND NOT EXISTS (SELECT 1 FROM public.import_uploads lu WHERE lu.id = x.upload_id AND lu.undone_at IS NOT NULL)
           ORDER BY x.table_name, x.row_id, x.id DESC) z;
  IF v_conf <> '[]' AND NOT p_confirm THEN
    RETURN jsonb_build_object('done', false, 'needs_confirm', true, 'conflicts', v_conf);
  END IF;

  PERFORM set_config('import_orders.file_name', coalesce(u.file_name, ''), true);
  FOR h IN SELECT * FROM public.import_orders_history WHERE upload_id = u.id ORDER BY id DESC LOOP
    IF h.old_data IS NULL THEN
      -- added by the upload: remove (children first: the history runs newest first)
      BEGIN
        IF h.table_name = 'import_supplier_aliases' THEN
          DELETE FROM public.import_supplier_aliases WHERE alias_key = h.new_data->>'alias_key';
        ELSE
          IF h.table_name = 'import_order_lines' THEN
            UPDATE public.import_shipment_lines SET order_line_id = NULL, link_status = 'Needs linking' WHERE order_line_id = h.row_id;
          END IF;
          EXECUTE format('DELETE FROM public.%I WHERE id = $1', h.table_name) USING h.row_id;
        END IF;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_removed := v_removed + v_n;
      EXCEPTION WHEN foreign_key_violation THEN
        v_kept := v_kept + 1;
      END;
    ELSIF h.new_data IS NOT NULL THEN
      IF public.import_orders_restore_row(h.table_name, h.old_data) THEN v_restored := v_restored + 1; END IF;
    END IF;
  END LOOP;
  v_res := jsonb_build_object('restored', v_restored, 'removed', v_removed, 'kept', v_kept, 'conflicts', jsonb_array_length(v_conf));
  UPDATE public.import_uploads SET undone_at = now(), undone_by = auth.uid(), undo_result = v_res WHERE id = u.id;
  RETURN jsonb_build_object('done', true) || v_res;
END $$;

-- ── Misc ─────────────────────────────────────────────────────────────────────

-- Next free FSH id: FSH26096 after FSH26095.
CREATE OR REPLACE FUNCTION public.import_orders_next_shipment_id()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_max text;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  SELECT substr(shipment_id, 4) INTO v_max FROM public.import_shipments WHERE shipment_id ~ '^FSH\d+$'
   ORDER BY substr(shipment_id, 4)::numeric DESC LIMIT 1;
  IF v_max IS NULL THEN RETURN 'FSH' || to_char(public.import_orders_today(), 'YY') || '001'; END IF;
  RETURN 'FSH' || lpad((v_max::numeric + 1)::text, length(v_max), '0');
END $$;

CREATE OR REPLACE FUNCTION public.import_orders_save_header_map(p_kind text, p_header_key text, p_field text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.import_orders_begin('bulk action', NULL);
  IF p_kind NOT IN ('orders', 'shipments') OR public.import_orders_alias_key(p_header_key) IS NULL OR nullif(btrim(p_field), '') IS NULL THEN
    RAISE EXCEPTION 'Bad header mapping';
  END IF;
  INSERT INTO public.import_header_maps (kind, header_key, field) VALUES (p_kind, public.import_orders_alias_key(p_header_key), btrim(p_field))
  ON CONFLICT (kind, header_key) DO UPDATE SET field = EXCLUDED.field WHERE import_header_maps.field <> EXCLUDED.field;
END $$;

-- What the browser needs before cleaning a file: suppliers with their spellings, remembered header maps.
CREATE OR REPLACE FUNCTION public.import_orders_context()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  RETURN jsonb_build_object(
    'suppliers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name,
                    'aliases', (SELECT coalesce(jsonb_agg(a.alias_key ORDER BY a.alias_key), '[]') FROM public.import_supplier_aliases a WHERE a.supplier_id = s.id))
                    ORDER BY s.name), '[]') FROM public.import_suppliers s),
    'header_maps', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'header_key', header_key, 'field', field)), '[]') FROM public.import_header_maps),
    'today', public.import_orders_today());
END $$;

-- ── Grants: only the entry points are callable from the browser ──────────────
DO $$
DECLARE f text;
BEGIN
  FOR f IN SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'import\_orders\_%' AND p.proname <> 'import_orders_can_use' LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.import_orders_save_orders(jsonb, jsonb), public.import_orders_save_shipments(jsonb, jsonb),
  public.import_orders_link(jsonb), public.import_orders_pi_action(text[], text, jsonb),
  public.import_orders_save_shipment(jsonb), public.import_orders_shipment_action(text, text),
  public.import_orders_next_shipment_id(), public.import_orders_next_batches(text[]),
  public.import_orders_undo_upload(uuid, boolean),
  public.import_orders_save_header_map(text, text, text), public.import_orders_context()
  TO authenticated;
