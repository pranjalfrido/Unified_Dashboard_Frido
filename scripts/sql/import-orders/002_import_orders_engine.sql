-- Import Orders — save, search and tracker functions
-- ==================================================
-- Needs 001_import_orders_schema.sql. Every function checks import_orders_can_use() first.
--
-- The import team uploads and edits ONE sheet: one row per shipment, with the order details on
-- every row (a line not shipped yet has the shipment columns blank). The browser calls:
--
-- import_orders_save(rows, source, file_name, dry_run, confirm_stale)
--   The only way rows get into import_order_lines / import_shipments. Upload preview and grid
--   save both call it: the preview is the same call with dry_run = true, so what the preview
--   shows is exactly what a save does. One call = one transaction: all rows save or none do.
--
--   rows: [{ line, order_row_id?, order_updated_at?, shipment_row_id?, shipment_updated_at?,
--            <order field>: text, ..., <shipment field>: text, ... }]  (field names below)
--     - Each row is split into its order line (Order Number + SKU) and, when any shipment column
--       is filled, its shipment (+ Batch + Shipment Id). Rows of the same order line must agree
--       on the order columns; the line is saved once.
--     - Matched on the row ids when given (so a key can be corrected), otherwise on the key.
--     - Key not found: insert. Found: update. No change: skipped. Nothing is ever deleted.
--     - upload: a blank cell keeps the saved value.  grid: a blank (null) clears it.
--     - Dates arrive as YYYY-MM-DD (the browser converts Excel dates and DD-MM-YYYY).
--   Returns { ok, saved, needs_confirm, summary: {added, updated, unchanged, errors, warnings, stale},
--             rows: [{ line, action, key, order_row_id, shipment_row_id, changes: [{field, old, new}],
--                      errors, warnings, stale }] }
--
-- import_orders_search(order_numbers[], query, limit)
--   Sheet rows for a list of order numbers (all of them, with the ones not found) or a text
--   search (latest `limit` rows). One JSON value, so PostgREST's 1,000-row cap does not apply.
--
-- import_orders_tracker(today)
--   One row per shipment plus one per undispatched remainder, with status.
--
-- import_orders_save_part(kind, ...) does the work for one table; it is internal (not granted).

-- ── Field list ───────────────────────────────────────────────────────────────
-- typ: t text, d date, n number.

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
  IF p_typ = 'd' THEN
    IF s !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'not a valid date (%)', s; END IF;
    BEGIN
      RETURN to_char(s::date, 'YYYY-MM-DD');
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'not a valid date (%)', s;
    END;
  END IF;
  IF p_typ = 'n' THEN
    BEGIN
      n := replace(s, ',', '')::numeric;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'must be a number (%)', s;
    END;
    IF p_field IN ('order_qty', 'dispatched_qty') AND n <= 0 THEN RAISE EXCEPTION 'must be above zero (%)', s; END IF;
    IF p_field = 'rate_usd' AND n < 0 THEN RAISE EXCEPTION 'cannot be negative (%)', s; END IF;
    RETURN trim_scale(n)::text;
  END IF;
  IF p_field = 'sku' THEN
    SELECT product_code INTO out FROM public.item_master WHERE upper(btrim(product_code)) = upper(s) LIMIT 1;
    IF out IS NULL THEN RAISE EXCEPTION 'unknown SKU % (not in the SKU master)', s; END IF;
    RETURN out;
  END IF;
  IF p_field IN ('inco_term', 'mode', 'uom') THEN
    SELECT x INTO out FROM unnest(public.import_orders_choices(p_field)) x WHERE lower(x) = lower(s);
    IF out IS NULL THEN
      RAISE EXCEPTION '"%" is not one of %', s, array_to_string(public.import_orders_choices(p_field), ', ');
    END IF;
    RETURN out;
  END IF;
  RETURN s;
END $$;

-- ── Save one table (internal) ────────────────────────────────────────────────
-- kind 'orders' or 'shipments'; rows: [{ line, row_id?, last_updated_at?, <field>: text }].
-- Same return shape as import_orders_save, per part.

CREATE OR REPLACE FUNCTION public.import_orders_save_part(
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
      IF p_kind = 'shipments' AND inp->>'order_number' IS NOT NULL AND inp->>'sku' IS NOT NULL AND inp->>'shipment_id' IS NULL THEN
        IF NOT EXISTS (SELECT 1 FROM unnest(v_errs) e WHERE e LIKE 'Shipment Id:%') THEN
          v_errs := v_errs || 'Shipment Id is required when shipment details are filled in'::text;
        END IF;
        bad_rid := true;
      ELSIF inp->>'order_number' IS NULL OR inp->>'sku' IS NULL OR (p_kind = 'shipments' AND inp->>'shipment_id' IS NULL) THEN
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
      FOR f IN SELECT * FROM public.import_orders_fields(p_kind) LOOP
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

      IF p_kind = 'shipments' THEN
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
              CASE WHEN p_kind = 'shipments' THEN nullif(v_fin->>'batch', '') END, CASE WHEN p_kind = 'shipments' THEN v_fin->>'shipment_id' END) END);
  END LOOP;

  -- 4. Checks across rows.
  -- The same key twice in one save.
  UPDATE _io a SET errs = a.errs || format('The same %s is in rows %s', key_label, d.lines)
    FROM (SELECT k, string_agg(line::text, ', ' ORDER BY line) lines FROM _io WHERE k IS NOT NULL
           GROUP BY k HAVING count(*) > 1) d
   WHERE a.k = d.k;
  UPDATE _io a SET errs = a.errs || format('Rows %s have the same %s — a copied row for a new shipment needs that id cleared',
                                            d.lines, CASE p_kind WHEN 'orders' THEN 'order_row_id' ELSE 'shipment_row_id' END)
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
                 uom, rate_usd, inco_term)
          SELECT order_number, order_date, company_name, po_number, pi_number, sku, order_qty,
                 uom, rate_usd, inco_term
            FROM jsonb_populate_record(NULL::public.import_order_lines, rec.fin)
          RETURNING id INTO new_id;
          UPDATE _io SET row_id = new_id WHERE line = rec.line AND act = 'new' AND row_id IS NULL AND k = rec.k;
        ELSE
          UPDATE public.import_order_lines t SET
            (order_number, order_date, company_name, po_number, pi_number, sku, order_qty, uom, rate_usd, inco_term)
            = (SELECT order_number, order_date, company_name, po_number, pi_number, sku, order_qty, uom, rate_usd, inco_term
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

-- ── Save the sheet (what the page calls) ─────────────────────────────────────

-- Messages without repeats, first occurrence first.
CREATE OR REPLACE FUNCTION public.import_orders_uniq(p text[])
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(array_agg(e ORDER BY o), '{}') FROM (
    SELECT e, min(o) o FROM unnest(p) WITH ORDINALITY u(e, o) WHERE e IS NOT NULL GROUP BY e) x
$$;

CREATE OR REPLACE FUNCTION public.import_orders_save(
  p_rows jsonb, p_source text DEFAULT 'upload', p_file_name text DEFAULT NULL,
  p_dry_run boolean DEFAULT true, p_confirm_stale boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ship_fields text[] := ARRAY['batch', 'shipment_id', 'dispatched_qty', 'mode', 'est_departure_date',
                              'est_arrival_date', 'boe_no', 'boe_date', 'inward_date'];
  r jsonb; f record; g record; ln int; oid_txt text; found_id uuid; v_has_ship boolean;
  v_part jsonb; v_vals text[]; v_confl text[];
  o_parts jsonb := '[]'; s_parts jsonb := '[]';
  v_o jsonb; v_s jsonb; res_rows jsonb := '[]';
  n_new int := 0; n_upd int := 0; n_same int := 0; n_err int := 0; n_warn int := 0; n_stale int := 0;
  do_commit boolean := false;
  empty_part constant jsonb := '{"summary": {"errors": 0}, "rows": []}';
BEGIN
  IF NOT public.import_orders_can_use() THEN
    RAISE EXCEPTION 'You do not have access to Import Orders' USING ERRCODE = '42501';
  END IF;
  IF p_source NOT IN ('upload', 'grid') THEN RAISE EXCEPTION 'Unknown source "%"', p_source; END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'rows must be a JSON array'; END IF;
  IF jsonb_array_length(p_rows) > 20000 THEN RAISE EXCEPTION 'Too many rows in one save (% — the limit is 20,000)', jsonb_array_length(p_rows); END IF;

  -- 1. Each sheet row, with the order line it belongs to (gk) and whether it carries a shipment.
  DROP TABLE IF EXISTS pg_temp._sheet;
  CREATE TEMP TABLE _sheet (line int, r jsonb, gk text, has_ship boolean) ON COMMIT DROP;
  DROP TABLE IF EXISTS pg_temp._grp;
  CREATE TEMP TABLE _grp (gk text, first_line int, conflicts text[]) ON COMMIT DROP;

  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    ln := CASE WHEN (r->>'line') ~ '^\d+$' THEN (r->>'line')::int ELSE 0 END;
    oid_txt := nullif(btrim(r->>'order_row_id'), '');
    found_id := NULL;
    IF oid_txt IS NULL AND nullif(btrim(r->>'order_number'), '') IS NOT NULL AND nullif(btrim(r->>'sku'), '') IS NOT NULL THEN
      SELECT id INTO found_id FROM public.import_order_lines
       WHERE order_number = btrim(r->>'order_number') AND upper(sku) = upper(btrim(r->>'sku'));
    END IF;
    v_has_ship := nullif(btrim(r->>'shipment_row_id'), '') IS NOT NULL
             OR EXISTS (SELECT 1 FROM unnest(ship_fields) x WHERE nullif(btrim(r->>x), '') IS NOT NULL);
    INSERT INTO _sheet VALUES (ln, r,
      coalesce('id:' || lower(oid_txt), 'id:' || found_id::text,
               'k:' || btrim(r->>'order_number') || '|' || upper(btrim(r->>'sku')), 'line:' || ln),
      v_has_ship);
  END LOOP;

  -- 2. One order part per order line. Its rows must agree on every order column they fill in.
  FOR g IN SELECT gk, min(line) first_line, array_agg(s.r ORDER BY line) rs FROM _sheet s GROUP BY gk ORDER BY min(line) LOOP
    v_part := jsonb_build_object('line', g.first_line,
      'row_id', (SELECT x->>'order_row_id' FROM unnest(g.rs) x WHERE nullif(btrim(x->>'order_row_id'), '') IS NOT NULL LIMIT 1),
      'last_updated_at', (SELECT min(btrim(x->>'order_updated_at')) FROM unnest(g.rs) x WHERE nullif(btrim(x->>'order_updated_at'), '') IS NOT NULL));
    v_confl := '{}';
    FOR f IN SELECT * FROM public.import_orders_fields('orders') LOOP
      SELECT array_agg(x->>f.name ORDER BY o) INTO v_vals FROM unnest(g.rs) WITH ORDINALITY u(x, o)
       WHERE x ? f.name AND (p_source = 'grid' OR nullif(btrim(x->>f.name), '') IS NOT NULL);
      IF v_vals IS NULL THEN CONTINUE; END IF;
      IF (SELECT count(DISTINCT CASE WHEN f.typ = 'n' AND btrim(v) ~ '^-?[0-9,]*\.?[0-9]+$' THEN trim_scale(replace(btrim(v), ',', '')::numeric)::text
                                     ELSE lower(coalesce(btrim(v), '')) END) FROM unnest(v_vals) v) > 1 THEN
        v_confl := v_confl || format('Rows %s are the same order line but give different %s: %s',
                                 (SELECT string_agg(line::text, ', ' ORDER BY line) FROM _sheet WHERE gk = g.gk), f.label,
                                 (SELECT string_agg(DISTINCT coalesce(nullif(btrim(v), ''), 'blank'), ', ') FROM unnest(v_vals) v));
      END IF;
      v_part := v_part || jsonb_build_object(f.name, v_vals[1]);
    END LOOP;
    o_parts := o_parts || v_part;
    INSERT INTO _grp VALUES (g.gk, g.first_line, v_confl);
  END LOOP;

  -- 3. One shipment part per row that has shipment details.
  FOR r, ln IN SELECT s.r, s.line FROM _sheet s WHERE s.has_ship ORDER BY s.line LOOP
    s_parts := s_parts || (
      jsonb_build_object('line', ln, 'row_id', r->>'shipment_row_id', 'last_updated_at', r->>'shipment_updated_at')
      || coalesce((SELECT jsonb_object_agg(k, r->k) FROM unnest(ship_fields || ARRAY['order_number', 'sku']) k WHERE r ? k), '{}'));
  END LOOP;

  -- 4. Save the order lines, then check (or save) the shipments against them, in a savepoint:
  --    a preview, an error or an unconfirmed stale row rolls both back, so nothing half-saves.
  BEGIN
    v_o := public.import_orders_save_part('orders', o_parts, p_source, p_file_name, false, true);
    v_s := CASE WHEN jsonb_array_length(s_parts) > 0
                THEN public.import_orders_save_part('shipments', s_parts, p_source, p_file_name, p_dry_run, true)
                ELSE empty_part END;

    WITH o AS (SELECT (x->>'line')::int line, x FROM jsonb_array_elements(v_o->'rows') x),
    s AS (SELECT (x->>'line')::int line, x FROM jsonb_array_elements(v_s->'rows') x),
    m AS (
      SELECT sh.line, sh.line = gp.first_line AS first, o.x AS ox, s.x AS sx, gp.conflicts,
             ARRAY(SELECT jsonb_array_elements_text(o.x->'errors')) AS oerr
        FROM _sheet sh JOIN _grp gp USING (gk) JOIN o ON o.line = gp.first_line LEFT JOIN s ON s.line = sh.line
    ),
    m2 AS (
      SELECT line, first, ox, sx,
             public.import_orders_uniq(conflicts || oerr || ARRAY(
               SELECT e FROM jsonb_array_elements_text(coalesce(sx->'errors', '[]')) e
                WHERE NOT (cardinality(conflicts || oerr) > 0 AND e LIKE 'No order line%'))) AS errs,
             public.import_orders_uniq(CASE WHEN first THEN ARRAY(SELECT jsonb_array_elements_text(ox->'warnings')) ELSE '{}' END
                                       || ARRAY(SELECT jsonb_array_elements_text(coalesce(sx->'warnings', '[]')))) AS warns
        FROM m
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'line', line,
             'action', CASE WHEN cardinality(errs) > 0 THEN 'error'
                            WHEN (first AND ox->>'action' = 'new') OR sx->>'action' = 'new' THEN 'new'
                            WHEN (first AND ox->>'action' = 'update') OR sx->>'action' = 'update' THEN 'update'
                            ELSE 'unchanged' END,
             'key', coalesce(sx->>'key', ox->>'key'),
             'order_row_id', ox->'row_id', 'shipment_row_id', sx->'row_id',
             'changes', CASE WHEN first THEN ox->'changes' ELSE '[]' END || coalesce(sx->'changes', '[]'),
             'errors', to_jsonb(errs), 'warnings', to_jsonb(warns),
             'stale', cardinality(errs) = 0 AND ((first AND (ox->>'stale')::boolean) OR coalesce((sx->>'stale')::boolean, false)))
             ORDER BY line), '[]')
      INTO res_rows FROM m2;

    SELECT count(*) FILTER (WHERE x->>'action' = 'new'), count(*) FILTER (WHERE x->>'action' = 'update'),
           count(*) FILTER (WHERE x->>'action' = 'unchanged'), count(*) FILTER (WHERE x->>'action' = 'error'),
           count(*) FILTER (WHERE jsonb_array_length(x->'warnings') > 0), count(*) FILTER (WHERE (x->>'stale')::boolean)
      INTO n_new, n_upd, n_same, n_err, n_warn, n_stale
      FROM jsonb_array_elements(res_rows) x;

    do_commit := NOT p_dry_run AND n_err = 0 AND (n_stale = 0 OR p_confirm_stale);
    IF NOT do_commit THEN RAISE EXCEPTION 'import_orders_rollback'; END IF;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'import_orders_rollback' THEN RAISE; END IF;
  END;

  RETURN jsonb_build_object(
    'ok', n_err = 0 AND (n_stale = 0 OR p_confirm_stale),
    'saved', do_commit AND n_new + n_upd > 0,
    'needs_confirm', n_err = 0 AND n_stale > 0 AND NOT p_confirm_stale,
    'summary', jsonb_build_object('added', n_new, 'updated', n_upd, 'unchanged', n_same, 'errors', n_err,
                                  'warnings', n_warn, 'stale', n_stale),
    'rows', res_rows);
END $$;

-- ── Search / export ──────────────────────────────────────────────────────────
-- Sheet rows: one per shipment, or one per order line that has no shipment yet.

CREATE OR REPLACE FUNCTION public.import_orders_search(
  p_order_numbers text[] DEFAULT NULL, p_query text DEFAULT NULL, p_limit int DEFAULT 200)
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

  WITH disp AS (SELECT order_number, sku, sum(dispatched_qty) q FROM public.import_shipments GROUP BY 1, 2),
  base AS (
    SELECT l.id AS lid, l.order_number, l.order_date, l.company_name, l.po_number, l.pi_number, l.sku, l.order_qty,
           l.uom, l.rate_usd, l.inco_term, l.updated_at AS l_upd,
           s.id AS sid, s.batch, s.shipment_id, s.dispatched_qty, s.mode, s.est_departure_date, s.est_arrival_date,
           s.boe_no, s.boe_date, s.inward_date, s.updated_at AS s_upd, s.created_at AS s_created,
           coalesce(d.q, 0) AS disp_q
      FROM public.import_order_lines l
      LEFT JOIN public.import_shipments s ON s.order_number = l.order_number AND s.sku = l.sku
      LEFT JOIN disp d ON d.order_number = l.order_number AND d.sku = l.sku
     WHERE (wanted IS NULL OR upper(l.order_number) = ANY (wanted))
       AND (v_q IS NULL OR l.order_number ILIKE '%' || v_q || '%' OR l.sku ILIKE '%' || v_q || '%'
            OR l.company_name ILIKE '%' || v_q || '%' OR s.shipment_id ILIKE '%' || v_q || '%' OR s.boe_no ILIKE '%' || v_q || '%')
  ),
  picked AS (SELECT * FROM base ORDER BY order_date DESC, order_number, sku, s_created NULLS LAST, batch, shipment_id LIMIT lim)
  SELECT (SELECT count(*) FROM base),
         coalesce(jsonb_agg(jsonb_build_object(
           'order_number', order_number, 'order_date', order_date, 'company_name', company_name,
           'po_number', po_number, 'pi_number', pi_number, 'sku', sku, 'order_qty', trim_scale(order_qty),
           'uom', uom, 'rate_usd', trim_scale(rate_usd), 'inco_term', inco_term,
           'batch', nullif(batch, ''), 'shipment_id', shipment_id, 'dispatched_qty', trim_scale(dispatched_qty), 'mode', mode,
           'est_departure_date', est_departure_date, 'est_arrival_date', est_arrival_date,
           'boe_no', boe_no, 'boe_date', boe_date, 'inward_date', inward_date,
           'order_value', trim_scale(round(order_qty * rate_usd, 2)), 'line_dispatched', trim_scale(disp_q),
           'pending_qty', trim_scale(order_qty - disp_q),
           'order_row_id', lid, 'order_updated_at', to_char(l_upd AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
           'shipment_row_id', sid, 'shipment_updated_at', to_char(s_upd AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
           ORDER BY order_date DESC, order_number, sku, s_created NULLS LAST, batch, shipment_id), '[]')
    INTO total, res FROM picked;

  IF wanted IS NOT NULL THEN
    SELECT coalesce(jsonb_agg(w ORDER BY w), '[]') INTO nf FROM unnest(wanted) w
     WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(res) e WHERE upper(e->>'order_number') = w);
  END IF;

  RETURN jsonb_build_object('rows', res, 'total', total, 'not_found', coalesce(nf, '[]'::jsonb));
END $$;

-- ── Tracker ──────────────────────────────────────────────────────────────────
-- Status, first match wins. Shipment: inward date → Inwarded; BOE date → BOE Filed; departure
-- after today → Dispatch Planned; else In Transit. Undispatched remainder: Pending Dispatch.
-- "Today" is the IST date.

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
  WITH disp AS (SELECT order_number, sku, sum(dispatched_qty) q FROM public.import_shipments GROUP BY 1, 2),
  line_json AS (
    SELECT l.*, coalesce(disp.q, 0) AS disp_q, jsonb_build_object(
      'line_id', l.id, 'order_number', l.order_number, 'order_date', l.order_date, 'company_name', l.company_name,
      'po_number', l.po_number, 'pi_number', l.pi_number, 'sku', l.sku, 'order_qty', trim_scale(l.order_qty),
      'uom', l.uom, 'rate_usd', trim_scale(l.rate_usd), 'order_value', trim_scale(round(l.order_qty * l.rate_usd, 2)),
      'inco_term', l.inco_term, 'dispatched_total', trim_scale(coalesce(disp.q, 0)),
      'pending_qty', trim_scale(l.order_qty - coalesce(disp.q, 0))) AS j
      FROM public.import_order_lines l LEFT JOIN disp ON disp.order_number = l.order_number AND disp.sku = l.sku
  ),
  rows AS (
    SELECT lj.order_date, lj.order_number, lj.sku, 0 AS o, s.batch, s.shipment_id,
           lj.j || jsonb_build_object('kind', 'shipment', 'shipment_row_id', s.id, 'batch', nullif(s.batch, ''),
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
           lj.j || jsonb_build_object('kind', 'pending', 'qty', trim_scale(lj.order_qty - lj.disp_q), 'status', 'Pending Dispatch')
      FROM line_json lj
     WHERE lj.order_qty - lj.disp_q > 0
  )
  SELECT coalesce(jsonb_agg(j ORDER BY order_date DESC, order_number, sku, o, batch, shipment_id), '[]') INTO res FROM rows;
  RETURN jsonb_build_object('today', d, 'rows', res);
END $$;

-- ── Grants ───────────────────────────────────────────────────────────────────
-- The page calls save, search and tracker. save_part and the helpers are internal.

REVOKE EXECUTE ON FUNCTION public.import_orders_value(text, text, text),
  public.import_orders_save_part(text, jsonb, text, text, boolean, boolean),
  public.import_orders_save(jsonb, text, text, boolean, boolean),
  public.import_orders_search(text[], text, int),
  public.import_orders_tracker(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_orders_save(jsonb, text, text, boolean, boolean),
  public.import_orders_search(text[], text, int),
  public.import_orders_tracker(date) TO authenticated;
