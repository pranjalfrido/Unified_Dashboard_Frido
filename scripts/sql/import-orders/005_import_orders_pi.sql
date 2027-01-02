-- Import Orders — PI and shipment based entry (after 000–003 were applied to live on 31 Dec 2026)
-- ================================================================================================
-- Common details are entered once per PI or per shipment; products are listed below them. Every
-- SKU is still its own row. This file:
--   1. backs up every Import Orders table (import_bak_20270102_*), once;
--   2. adds import_orders.state / est_readiness_date / remarks / draft_issues,
--      import_shipments.state (Draft / Saved / Cancelled) and the new table import_shipment_orders
--      (one row per PI + batch in a shipment: supplier, batch, invoice);
--   3. moves the existing data (PI state from its line states, PI ready-by date from its lines,
--      one shipment order per shipment + order ref + batch) and compares the totals before and
--      after — any difference stops the migration;
--   4. replaces the save / read functions (includes the speed fixes of 004, which is not applied).
-- The old columns (line_state, readiness_lead_time_days, original_readiness_date,
-- readiness_confirmed, is_cancelled, and supplier / batch / invoice on shipment lines) stay in the
-- tables, hidden, until the new screens are confirmed. Shipment lines keep their copy of supplier,
-- order ref, batch and invoice in step with their shipment order (triggers below), so nothing can
-- disagree. Rollback: 005_rollback.sql. Safe to run again (the data move runs once).
--
-- Kept apart from the Purchase, COGS and Logistics Bill ledgers. item_master (the SKU master) is
-- only read.

-- ── 1. Backup (first run only) ────────────────────────────────────────────────

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['import_suppliers','import_supplier_aliases','import_orders','import_order_lines','import_shipments',
                           'import_shipment_lines','import_shipment_boes','import_header_maps','import_uploads','import_orders_history'] LOOP
    IF to_regclass('public.import_bak_20270102_' || substr(t, 8)) IS NULL THEN
      EXECUTE format('CREATE TABLE public.%I AS SELECT * FROM public.%I', 'import_bak_20270102_' || substr(t, 8), t);
      EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', 'import_bak_20270102_' || substr(t, 8));
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', 'import_bak_20270102_' || substr(t, 8));
    END IF;
  END LOOP;
END $$;

-- Which data moves have run, with their before / after totals.
CREATE TABLE IF NOT EXISTS public.import_orders_migrations (
  name        text PRIMARY KEY,
  applied_at  timestamptz NOT NULL DEFAULT now(),
  result      jsonb
);
REVOKE ALL ON public.import_orders_migrations FROM PUBLIC, anon, authenticated;
ALTER TABLE public.import_orders_migrations ENABLE ROW LEVEL SECURITY;

-- ── 2. Tables ────────────────────────────────────────────────────────────────

ALTER TABLE public.import_orders
  ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'Open' CHECK (state IN ('Draft','Open','Hold','Closed','Cancelled')),
  ADD COLUMN IF NOT EXISTS est_readiness_date date,      -- ready by, for every product without its own date
  ADD COLUMN IF NOT EXISTS remarks text,
  ADD COLUMN IF NOT EXISTS draft_issues jsonb;           -- why an uploaded PI was kept as a draft
ALTER TABLE public.import_order_lines
  ADD COLUMN IF NOT EXISTS pos integer;                  -- place in the PI's product list (New / Edit PI)

ALTER TABLE public.import_shipments
  ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'Saved' CHECK (state IN ('Draft','Saved','Cancelled'));

CREATE TABLE IF NOT EXISTS public.import_shipment_orders (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_shipment_id     uuid NOT NULL REFERENCES public.import_shipments (id) ON DELETE RESTRICT,
  import_order_id        uuid REFERENCES public.import_orders (id) ON DELETE SET NULL,  -- NULL: not on an order / not found yet
  order_ref              text NOT NULL DEFAULT '',   -- PI key, else supplier + '/' + order no., else ''
  supplier_id            uuid REFERENCES public.import_suppliers (id) ON DELETE RESTRICT,
  batch                  text NOT NULL DEFAULT '' CHECK (batch = '' OR batch ~ '^[0-9]+$'),
  supplier_invoice_no    text,
  supplier_invoice_date  date,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  updated_by             uuid,
  CONSTRAINT import_shipment_orders_key UNIQUE (import_shipment_id, order_ref, batch)
);
CREATE INDEX IF NOT EXISTS import_shipment_orders_order ON public.import_shipment_orders (import_order_id);

ALTER TABLE public.import_shipment_lines
  ADD COLUMN IF NOT EXISTS import_shipment_order_id uuid REFERENCES public.import_shipment_orders (id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS import_shipment_lines_parent ON public.import_shipment_lines (import_shipment_order_id);

-- History may now come from this migration; uploads also record single saves (Undo this save).
DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.import_orders_history'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) LIKE '%source%' LOOP
    EXECUTE format('ALTER TABLE public.import_orders_history DROP CONSTRAINT %I', c);
  END LOOP;
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.import_uploads'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) LIKE '%kind%' LOOP
    EXECUTE format('ALTER TABLE public.import_uploads DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE public.import_orders_history ADD CONSTRAINT import_orders_history_source_check
  CHECK (source IN ('upload','grid','bulk action','undo','migration'));
ALTER TABLE public.import_uploads ADD CONSTRAINT import_uploads_kind_check
  CHECK (kind IN ('orders','shipments','pi','shipment'));

-- ── 3. Triggers ──────────────────────────────────────────────────────────────

-- Shipment state and the old is_cancelled flag stay in step (whichever was changed wins).
CREATE OR REPLACE FUNCTION public.import_shipments_state()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state IS NULL OR (NEW.state = 'Saved' AND NEW.is_cancelled) THEN
      NEW.state := CASE WHEN NEW.is_cancelled THEN 'Cancelled' ELSE coalesce(NEW.state, 'Saved') END;
    END IF;
  ELSIF NEW.state IS DISTINCT FROM OLD.state THEN
    NULL;
  ELSIF NEW.is_cancelled IS DISTINCT FROM OLD.is_cancelled THEN
    NEW.state := CASE WHEN NEW.is_cancelled THEN 'Cancelled' ELSE 'Saved' END;
  END IF;
  NEW.is_cancelled := NEW.state = 'Cancelled';
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS import_shipments_state ON public.import_shipments;
CREATE TRIGGER import_shipments_state BEFORE INSERT OR UPDATE ON public.import_shipments
  FOR EACH ROW EXECUTE FUNCTION public.import_shipments_state();

-- The order a shipment order belongs to, from its order ref (PI key, or PI key + '-batch').
CREATE OR REPLACE FUNCTION public.import_shipment_orders_fill()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid[];
BEGIN
  IF NEW.import_order_id IS NULL AND NEW.order_ref <> '' AND NEW.order_ref NOT LIKE 'SUP:%' THEN
    v := ARRAY(SELECT id FROM public.import_orders WHERE pi_key = NEW.order_ref);
    IF v = '{}' AND NEW.order_ref ~ '-\d+$' THEN
      v := ARRAY(SELECT id FROM public.import_orders WHERE pi_key = regexp_replace(NEW.order_ref, '-\d+$', ''));
    END IF;
    IF array_length(v, 1) = 1 THEN NEW.import_order_id := v[1]; END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS import_shipment_orders_fill ON public.import_shipment_orders;
CREATE TRIGGER import_shipment_orders_fill BEFORE INSERT OR UPDATE ON public.import_shipment_orders
  FOR EACH ROW EXECUTE FUNCTION public.import_shipment_orders_fill();

-- A shipment line belongs to the shipment order of its shipment + order ref + batch (made when
-- missing). Supplier and invoice are kept once, on the shipment order: a value the line sets (new
-- line, or changed on the line) becomes the shipment order's value for all its lines; otherwise the
-- line takes the shipment order's value. Two suppliers with no order ref in one shipment get their
-- own shipment order (order ref 'SUP:<supplier>').
CREATE OR REPLACE FUNCTION public.import_shipment_lines_parent()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  p public.import_shipment_orders%ROWTYPE;
  v_set boolean;
  v_sup boolean; v_inv boolean; v_invd boolean;
BEGIN
  NEW.order_ref := coalesce(NEW.order_ref, '');
  NEW.batch := coalesce(NEW.batch, '');
  SELECT * INTO p FROM public.import_shipment_orders
   WHERE import_shipment_id = NEW.import_shipment_id AND order_ref = NEW.order_ref AND batch = NEW.batch;
  IF FOUND AND NEW.order_ref = '' AND p.supplier_id IS NOT NULL AND NEW.supplier_id IS NOT NULL AND p.supplier_id <> NEW.supplier_id
     AND (TG_OP = 'INSERT' OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id)
     AND EXISTS (SELECT 1 FROM public.import_shipment_lines x WHERE x.import_shipment_order_id = p.id AND x.id <> NEW.id) THEN
    NEW.order_ref := 'SUP:' || coalesce((SELECT public.import_orders_alias_key(name) FROM public.import_suppliers WHERE id = NEW.supplier_id), NEW.supplier_id::text);
    SELECT * INTO p FROM public.import_shipment_orders
     WHERE import_shipment_id = NEW.import_shipment_id AND order_ref = NEW.order_ref AND batch = NEW.batch;
  END IF;
  IF NOT FOUND THEN
    INSERT INTO public.import_shipment_orders (import_shipment_id, order_ref, batch, supplier_id, supplier_invoice_no, supplier_invoice_date,
                                               import_order_id)
    VALUES (NEW.import_shipment_id, NEW.order_ref, NEW.batch, NEW.supplier_id, NEW.supplier_invoice_no, NEW.supplier_invoice_date,
            (SELECT import_order_id FROM public.import_order_lines WHERE id = NEW.order_line_id))
    RETURNING * INTO p;
  ELSE
    v_sup  := NEW.supplier_id IS NOT NULL AND NEW.supplier_id IS DISTINCT FROM p.supplier_id
              AND (TG_OP = 'INSERT' OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id OR NEW.import_shipment_order_id IS DISTINCT FROM p.id);
    v_inv  := NEW.supplier_invoice_no IS NOT NULL AND NEW.supplier_invoice_no IS DISTINCT FROM p.supplier_invoice_no
              AND (TG_OP = 'INSERT' OR NEW.supplier_invoice_no IS DISTINCT FROM OLD.supplier_invoice_no OR NEW.import_shipment_order_id IS DISTINCT FROM p.id);
    v_invd := NEW.supplier_invoice_date IS NOT NULL AND NEW.supplier_invoice_date IS DISTINCT FROM p.supplier_invoice_date
              AND (TG_OP = 'INSERT' OR NEW.supplier_invoice_date IS DISTINCT FROM OLD.supplier_invoice_date OR NEW.import_shipment_order_id IS DISTINCT FROM p.id);
    v_set  := v_sup OR v_inv OR v_invd OR (p.import_order_id IS NULL AND NEW.order_line_id IS NOT NULL);
    IF v_set THEN
      PERFORM set_config('import_orders.skip_line', coalesce(NEW.id::text, ''), true);
      UPDATE public.import_shipment_orders SET
        supplier_id = CASE WHEN v_sup THEN NEW.supplier_id ELSE supplier_id END,
        supplier_invoice_no = CASE WHEN v_inv THEN NEW.supplier_invoice_no ELSE supplier_invoice_no END,
        supplier_invoice_date = CASE WHEN v_invd THEN NEW.supplier_invoice_date ELSE supplier_invoice_date END,
        import_order_id = coalesce(import_order_id, (SELECT import_order_id FROM public.import_order_lines WHERE id = NEW.order_line_id))
       WHERE id = p.id RETURNING * INTO p;
      PERFORM set_config('import_orders.skip_line', '', true);
    END IF;
  END IF;
  NEW.import_shipment_order_id := p.id;
  NEW.supplier_id := p.supplier_id;
  NEW.supplier_invoice_no := p.supplier_invoice_no;
  NEW.supplier_invoice_date := p.supplier_invoice_date;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS import_shipment_lines_parent ON public.import_shipment_lines;
CREATE TRIGGER import_shipment_lines_parent BEFORE INSERT OR UPDATE ON public.import_shipment_lines
  FOR EACH ROW EXECUTE FUNCTION public.import_shipment_lines_parent();

-- A shipment order changed: its lines take the new supplier / order ref / batch / invoice.
CREATE OR REPLACE FUNCTION public.import_shipment_orders_cascade()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.import_shipment_lines SET supplier_id = NEW.supplier_id, order_ref = NEW.order_ref, batch = NEW.batch,
         supplier_invoice_no = NEW.supplier_invoice_no, supplier_invoice_date = NEW.supplier_invoice_date
   WHERE import_shipment_order_id = NEW.id
     AND id::text IS DISTINCT FROM nullif(current_setting('import_orders.skip_line', true), '')
     AND (supplier_id, order_ref, batch, supplier_invoice_no, supplier_invoice_date)
         IS DISTINCT FROM (NEW.supplier_id, NEW.order_ref, NEW.batch, NEW.supplier_invoice_no, NEW.supplier_invoice_date);
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS import_shipment_orders_cascade ON public.import_shipment_orders;
CREATE TRIGGER import_shipment_orders_cascade AFTER UPDATE ON public.import_shipment_orders
  FOR EACH ROW EXECUTE FUNCTION public.import_shipment_orders_cascade();

-- A shipment order with no lines left is removed (kept in history, put back by Undo).
CREATE OR REPLACE FUNCTION public.import_shipment_lines_tidy()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.import_shipment_order_id IS NOT NULL AND (TG_OP = 'DELETE' OR NEW.import_shipment_order_id IS DISTINCT FROM OLD.import_shipment_order_id)
     AND NOT EXISTS (SELECT 1 FROM public.import_shipment_lines WHERE import_shipment_order_id = OLD.import_shipment_order_id) THEN
    DELETE FROM public.import_shipment_orders WHERE id = OLD.import_shipment_order_id;
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS import_shipment_lines_tidy ON public.import_shipment_lines;
CREATE TRIGGER import_shipment_lines_tidy AFTER UPDATE OR DELETE ON public.import_shipment_lines
  FOR EACH ROW EXECUTE FUNCTION public.import_shipment_lines_tidy();

-- Same touch / history triggers and read access as the other tables.
DROP TRIGGER IF EXISTS import_shipment_orders_touch ON public.import_shipment_orders;
CREATE TRIGGER import_shipment_orders_touch BEFORE INSERT OR UPDATE ON public.import_shipment_orders
  FOR EACH ROW EXECUTE FUNCTION public.import_orders_touch();
DROP TRIGGER IF EXISTS import_shipment_orders_log ON public.import_shipment_orders;
CREATE TRIGGER import_shipment_orders_log AFTER INSERT OR UPDATE OR DELETE ON public.import_shipment_orders
  FOR EACH ROW EXECUTE FUNCTION public.import_orders_log();
REVOKE ALL ON public.import_shipment_orders FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.import_shipment_orders TO authenticated;
ALTER TABLE public.import_shipment_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS import_orders_read ON public.import_shipment_orders;
CREATE POLICY import_orders_read ON public.import_shipment_orders FOR SELECT USING (public.import_orders_can_use());

-- ── 4. Calculated views ──────────────────────────────────────────────────────

-- Shipment status: Draft and Cancelled shipments count for nothing.
CREATE OR REPLACE VIEW public.import_shipment_status WITH (security_invoker = true) AS
SELECT s.id AS import_shipment_id,
       CASE WHEN s.state = 'Cancelled' THEN 'Cancelled'
            WHEN s.state = 'Draft' THEN 'Draft'
            WHEN s.inward_date IS NOT NULL OR s.legacy_status = 'CLOSED' THEN 'Inwarded'
            WHEN b.n > 0 AND b.undated = 0
                 AND (b.whole > 0 OR NOT EXISTS (
                       SELECT 1 FROM public.import_shipment_lines sl
                        WHERE sl.import_shipment_id = s.id AND sl.supplier_id IS NOT NULL
                          AND NOT EXISTS (SELECT 1 FROM public.import_shipment_boes x
                                           WHERE x.import_shipment_id = s.id AND x.supplier_id = sl.supplier_id))) THEN 'BOE Filed'
            WHEN s.actual_arrival_date IS NOT NULL THEN 'Arrived'
            ELSE 'In Transit' END AS status,
       coalesce(s.actual_arrival_date, s.est_arrival_date) AS expected_arrival,
       coalesce(b.n, 0) AS boe_count,
       coalesce(b.n - b.undated, 0) AS boes_filed
  FROM public.import_shipments s
  LEFT JOIN (SELECT import_shipment_id, count(*) n, count(*) FILTER (WHERE boe_date IS NULL) undated,
                    count(*) FILTER (WHERE supplier_id IS NULL) whole
               FROM public.import_shipment_boes GROUP BY import_shipment_id) b ON b.import_shipment_id = s.id;

-- Per order line (worked out per line through the order_line_id index — see 004 for why):
--   shipped      dispatched qty linked to the line, all batches and shipments, Saved shipments only
--   pending      ordered − shipped; 0 when the PI is Closed or Cancelled
--   closed short Closed PIs only: ordered − shipped
CREATE OR REPLACE VIEW public.import_order_line_totals WITH (security_invoker = true) AS
SELECT l.id AS order_line_id,
       coalesce(t.shipped, 0) AS shipped_qty,
       coalesce(t.in_transit, 0) AS in_transit_qty,
       coalesce(t.inwarded, 0) AS inwarded_qty,
       CASE WHEN o.state IN ('Closed', 'Cancelled') THEN 0
            WHEN l.order_qty IS NULL THEN NULL
            ELSE greatest(l.order_qty - coalesce(t.shipped, 0), 0) END AS pending_qty,
       CASE WHEN o.state = 'Closed' AND l.order_qty IS NOT NULL THEN greatest(l.order_qty - coalesce(t.shipped, 0), 0) END AS closed_short_qty,
       coalesce(t.shipments, 0) AS shipment_count
  FROM public.import_order_lines l
  JOIN public.import_orders o ON o.id = l.import_order_id
  LEFT JOIN LATERAL (
    SELECT sum(sl.dispatched_qty) AS shipped,
           coalesce(sum(sl.dispatched_qty) FILTER (WHERE NOT x.inwarded), 0) AS in_transit,
           coalesce(sum(coalesce(sl.inward_qty, sl.dispatched_qty)) FILTER (WHERE x.inwarded), 0) AS inwarded,
           count(DISTINCT sl.import_shipment_id) AS shipments
      FROM public.import_shipment_lines sl
      JOIN public.import_shipments s ON s.id = sl.import_shipment_id
      CROSS JOIN LATERAL (SELECT (s.inward_date IS NOT NULL OR s.legacy_status IS NOT DISTINCT FROM 'CLOSED') AS inwarded) x
     WHERE sl.order_line_id = l.id AND s.state = 'Saved') t ON true;

-- The SKU master, matched ignoring case and repeated spaces. Read live: a SKU added to the master
-- later stops showing an alert everywhere by itself. Nothing here writes to item_master.
CREATE OR REPLACE VIEW public.import_sku_master WITH (security_invoker = true) AS
SELECT DISTINCT ON (k) k, product_code AS sku, name
  FROM (SELECT upper(btrim(regexp_replace(product_code, '\s+', ' ', 'g'))) AS k, product_code, name
          FROM public.item_master WHERE product_code IS NOT NULL AND btrim(product_code) <> '') x
 ORDER BY k, product_code;

REVOKE ALL ON public.import_shipment_status, public.import_order_line_totals, public.import_sku_master FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.import_shipment_status, public.import_order_line_totals, public.import_sku_master TO authenticated;

-- ── 5. Move the existing data (once) and compare totals ──────────────────────

DO $$
DECLARE
  v_before jsonb;
  v_after jsonb;
  v_mixed jsonb;
  v_dates jsonb;
  v_bad text[];
  k text;
BEGIN
  IF EXISTS (SELECT 1 FROM public.import_orders_migrations WHERE name = '005') THEN RETURN; END IF;
  PERFORM set_config('import_orders.source', 'migration', true);
  PERFORM set_config('import_orders.file_name', '005_import_orders_pi.sql', true);
  PERFORM set_config('import_orders.upload_id', '', true);

  SELECT jsonb_build_object(
    'pis', (SELECT count(*) FROM public.import_orders),
    'product_lines', (SELECT count(*) FROM public.import_order_lines),
    'shipments', (SELECT count(*) FROM public.import_shipments),
    'shipment_lines', (SELECT count(*) FROM public.import_shipment_lines),
    'shipment_orders', (SELECT count(*) FROM (SELECT DISTINCT import_shipment_id, order_ref, batch FROM public.import_shipment_lines) x),
    'ordered_qty', (SELECT coalesce(sum(order_qty), 0) FROM public.import_order_lines),
    'order_value', (SELECT coalesce(round(sum(order_qty * rate_usd), 2), 0) FROM public.import_order_lines),
    'dispatched_qty', (SELECT coalesce(sum(dispatched_qty), 0) FROM public.import_shipment_lines),
    'shipped_qty', (SELECT coalesce(sum(sl.dispatched_qty), 0) FROM public.import_shipment_lines sl
                      JOIN public.import_shipments s ON s.id = sl.import_shipment_id
                     WHERE sl.order_line_id IS NOT NULL AND NOT s.is_cancelled),
    'boes', (SELECT count(*) FROM public.import_shipment_boes))
    INTO v_before;

  -- PIs whose products had different states (listed in the result)
  SELECT coalesce(jsonb_agg(jsonb_build_object('pi_number', o.pi_number, 'line_states', x.states) ORDER BY o.pi_number), '[]')
    INTO v_mixed
    FROM public.import_orders o
    JOIN (SELECT import_order_id, jsonb_object_agg(line_state, n) states FROM (
            SELECT import_order_id, line_state, count(*) n FROM public.import_order_lines GROUP BY 1, 2) y
           GROUP BY 1 HAVING count(*) > 1) x ON x.import_order_id = o.id;
  -- PI state from its lines: all Cancelled = Cancelled; all Closed / Cancelled = Closed; any Open = Open; else Hold
  UPDATE public.import_orders o SET state = x.st
    FROM (SELECT import_order_id,
                 CASE WHEN bool_and(line_state = 'Cancelled') THEN 'Cancelled'
                      WHEN bool_and(line_state IN ('Closed', 'Cancelled')) THEN 'Closed'
                      WHEN bool_or(line_state = 'Open') THEN 'Open'
                      WHEN bool_or(line_state = 'Hold') THEN 'Hold' ELSE 'Open' END AS st
            FROM public.import_order_lines GROUP BY 1) x
   WHERE x.import_order_id = o.id AND o.state IS DISTINCT FROM x.st;

  -- PI ready-by date: the latest date of its products; products with that date then follow the PI,
  -- products with another date keep it (listed in the result).
  SELECT coalesce(jsonb_agg(jsonb_build_object('pi_number', o.pi_number, 'dates', x.dates) ORDER BY o.pi_number), '[]')
    INTO v_dates
    FROM public.import_orders o
    JOIN (SELECT import_order_id, jsonb_agg(DISTINCT est_readiness_date ORDER BY est_readiness_date) dates
            FROM public.import_order_lines WHERE est_readiness_date IS NOT NULL GROUP BY 1 HAVING count(DISTINCT est_readiness_date) > 1) x
      ON x.import_order_id = o.id;
  UPDATE public.import_orders o SET est_readiness_date = x.d
    FROM (SELECT import_order_id, max(est_readiness_date) d FROM public.import_order_lines GROUP BY 1 HAVING max(est_readiness_date) IS NOT NULL) x
   WHERE x.import_order_id = o.id AND o.est_readiness_date IS NULL;
  UPDATE public.import_order_lines l SET est_readiness_date = NULL
    FROM public.import_orders o WHERE o.id = l.import_order_id AND l.est_readiness_date = o.est_readiness_date;

  -- Shipment state from the old cancelled flag
  UPDATE public.import_shipments SET state = 'Cancelled' WHERE is_cancelled AND state <> 'Cancelled';

  -- One shipment order per shipment + order ref + batch (supplier / invoice: the latest value)
  INSERT INTO public.import_shipment_orders (import_shipment_id, order_ref, batch, supplier_id, supplier_invoice_no, supplier_invoice_date)
  SELECT import_shipment_id, order_ref, batch,
         (array_agg(supplier_id ORDER BY updated_at DESC) FILTER (WHERE supplier_id IS NOT NULL))[1],
         (array_agg(supplier_invoice_no ORDER BY updated_at DESC) FILTER (WHERE supplier_invoice_no IS NOT NULL))[1],
         (array_agg(supplier_invoice_date ORDER BY updated_at DESC) FILTER (WHERE supplier_invoice_date IS NOT NULL))[1]
    FROM public.import_shipment_lines WHERE import_shipment_order_id IS NULL
   GROUP BY 1, 2, 3
  ON CONFLICT (import_shipment_id, order_ref, batch) DO NOTHING;
  UPDATE public.import_shipment_lines l SET import_shipment_order_id = p.id
    FROM public.import_shipment_orders p
   WHERE l.import_shipment_order_id IS NULL AND p.import_shipment_id = l.import_shipment_id AND p.order_ref = l.order_ref AND p.batch = l.batch;
  -- The order of a shipment order with no PI ref: the one order all its linked lines belong to
  UPDATE public.import_shipment_orders p SET import_order_id = x.oid
    FROM (SELECT sl.import_shipment_order_id pid, (array_agg(DISTINCT ol.import_order_id))[1] oid
            FROM public.import_shipment_lines sl JOIN public.import_order_lines ol ON ol.id = sl.order_line_id
           GROUP BY 1 HAVING count(DISTINCT ol.import_order_id) = 1) x
   WHERE p.id = x.pid AND p.import_order_id IS NULL;

  SELECT jsonb_build_object(
    'pis', (SELECT count(*) FROM public.import_orders),
    'product_lines', (SELECT count(*) FROM public.import_order_lines),
    'shipments', (SELECT count(*) FROM public.import_shipments),
    'shipment_lines', (SELECT count(*) FROM public.import_shipment_lines),
    'shipment_orders', (SELECT count(*) FROM public.import_shipment_orders),
    'ordered_qty', (SELECT coalesce(sum(order_qty), 0) FROM public.import_order_lines),
    'order_value', (SELECT coalesce(round(sum(order_qty * rate_usd), 2), 0) FROM public.import_order_lines),
    'dispatched_qty', (SELECT coalesce(sum(dispatched_qty), 0) FROM public.import_shipment_lines),
    'shipped_qty', (SELECT coalesce(sum(shipped_qty), 0) FROM public.import_order_line_totals),
    'boes', (SELECT count(*) FROM public.import_shipment_boes))
    INTO v_after;

  v_bad := ARRAY(SELECT k2 FROM jsonb_object_keys(v_before) k2 WHERE (v_before -> k2) IS DISTINCT FROM (v_after -> k2));
  IF EXISTS (SELECT 1 FROM public.import_shipment_lines WHERE import_shipment_order_id IS NULL) THEN v_bad := v_bad || 'lines without a shipment order'::text; END IF;
  IF v_bad <> '{}' THEN
    RAISE EXCEPTION 'Import Orders 005: totals differ after the move (%). Before %, after %. Nothing was changed.',
      array_to_string(v_bad, ', '), v_before, v_after;
  END IF;

  INSERT INTO public.import_orders_migrations (name, result)
  VALUES ('005', jsonb_build_object('before', v_before, 'after', v_after, 'mixed_state_pis', v_mixed, 'pis_with_several_dates', v_dates));
  PERFORM set_config('import_orders.source', '', true);
  PERFORM set_config('import_orders.file_name', '', true);
END $$;

-- ── 6. Save engine: helpers ──────────────────────────────────────────────────

-- A nested save (Edit shipment → its lines) keeps the save record of the outer call.
CREATE OR REPLACE FUNCTION public.import_orders_begin(p_source text, p_file_name text)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  IF p_source IS NULL OR p_source NOT IN ('upload', 'grid', 'bulk action', 'undo') THEN RAISE EXCEPTION 'Unknown source %', p_source; END IF;
  IF nullif(current_setting('import_orders.source', true), '') IS NULL THEN
    PERFORM set_config('import_orders.upload_id', '', true);
  END IF;
  PERFORM set_config('import_orders.source', p_source, true);
  PERFORM set_config('import_orders.file_name', coalesce(p_file_name, ''), true);
END $$;

CREATE OR REPLACE FUNCTION public.import_orders_choices(p text)
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p
    WHEN 'inco' THEN ARRAY['EXW','FCA','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP']
    WHEN 'payment' THEN ARRAY['Unpaid','Sent for Payment','Advance Paid','Fully Paid','Paid - type not stated']
    WHEN 'priority' THEN ARRAY['Normal','Important']
    WHEN 'line_state' THEN ARRAY['Open','Hold','Closed','Cancelled']
    WHEN 'pi_state' THEN ARRAY['Open','Hold','Closed','Cancelled']
    WHEN 'mode' THEN ARRAY['Sea','Air','Road','Courier']
    WHEN 'legacy_status' THEN ARRAY['CLOSED','INTRANSIT']
  END
$$;

-- Upload fields. The PI's state is now one value per PI; the old per-product state, lead time and
-- "ready" flag are no longer read from files (their columns stay hidden in the table).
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
  ('orders', 'order', 'state', 'PI State', 'c', 'pi_state'),
  ('orders', 'line', 'sku', 'SKU', 'u', NULL),
  ('orders', 'line', 'product_description', 'Product Description', 't', NULL),
  ('orders', 'line', 'line_no', 'Line No.', 'i', NULL),
  ('orders', 'line', 'order_qty', 'Order Qty', 'n', NULL),
  ('orders', 'line', 'uom', 'UOM', 'u', NULL),
  ('orders', 'line', 'rate_usd', 'Rate ($)', 'n', NULL),
  ('orders', 'line', 'priority', 'Priority', 'c', 'priority'),
  ('orders', 'line', 'remarks', 'Remarks', 't', NULL),
  ('orders', 'line', 'est_readiness_date', 'Ready by', 'd', NULL),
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

-- The SKU as written in the SKU master (ignoring case and repeated spaces), else as given.
CREATE OR REPLACE FUNCTION public.import_orders_sku(p text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT m.sku FROM public.import_sku_master m WHERE m.k = upper(public.import_orders_squash(p))),
                  upper(public.import_orders_squash(p)))
$$;
CREATE OR REPLACE FUNCTION public.import_orders_sku_known(p text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.import_sku_master m WHERE m.k = upper(public.import_orders_squash(p)))
$$;

-- Set the PI's ready-by date when it has none: the latest date of its products; products with that
-- date then follow the PI. A PI still a draft becomes Open once every product has a SKU or name
-- and a quantity above zero (p_promote).
CREATE OR REPLACE FUNCTION public.import_orders_tidy_pi(p_order_id uuid, p_promote boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_d date;
BEGIN
  IF (SELECT est_readiness_date FROM public.import_orders WHERE id = p_order_id) IS NULL THEN
    SELECT max(est_readiness_date) INTO v_d FROM public.import_order_lines WHERE import_order_id = p_order_id;
    IF v_d IS NOT NULL THEN
      UPDATE public.import_orders SET est_readiness_date = v_d WHERE id = p_order_id;
    END IF;
  END IF;
  UPDATE public.import_order_lines l SET est_readiness_date = NULL
    FROM public.import_orders o WHERE o.id = p_order_id AND l.import_order_id = o.id AND l.est_readiness_date = o.est_readiness_date;
  IF p_promote AND (SELECT state FROM public.import_orders WHERE id = p_order_id) = 'Draft'
     AND EXISTS (SELECT 1 FROM public.import_order_lines WHERE import_order_id = p_order_id)
     AND NOT EXISTS (SELECT 1 FROM public.import_order_lines WHERE import_order_id = p_order_id AND NOT coalesce(order_qty > 0, false)) THEN
    UPDATE public.import_orders SET state = 'Open', draft_issues = NULL WHERE id = p_order_id;
  END IF;
END $$;

-- ── 7. Upload / grid saves (rows) ────────────────────────────────────────────
-- As in 004 (speed fixes included), plus:
--   opts.partial = true (uploads): each PI / shipment saves completely or not at all. A new PI or
--     shipment with errors is saved as a Draft with the values that are valid (the problems are
--     listed, and kept on the PI in draft_issues); a saved one with errors is left as it was.
--   A new product needs a quantity above zero. A product's ready-by date equal to its PI's date is
--   "same as PI". Draft and Cancelled shipments count for nothing.
CREATE OR REPLACE FUNCTION public.import_orders_save_orders(p_rows jsonb, p_opts jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_src text := coalesce(p_opts->>'source', 'upload');
  v_dry boolean := coalesce((p_opts->>'dry_run')::boolean, true);
  v_confirm boolean := coalesce((p_opts->>'confirm_stale')::boolean, false);
  v_clear boolean := coalesce(p_opts->>'source', 'upload') <> 'upload';
  v_partial boolean := coalesce((p_opts->>'partial')::boolean, false);
  v_out jsonb;
  v_saved boolean := false;
  v_sum jsonb;
  r record;
  g record;
  c record;
  v_draft boolean;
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
    -- SKU master, normalised once per call (looking it up row by row re-planned the query each time)
    DROP TABLE IF EXISTS _io_sm;
    CREATE TEMP TABLE _io_sm ON COMMIT DROP AS SELECT k, sku AS code FROM public.import_sku_master;
    CREATE UNIQUE INDEX ON _io_sm (k);
    UPDATE _io_in i SET l_patch = jsonb_set(i.l_patch, '{sku}', to_jsonb(coalesce(m.code, upper(public.import_orders_squash(i.l_patch->>'sku')))))
      FROM _io_in i2 LEFT JOIN _io_sm m ON m.k = upper(public.import_orders_squash(i2.l_patch->>'sku'))
     WHERE i2.seq = i.seq AND jsonb_typeof(i.l_patch->'sku') = 'string';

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

    -- A new product needs a quantity above zero (a draft PI may save without it). Not asked for a PI
    -- the file marks Closed or Cancelled (old sheets: finished orders with blank quantities).
    UPDATE _io_in SET errors = errors || 'Order Qty missing (a new product needs a quantity above zero)'::text
     WHERE line_id IS NULL AND item_key IS NOT NULL AND coalesce((l_patch->>'order_qty')::numeric, 0) <= 0
       AND coalesce(o_patch->>'state', '') NOT IN ('Closed', 'Cancelled')
       AND NOT EXISTS (SELECT 1 FROM unnest(errors) e WHERE e LIKE 'Order Qty%');

    UPDATE _io_in SET first_of_group = true
     WHERE seq IN (SELECT DISTINCT ON (gk) seq FROM _io_in WHERE gk IS NOT NULL ORDER BY gk, seq);
    CREATE INDEX ON _io_in (gk);
    ANALYZE _io_in;
    DROP TABLE IF EXISTS _io_bad;
    CREATE TEMP TABLE _io_bad ON COMMIT DROP AS SELECT DISTINCT gk FROM _io_in WHERE errors <> '{}' AND gk IS NOT NULL;
    -- Uploads: a new PI with errors is saved as a Draft (valid values only) when it has a PI Number
    -- and a supplier and its errors are about single values or products.
    DROP TABLE IF EXISTS _io_draft;
    CREATE TEMP TABLE _io_draft ON COMMIT DROP AS
      SELECT b.gk FROM _io_bad b
       WHERE v_partial
         AND NOT EXISTS (SELECT 1 FROM _io_in i WHERE i.gk = b.gk AND (i.order_id IS NOT NULL OR i.pi_key IS NULL))
         AND EXISTS (SELECT 1 FROM _io_in i WHERE i.gk = b.gk AND i.supplier_id IS NOT NULL)
         AND NOT EXISTS (SELECT 1 FROM _io_in i, unnest(i.errors) e WHERE i.gk = b.gk
                          AND (e LIKE '%two different suppliers%' OR e LIKE '%already saved under supplier%' OR e LIKE 'Company Name missing%' OR e LIKE 'PI Number missing%'));
    DELETE FROM _io_bad WHERE gk IN (SELECT gk FROM _io_draft);

    -- ── Orders: one per group (PI) ──
    -- Per-group steps below look rows up by gk; columns that differ inside a group are found in one pass.
    -- The earlier whole-table UPDATEs leave many dead row versions (no vacuum inside a transaction):
    -- copy the live rows back into a fresh table first.
    DROP TABLE IF EXISTS _io_cp;
    CREATE TEMP TABLE _io_cp ON COMMIT DROP AS SELECT * FROM _io_in;
    TRUNCATE _io_in;
    INSERT INTO _io_in SELECT * FROM _io_cp;
    DROP TABLE _io_cp;
    CREATE INDEX ON _io_in (gk);
    ANALYZE _io_in;
    DROP TABLE IF EXISTS _io_conf;
    CREATE TEMP TABLE _io_conf ON COMMIT DROP AS
      SELECT i.gk, e.key, array_agg(DISTINCT e.value #>> '{}') AS vals
        FROM _io_in i, jsonb_each(i.o_patch) e
       WHERE i.gk IS NOT NULL AND jsonb_typeof(e.value) <> 'null'
       GROUP BY i.gk, e.key HAVING count(DISTINCT e.value) > 1;
    CREATE INDEX ON _io_conf (gk);
    FOR g IN SELECT gk, min(seq) fseq, bool_or(errors <> '{}') bad, (array_agg(order_id))[1] order_id,
                    (array_agg(pi_key ORDER BY seq))[1] pi_key,
                    (array_agg(supplier_id ORDER BY seq) FILTER (WHERE supplier_id IS NOT NULL))[1] supplier_id
               FROM _io_in WHERE gk IS NOT NULL GROUP BY gk LOOP
      v_draft := EXISTS (SELECT 1 FROM _io_draft d WHERE d.gk = g.gk);
      IF g.bad AND NOT v_draft THEN CONTINUE; END IF;
      -- Merge the order columns of the group's rows: the first value wins; a different value is a warning.
      -- The group's rows: for each column the first value wins; a different value is a warning.
      SELECT coalesce(jsonb_object_agg(f.key, f.val), '{}') INTO v_patch FROM (
        SELECT DISTINCT ON (e.key) e.key, e.value val FROM _io_in i, jsonb_each(i.o_patch) e WHERE i.gk = g.gk ORDER BY e.key, i.seq) f;
      FOR c IN SELECT cf.key, sp.label, cf.vals FROM _io_conf cf
                 JOIN public.import_orders_spec() sp ON sp.col = cf.key AND sp.lvl = 'order'
                WHERE cf.gk = g.gk ORDER BY cf.key LOOP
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
                       jsonb_build_object('id', gen_random_uuid(), 'pi_key', g.pi_key, 'state', 'Open') || v_patch);
        IF jsonb_typeof(v_patch->'state') IS DISTINCT FROM 'string' THEN v_new_ord.state := 'Open'; END IF;
        IF v_draft THEN
          v_new_ord.state := 'Draft';
          v_new_ord.draft_issues := (SELECT to_jsonb(public.import_orders_uniq(array_agg(e ORDER BY i.seq)))
                                       FROM _io_in i, unnest(i.errors) e WHERE i.gk = g.gk);
        END IF;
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
            balance_amount_usd = v_new_ord.balance_amount_usd, balance_payment_date = v_new_ord.balance_payment_date,
            state = coalesce(v_new_ord.state, v_ord.state)
           WHERE id = v_ord.id;
        END IF;
        UPDATE _io_in SET changes = v_changes WHERE gk = g.gk AND first_of_group;
      END IF;
    END LOOP;

    -- ── Lines ──
    FOR r IN SELECT * FROM _io_in WHERE gk IS NOT NULL ORDER BY seq LOOP
      IF EXISTS (SELECT 1 FROM _io_bad b WHERE b.gk = r.gk) OR r.order_id IS NULL THEN CONTINUE; END IF;
      -- In a draft PI a row with errors still saves its valid values, unless it cannot be a product
      IF r.errors <> '{}' AND (NOT EXISTS (SELECT 1 FROM _io_draft d WHERE d.gk = r.gk) OR r.item_key IS NULL
         OR EXISTS (SELECT 1 FROM unnest(r.errors) e WHERE e LIKE '%same product%' OR e LIKE '%row_id%')) THEN CONTINUE; END IF;
      v_patch := r.l_patch || jsonb_build_object('line_no', r.line_no);
      -- NOT NULL columns: a cleared cell keeps the saved value
      IF jsonb_typeof(v_patch->'priority') = 'null' THEN v_patch := v_patch - 'priority'; END IF;
      SELECT * INTO v_ord FROM public.import_orders WHERE id = r.order_id;
      -- A ready-by date equal to the PI's date means "same as PI"
      IF v_patch ? 'est_readiness_date' AND v_ord.est_readiness_date IS NOT NULL
         AND (v_patch->>'est_readiness_date')::date = v_ord.est_readiness_date THEN
        v_patch := jsonb_set(v_patch, '{est_readiness_date}', 'null'::jsonb);
      END IF;

      IF r.line_id IS NULL THEN
        v_new_line := jsonb_populate_record(NULL::public.import_order_lines,
          jsonb_build_object('id', gen_random_uuid(), 'import_order_id', r.order_id, 'priority', 'Normal',
                             'readiness_confirmed', false, 'line_state', 'Open') || v_patch);
        v_new_line.item_key := public.import_orders_item_key(v_new_line.sku, v_new_line.product_description);
        INSERT INTO public.import_order_lines SELECT (v_new_line).*;
        UPDATE _io_in SET line_id = v_new_line.id, action = 'new' WHERE seq = r.seq;
      ELSE
        SELECT * INTO v_line FROM public.import_order_lines WHERE id = r.line_id;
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
    -- PI ready-by date from its products; a draft PI with no problems left becomes Open
    FOR g IN SELECT order_id, bool_or(errors <> '{}') bad FROM _io_in
              WHERE order_id IS NOT NULL AND gk NOT IN (SELECT gk FROM _io_bad) GROUP BY order_id LOOP
      PERFORM public.import_orders_tidy_pi(g.order_id, NOT g.bad);
    END LOOP;
    UPDATE _io_in SET action = 'draft' WHERE gk IN (SELECT gk FROM _io_draft) AND errors = '{}' AND action IS NOT NULL;
    UPDATE _io_in SET action = 'skipped' WHERE gk IN (SELECT gk FROM _io_bad) AND errors = '{}';

    -- ── Warnings, on the saved state ──
    FOR r IN SELECT i.seq, i.first_of_group, l.*, o.order_date AS o_date, o.inco_term AS o_inco, o.supplier_id AS o_sup, o.pi_number AS o_pi,
                    o.state AS o_state, o.est_readiness_date AS o_ready
               FROM _io_in i JOIN public.import_order_lines l ON l.id = i.line_id JOIN public.import_orders o ON o.id = l.import_order_id
              WHERE i.errors = '{}' LOOP
      v_warn := '{}';
      IF r.first_of_group AND r.o_date IS NULL THEN v_warn := v_warn || 'Order Date missing'::text; END IF;
      IF r.first_of_group AND r.o_inco IS NULL THEN v_warn := v_warn || 'Inco Term missing'::text; END IF;
      IF r.order_qty IS NULL THEN v_warn := v_warn || 'Order Qty missing'::text; END IF;
      IF r.rate_usd IS NULL THEN v_warn := v_warn || 'Rate missing'::text; END IF;
      IF r.uom IS NULL THEN v_warn := v_warn || 'UOM missing'::text; END IF;
      IF r.o_state IN ('Draft', 'Open', 'Hold') AND coalesce(r.est_readiness_date, r.o_ready) IS NULL THEN
        v_warn := v_warn || 'Ready-by date missing'::text;
      END IF;
      IF r.sku IS NULL THEN v_warn := v_warn || 'No SKU assigned yet'::text;
      ELSIF NOT EXISTS (SELECT 1 FROM _io_sm WHERE k = upper(btrim(r.sku))) THEN v_warn := v_warn || format('SKU %s is not in the SKU master', r.sku);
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
      IF coalesce(r.est_readiness_date, r.o_ready) < r.o_date THEN v_warn := v_warn || 'Dates in the wrong order: ready-by date is before the order date'::text; END IF;
      UPDATE _io_in SET warnings = warnings || v_warn,
                        label = concat_ws(' · ', r.o_pi, coalesce(r.sku, r.product_description), CASE WHEN r.line_no > 1 THEN 'line ' || r.line_no END)
       WHERE seq = r.seq;
    END LOOP;
    UPDATE _io_in SET label = concat_ws(' · ', rw->>'pi_number', coalesce(nullif(rw->>'sku', ''), rw->>'product_description')) WHERE label IS NULL;

    SELECT jsonb_build_object(
             'rows', coalesce(jsonb_agg(jsonb_build_object('line', line, 'action', CASE WHEN errors <> '{}' THEN 'error' ELSE action END,
                       'key', label, 'row_id', line_id, 'changes', changes, 'errors', to_jsonb(public.import_orders_uniq(errors)),
                       'warnings', to_jsonb(public.import_orders_uniq(warnings)), 'stale', stale,
                       'group', coalesce(pi_key, gk), 'group_result', CASE WHEN gk IN (SELECT gk FROM _io_draft) THEN 'draft'
                                                                     WHEN gk IN (SELECT gk FROM _io_bad) THEN 'skipped' ELSE 'saved' END,
                       'sku_status', CASE WHEN l_patch ? 'sku' AND jsonb_typeof(l_patch->'sku') = 'string'
                                          THEN CASE WHEN EXISTS (SELECT 1 FROM _io_sm m WHERE m.code = l_patch->>'sku') THEN 'found' ELSE 'missing' END
                                          WHEN sku IS NULL THEN 'blank' END) ORDER BY seq), '[]'),
             'summary', jsonb_build_object(
               'rows', count(*),
               'added', count(*) FILTER (WHERE errors = '{}' AND action = 'new'),
               'updated', count(*) FILTER (WHERE errors = '{}' AND action = 'update'),
               'unchanged', count(*) FILTER (WHERE errors = '{}' AND action = 'unchanged'),
               'errors', count(*) FILTER (WHERE errors <> '{}'),
               'warnings', count(*) FILTER (WHERE warnings <> '{}'),
               'stale', count(*) FILTER (WHERE stale),
               'orders_added', (SELECT count(*) FROM public.import_orders o WHERE o.created_at = now() AND o.state <> 'Draft'),
               'drafts', (SELECT count(*) FROM _io_draft),
               'pis_skipped', (SELECT count(*) FROM _io_bad),
               'pis_saved', (SELECT count(DISTINCT gk) FROM _io_in WHERE gk IS NOT NULL AND gk NOT IN (SELECT gk FROM _io_bad) AND gk NOT IN (SELECT gk FROM _io_draft)),
               'suppliers_added', (SELECT count(*) FROM _io_sup WHERE created)))
      INTO v_out FROM _io_in;

    IF ((v_out->'summary'->>'errors')::int > 0 AND NOT v_partial) OR v_dry OR ((v_out->'summary'->>'stale')::int > 0 AND NOT v_confirm) THEN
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
  v_partial boolean := coalesce((p_opts->>'partial')::boolean, false);
  v_draft boolean;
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
    -- SKU master, normalised once per call (looking it up row by row re-planned the query each time)
    DROP TABLE IF EXISTS _io_sm;
    CREATE TEMP TABLE _io_sm ON COMMIT DROP AS SELECT k, sku AS code FROM public.import_sku_master;
    CREATE UNIQUE INDEX ON _io_sm (k);
    UPDATE _io_in i SET l_patch = jsonb_set(i.l_patch, '{sku}', to_jsonb(coalesce(m.code, upper(public.import_orders_squash(i.l_patch->>'sku')))))
      FROM _io_in i2 LEFT JOIN _io_sm m ON m.k = upper(public.import_orders_squash(i2.l_patch->>'sku'))
     WHERE i2.seq = i.seq AND jsonb_typeof(i.l_patch->'sku') = 'string';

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
    -- Uploads: a new shipment with errors is saved as a Draft (valid values only; a draft counts for nothing)
    DROP TABLE IF EXISTS _io_draft;
    CREATE TEMP TABLE _io_draft ON COMMIT DROP AS
      SELECT b.gk FROM _io_bad b
       WHERE v_partial
         AND NOT EXISTS (SELECT 1 FROM _io_in i WHERE i.gk = b.gk AND (i.shipment_pk IS NOT NULL OR i.sid IS NULL))
         AND NOT EXISTS (SELECT 1 FROM _io_in i, unnest(i.errors) e WHERE i.gk = b.gk AND (e LIKE 'Shipment Id missing%' OR e LIKE '%already exists%'));
    DELETE FROM _io_bad WHERE gk IN (SELECT gk FROM _io_draft);
    -- Suppliers already on each existing shipment (for "a new supplier in a shipment that already exists")
    DROP TABLE IF EXISTS _io_presup;
    CREATE TEMP TABLE _io_presup ON COMMIT DROP AS
      SELECT DISTINCT sl.import_shipment_id, sl.supplier_id FROM public.import_shipment_lines sl
       WHERE sl.import_shipment_id IN (SELECT shipment_pk FROM _io_in WHERE shipment_existed);

    -- ── Shipments: one per Shipment Id ──
    -- Per-group steps below look rows up by gk; columns that differ inside a group are found in one pass.
    -- The earlier whole-table UPDATEs leave many dead row versions (no vacuum inside a transaction):
    -- copy the live rows back into a fresh table first.
    DROP TABLE IF EXISTS _io_cp;
    CREATE TEMP TABLE _io_cp ON COMMIT DROP AS SELECT * FROM _io_in;
    TRUNCATE _io_in;
    INSERT INTO _io_in SELECT * FROM _io_cp;
    DROP TABLE _io_cp;
    CREATE INDEX ON _io_in (gk);
    ANALYZE _io_in;
    DROP TABLE IF EXISTS _io_conf;
    CREATE TEMP TABLE _io_conf ON COMMIT DROP AS
      SELECT i.gk, e.key, array_agg(DISTINCT e.value #>> '{}') AS vals
        FROM _io_in i, jsonb_each(i.s_patch) e
       WHERE i.gk IS NOT NULL AND jsonb_typeof(e.value) <> 'null' AND e.key NOT IN ('is_legacy', 'legacy_status')
       GROUP BY i.gk, e.key HAVING count(DISTINCT e.value) > 1;
    CREATE INDEX ON _io_conf (gk);
    FOR g IN SELECT gk, bool_or(errors <> '{}') bad, (array_agg(shipment_pk))[1] shipment_pk, (array_agg(sid ORDER BY seq))[1] sid
               FROM _io_in WHERE gk IS NOT NULL GROUP BY gk LOOP
      v_draft := EXISTS (SELECT 1 FROM _io_draft d WHERE d.gk = g.gk);
      IF g.bad AND NOT v_draft THEN CONTINUE; END IF;
      -- Shipment details: for each column the first value wins; a different value is a warning.
      SELECT coalesce(jsonb_object_agg(f.key, f.val), '{}') INTO v_patch FROM (
        SELECT DISTINCT ON (e.key) e.key, e.value val FROM _io_in i, jsonb_each(i.s_patch) e WHERE i.gk = g.gk ORDER BY e.key, i.seq) f;
      FOR c IN SELECT cf.key, sp.label, cf.vals FROM _io_conf cf
                 JOIN public.import_orders_spec() sp ON sp.col = cf.key AND sp.lvl = 'ship'
                WHERE cf.gk = g.gk ORDER BY cf.key LOOP
        UPDATE _io_in SET warnings = warnings || format('Shipment %s has different %s values in this file (%s) — saved %s',
                  g.sid, c.label, array_to_string(c.vals, ' / '), v_patch->>c.key)
         WHERE gk = g.gk AND first_of_group;
      END LOOP;
      IF jsonb_typeof(v_patch->'shipment_id') = 'null' THEN v_patch := v_patch - 'shipment_id'; END IF;
      IF jsonb_typeof(v_patch->'is_legacy') = 'null' THEN v_patch := v_patch - 'is_legacy'; END IF;

      IF g.shipment_pk IS NULL THEN
        v_new_sh := jsonb_populate_record(NULL::public.import_shipments,
                      jsonb_build_object('id', gen_random_uuid(), 'shipment_id', g.sid, 'is_legacy', false, 'is_cancelled', false) || v_patch);
        v_new_sh.state := CASE WHEN v_draft OR coalesce((p_opts->>'draft')::boolean, false) THEN 'Draft' ELSE 'Saved' END;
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
      IF EXISTS (SELECT 1 FROM _io_bad b WHERE b.gk = r.gk) OR r.shipment_pk IS NULL THEN CONTINUE; END IF;
      IF r.errors <> '{}' AND (NOT EXISTS (SELECT 1 FROM _io_draft d WHERE d.gk = r.gk) OR r.item_key IS NULL
         OR EXISTS (SELECT 1 FROM unnest(r.errors) e WHERE e LIKE '%same product%' OR e LIKE '%row_id%' OR e LIKE '%order_line_id%')) THEN CONTINUE; END IF;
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
    UPDATE _io_in SET action = 'draft' WHERE gk IN (SELECT gk FROM _io_draft) AND errors = '{}' AND action IS NOT NULL;
    UPDATE _io_in SET action = 'skipped' WHERE gk IN (SELECT gk FROM _io_bad) AND errors = '{}';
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
      ELSIF NOT EXISTS (SELECT 1 FROM _io_sm WHERE k = upper(btrim(r.sku))) THEN v_warn := v_warn || format('SKU %s is not in the SKU master', r.sku);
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
             JOIN public.import_shipments xs ON xs.id = x.import_shipment_id AND xs.state = 'Saved'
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
                       'link_status', sl.link_status, 'group', coalesce(i.sid, i.gk),
                       'group_result', CASE WHEN i.gk IN (SELECT gk FROM _io_draft) THEN 'draft' WHEN i.gk IN (SELECT gk FROM _io_bad) THEN 'skipped' ELSE 'saved' END,
                       'sku_status', CASE WHEN sl.sku IS NOT NULL THEN CASE WHEN EXISTS (SELECT 1 FROM _io_sm m WHERE m.code = sl.sku) THEN 'found' ELSE 'missing' END
                                          WHEN sl.id IS NOT NULL THEN 'blank' END) ORDER BY i.seq), '[]'),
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
               'shipments_added', (SELECT count(*) FROM import_shipments s WHERE s.created_at = now() AND s.state = 'Saved'),
               'boes_added', (SELECT count(*) FROM import_shipment_boes x WHERE x.created_at = now()),
               'drafts', (SELECT count(*) FROM _io_draft),
               'shipments_skipped', (SELECT count(*) FROM _io_bad),
               'suppliers_added', (SELECT count(*) FROM _io_sup WHERE created)))
      INTO v_out FROM _io_in i LEFT JOIN public.import_shipment_lines sl ON sl.id = i.line_id;

    IF ((v_out->'summary'->>'errors')::int > 0 AND NOT v_partial) OR v_dry OR ((v_out->'summary'->>'stale')::int > 0 AND NOT v_confirm) THEN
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

-- ── 8. New PI / Edit PI (one PI: details once, products below) ───────────────
-- p: { id (null = new PI), last_updated_at, confirm_stale, draft,
--      values: { pi_number, supplier_id | supplier_name, supplier_order_no, order_date, po_number, inco_term,
--                est_readiness_date, payment_status, advance_amount_usd, advance_payment_date,
--                balance_amount_usd, balance_payment_date, remarks },
--      lines: [{ id?, sku, product_description, order_qty, uom, rate_usd, est_readiness_date, priority, remarks, line_no? }] }
-- The lines list is the whole PI: a saved product left out is removed (refused when it has
-- shipments). Quantity cannot go below the quantity already shipped. Save PI needs PI Number,
-- supplier, and for each product a SKU or name and a quantity above zero; Save as draft (new or
-- draft PIs only) allows missing quantities. SKUs are saved as spelled in the SKU master, with the
-- master's product name when none is typed. Every save is one record (Undo this save).
-- Returns { saved, id, pi_number, save_id, changes, errors: [{line, field, message}], warnings,
--           needs_confirm, their_changes }.
CREATE OR REPLACE FUNCTION public.import_orders_save_pi(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_vals jsonb := coalesce(p->'values', '{}');
  v_lines jsonb := coalesce(p->'lines', '[]');
  v_draft boolean := coalesce((p->>'draft')::boolean, false);
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_ord public.import_orders%ROWTYPE;
  v_new public.import_orders%ROWTYPE;
  v_exists boolean := false;
  v_err jsonb := '[]';
  v_warn text[] := '{}';
  v_pt jsonb;
  v_d jsonb;
  v_sup uuid;
  v_stamp timestamptz;
  v_save uuid;
  v_changes jsonb := '[]';
  v_lch jsonb;
  it jsonb;
  i int;
  v_lp jsonb;
  v_sku text;
  v_desc text;
  v_key text;
  v_no int;
  v_line public.import_order_lines%ROWTYPE;
  v_nl public.import_order_lines%ROWTYPE;
  v_shipped numeric;
  v_keep uuid[] := '{}';
  v_seen text[] := '{}';
  r record;
BEGIN
  PERFORM public.import_orders_begin('grid', NULL);
  IF jsonb_typeof(v_lines) <> 'array' THEN RAISE EXCEPTION 'lines must be a list'; END IF;
  IF jsonb_array_length(v_lines) > 500 THEN RAISE EXCEPTION 'A PI can have at most 500 products'; END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_ord FROM public.import_orders WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'This PI is no longer in the dashboard'; END IF;
    v_exists := true;
    -- Changed by someone else after it was opened: show their changes and ask
    SELECT greatest(v_ord.updated_at, (SELECT max(updated_at) FROM public.import_order_lines WHERE import_order_id = v_id),
                    (SELECT max(changed_at) FROM public.import_orders_history WHERE table_name = 'import_order_lines' AND new_data IS NULL
                        AND old_data->>'import_order_id' = v_id::text)) INTO v_stamp;
    IF nullif(p->>'last_updated_at', '') IS NOT NULL AND v_stamp > (p->>'last_updated_at')::timestamptz + interval '1 millisecond'
       AND NOT coalesce((p->>'confirm_stale')::boolean, false) THEN
      RETURN jsonb_build_object('saved', false, 'needs_confirm', true, 'errors', '[]'::jsonb,
        'their_changes', public.import_orders_pi_changes(v_id, (p->>'last_updated_at')::timestamptz));
    END IF;
    IF v_draft AND v_ord.state <> 'Draft' THEN
      RETURN jsonb_build_object('saved', false, 'errors', jsonb_build_array(jsonb_build_object('line', NULL, 'field', 'state',
        'message', 'Save as draft is only for new PIs and drafts')));
    END IF;
  END IF;

  -- PI details
  v_pt := public.import_orders_patch('orders', 'order', v_vals - 'state', true);
  FOR it IN SELECT to_jsonb(x) FROM jsonb_array_elements_text(v_pt->'errors') x LOOP
    v_err := v_err || jsonb_build_object('line', NULL, 'field', NULL, 'message', it #>> '{}');
  END LOOP;
  v_d := public.import_orders_val('d', NULL, v_vals->>'est_readiness_date');
  IF v_d ? 'e' THEN v_err := v_err || jsonb_build_object('line', NULL, 'field', 'est_readiness_date', 'message', 'Ready by ' || (v_d->>'e')); END IF;
  IF public.import_orders_squash(v_vals->>'pi_number') IS NULL THEN
    v_err := v_err || jsonb_build_object('line', NULL, 'field', 'pi_number', 'message', 'PI Number missing');
  ELSIF EXISTS (SELECT 1 FROM public.import_orders WHERE pi_key = public.import_orders_pi_key(v_vals->>'pi_number') AND id IS DISTINCT FROM v_id) THEN
    v_err := v_err || jsonb_build_object('line', NULL, 'field', 'pi_number', 'message', format('PI %s already exists', public.import_orders_squash(v_vals->>'pi_number')));
  END IF;
  IF nullif(v_vals->>'supplier_id', '') IS NOT NULL THEN
    SELECT id INTO v_sup FROM public.import_suppliers WHERE id::text = v_vals->>'supplier_id';
  ELSIF public.import_orders_squash(v_vals->>'supplier_name') IS NOT NULL THEN
    SELECT supplier_id INTO v_sup FROM public.import_supplier_aliases WHERE alias_key = public.import_orders_alias_key(v_vals->>'supplier_name');
  END IF;
  IF v_sup IS NULL AND public.import_orders_squash(v_vals->>'supplier_name') IS NULL THEN
    v_err := v_err || jsonb_build_object('line', NULL, 'field', 'supplier', 'message', 'Supplier missing');
  END IF;
  IF NOT v_draft AND jsonb_array_length(v_lines) = 0 THEN
    v_err := v_err || jsonb_build_object('line', NULL, 'field', NULL, 'message', 'Add at least one product');
  END IF;

  -- Products
  DROP TABLE IF EXISTS _io_pl;
  CREATE TEMP TABLE _io_pl (pos int, line_id uuid, patch jsonb, sku text, descr text, item_key text, line_no int) ON COMMIT DROP;
  FOR it, i IN SELECT e, o::int - 1 FROM jsonb_array_elements(v_lines) WITH ORDINALITY x(e, o) LOOP
    v_lp := public.import_orders_patch('orders', 'line', it - 'legacy_data', true);
    FOR r IN SELECT x FROM jsonb_array_elements_text(v_lp->'errors') x LOOP
      v_err := v_err || jsonb_build_object('line', i, 'field', NULL, 'message', r.x);
    END LOOP;
    v_sku := CASE WHEN public.import_orders_sku_blank(it->>'sku') THEN NULL ELSE public.import_orders_sku(it->>'sku') END;
    v_desc := public.import_orders_squash(it->>'product_description');
    IF v_desc IS NULL AND v_sku IS NOT NULL THEN
      SELECT public.import_orders_squash(m.name) INTO v_desc FROM public.import_sku_master m WHERE m.k = upper(v_sku);
    END IF;
    v_key := public.import_orders_item_key(v_sku, v_desc);
    v_no := coalesce(nullif(it->>'line_no', '')::int, 1);
    IF v_key IS NULL THEN
      v_err := v_err || jsonb_build_object('line', i, 'field', 'sku', 'message', 'SKU or product name missing');
    ELSIF (v_key || '#' || v_no) = ANY (v_seen) THEN
      v_err := v_err || jsonb_build_object('line', i, 'field', 'sku', 'message', 'This product is in the list twice');
    END IF;
    v_seen := v_seen || (v_key || '#' || v_no);
    IF NOT v_draft AND coalesce((v_lp->'patch'->>'order_qty')::numeric, 0) <= 0 THEN
      v_err := v_err || jsonb_build_object('line', i, 'field', 'order_qty', 'message', 'Quantity must be above zero');
    END IF;
    IF nullif(it->>'id', '') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.import_order_lines WHERE id::text = it->>'id' AND import_order_id = v_id) THEN
      v_err := v_err || jsonb_build_object('line', i, 'field', NULL, 'message', 'This product is no longer on the PI (reload it)');
    END IF;
    INSERT INTO _io_pl VALUES (i, nullif(it->>'id', '')::uuid,
      (v_lp->'patch') || jsonb_build_object('sku', v_sku, 'product_description', v_desc, 'line_no', v_no, 'pos', i + 1), v_sku, v_desc, v_key, v_no);
  END LOOP;
  -- A product typed again without its id (copy, paste): the saved product with the same SKU / name
  IF v_exists THEN
    UPDATE _io_pl pl SET line_id = l.id FROM public.import_order_lines l
     WHERE pl.line_id IS NULL AND l.import_order_id = v_id AND l.item_key = pl.item_key AND l.line_no = pl.line_no
       AND NOT EXISTS (SELECT 1 FROM _io_pl x WHERE x.line_id = l.id);
    -- Quantity below what has shipped; removed products that have shipments
    FOR r IN SELECT pl.pos, (pl.patch->>'order_qty')::numeric q, t.shipped_qty FROM _io_pl pl JOIN public.import_order_line_totals t ON t.order_line_id = pl.line_id
              WHERE (pl.patch->>'order_qty')::numeric < t.shipped_qty LOOP
      v_err := v_err || jsonb_build_object('line', r.pos, 'field', 'order_qty',
        'message', format('Quantity cannot go below the %s already shipped', trim_scale(r.shipped_qty)));
    END LOOP;
    FOR r IN SELECT l.id, coalesce(l.sku, l.product_description) what FROM public.import_order_lines l
              WHERE l.import_order_id = v_id AND NOT EXISTS (SELECT 1 FROM _io_pl pl WHERE pl.line_id = l.id)
                AND EXISTS (SELECT 1 FROM public.import_shipment_lines sl WHERE sl.order_line_id = l.id) LOOP
      v_err := v_err || jsonb_build_object('line', NULL, 'field', NULL, 'message', format('%s has shipments and cannot be removed', r.what));
    END LOOP;
  END IF;
  IF v_err <> '[]' THEN RETURN jsonb_build_object('saved', false, 'errors', v_err); END IF;

  BEGIN
    v_save := public.import_orders_start_upload('pi', public.import_orders_squash(v_vals->>'pi_number'));
    IF v_sup IS NULL THEN
      PERFORM public.import_orders_resolve_suppliers(ARRAY[v_vals->>'supplier_name'], '{}'::jsonb);
      SELECT supplier_id INTO v_sup FROM _io_sup LIMIT 1;
    END IF;
    v_new := jsonb_populate_record(CASE WHEN v_exists THEN v_ord ELSE NULL::public.import_orders END, v_pt->'patch');
    v_new.pi_key := public.import_orders_pi_key(v_new.pi_number);
    v_new.supplier_id := v_sup;
    v_new.est_readiness_date := (v_d->>'v')::date;
    v_new.remarks := public.import_orders_squash(v_vals->>'remarks');
    v_new.state := CASE WHEN v_draft THEN 'Draft' WHEN NOT v_exists OR v_ord.state = 'Draft' THEN 'Open' ELSE v_ord.state END;
    IF v_new.state <> 'Draft' THEN v_new.draft_issues := NULL; END IF;
    IF NOT v_exists THEN
      v_new.id := gen_random_uuid();
      INSERT INTO public.import_orders SELECT (v_new).*;
    ELSE
      v_changes := public.import_orders_diff(to_jsonb(v_ord), to_jsonb(v_new),
        ARRAY['pi_number','supplier_id','supplier_order_no','order_date','po_number','inco_term','est_readiness_date','payment_status',
              'advance_amount_usd','advance_payment_date','balance_amount_usd','balance_payment_date','remarks','state']);
      IF v_changes <> '[]' OR v_new.draft_issues IS DISTINCT FROM v_ord.draft_issues THEN
        UPDATE public.import_orders SET pi_number = v_new.pi_number, pi_key = v_new.pi_key, supplier_id = v_new.supplier_id,
          supplier_order_no = v_new.supplier_order_no, order_date = v_new.order_date, po_number = v_new.po_number,
          inco_term = v_new.inco_term, est_readiness_date = v_new.est_readiness_date, payment_status = v_new.payment_status,
          advance_amount_usd = v_new.advance_amount_usd, advance_payment_date = v_new.advance_payment_date,
          balance_amount_usd = v_new.balance_amount_usd, balance_payment_date = v_new.balance_payment_date,
          remarks = v_new.remarks, state = v_new.state, draft_issues = v_new.draft_issues
         WHERE id = v_new.id;
      END IF;
    END IF;

    -- Products removed (none has shipments: checked above)
    FOR r IN SELECT l.* FROM public.import_order_lines l
              WHERE l.import_order_id = v_new.id AND NOT EXISTS (SELECT 1 FROM _io_pl pl WHERE pl.line_id = l.id) LOOP
      DELETE FROM public.import_order_lines WHERE id = r.id;
      v_changes := v_changes || jsonb_build_object('field', 'Removed ' || coalesce(r.sku, r.product_description), 'old', r.order_qty, 'new', NULL);
    END LOOP;
    -- Products kept / added; a ready-by date equal to the PI's is "same as PI"
    FOR r IN SELECT * FROM _io_pl ORDER BY pos LOOP
      v_lp := r.patch;
      IF jsonb_typeof(v_lp->'priority') = 'null' THEN v_lp := v_lp - 'priority'; END IF;
      IF (v_lp->>'est_readiness_date')::date IS NOT DISTINCT FROM v_new.est_readiness_date THEN
        v_lp := jsonb_set(v_lp, '{est_readiness_date}', 'null'::jsonb);
      END IF;
      IF r.line_id IS NULL THEN
        v_nl := jsonb_populate_record(NULL::public.import_order_lines,
          jsonb_build_object('id', gen_random_uuid(), 'import_order_id', v_new.id, 'priority', 'Normal', 'readiness_confirmed', false,
                             'line_state', 'Open', 'item_key', r.item_key) || v_lp);
        INSERT INTO public.import_order_lines SELECT (v_nl).*;
        IF v_exists THEN v_changes := v_changes || jsonb_build_object('field', 'Added ' || coalesce(r.sku, r.descr), 'old', NULL, 'new', v_nl.order_qty); END IF;
      ELSE
        SELECT * INTO v_line FROM public.import_order_lines WHERE id = r.line_id;
        v_nl := jsonb_populate_record(v_line, v_lp);
        v_nl.item_key := r.item_key;
        v_lch := public.import_orders_diff(to_jsonb(v_line), to_jsonb(v_nl),
          ARRAY['sku','product_description','line_no','order_qty','uom','rate_usd','est_readiness_date','priority','remarks']);
        IF v_lch <> '[]' THEN
          UPDATE public.import_order_lines SET sku = v_nl.sku, product_description = v_nl.product_description, item_key = v_nl.item_key,
            line_no = v_nl.line_no, order_qty = v_nl.order_qty, uom = v_nl.uom, rate_usd = v_nl.rate_usd,
            est_readiness_date = v_nl.est_readiness_date, priority = v_nl.priority, remarks = v_nl.remarks, pos = v_nl.pos
           WHERE id = v_line.id;
          v_changes := v_changes || (SELECT jsonb_agg(c || jsonb_build_object('field', coalesce(v_nl.sku, v_nl.product_description) || ' · ' || (c->>'field')))
                                       FROM jsonb_array_elements(v_lch) c);
        ELSIF v_line.pos IS DISTINCT FROM v_nl.pos THEN
          UPDATE public.import_order_lines SET pos = v_nl.pos WHERE id = v_line.id;
        END IF;
      END IF;
      IF v_nl.sku IS NOT NULL AND NOT public.import_orders_sku_known(v_nl.sku) THEN
        v_warn := v_warn || format('%s is not in the SKU master', v_nl.sku);
      ELSIF v_nl.sku IS NULL THEN
        v_warn := v_warn || format('SKU not assigned: %s', v_nl.product_description);
      END IF;
    END LOOP;
    v_save := public.import_orders_finish_upload(v_save, jsonb_build_object('pi_number', v_new.pi_number, 'changes', jsonb_array_length(v_changes)));
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('saved', false, 'errors', jsonb_build_array(jsonb_build_object('line', NULL, 'field', NULL,
      'message', 'Two products have the same SKU or name — combine them or remove one')));
  END;
  RETURN jsonb_build_object('saved', true, 'id', v_new.id, 'pi_number', v_new.pi_number, 'state', v_new.state, 'save_id', v_save,
                            'changes', v_changes, 'errors', '[]'::jsonb, 'warnings', to_jsonb(public.import_orders_uniq(v_warn)));
END $$;

-- Changes to a PI and its products after a time (someone else's save), newest first.
CREATE OR REPLACE FUNCTION public.import_orders_pi_changes(p_order_id uuid, p_since timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN coalesce((SELECT jsonb_agg(x ORDER BY x->>'changed_at' DESC) FROM (
    SELECT jsonb_build_object('changed_at', h.changed_at, 'by', public.import_orders_who(h.changed_by), 'source', h.source,
             'what', CASE WHEN h.table_name = 'import_orders' THEN 'PI' ELSE coalesce(coalesce(h.new_data, h.old_data)->>'sku', coalesce(h.new_data, h.old_data)->>'product_description') END,
             'action', CASE WHEN h.old_data IS NULL THEN 'added' WHEN h.new_data IS NULL THEN 'removed' ELSE 'changed' END,
             'changes', CASE WHEN h.old_data IS NOT NULL AND h.new_data IS NOT NULL THEN public.import_orders_diff(h.old_data, h.new_data,
                  ARRAY(SELECT jsonb_object_keys(h.new_data) EXCEPT SELECT unnest(ARRAY['updated_at','updated_by','created_at','item_key','legacy_data','pi_key','original_readiness_date']))) END) x
      FROM public.import_orders_history h
     WHERE h.changed_at > p_since
       AND ((h.table_name = 'import_orders' AND h.row_id = p_order_id)
         OR (h.table_name = 'import_order_lines' AND coalesce(h.new_data, h.old_data)->>'import_order_id' = p_order_id::text))) y), '[]'::jsonb);
END $$;

-- Who made a change: the user's email when the auth schema can be read (Supabase), else null.
CREATE OR REPLACE FUNCTION public.import_orders_who(p uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v text;
BEGIN
  IF p IS NULL OR to_regclass('auth.users') IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT email::text FROM auth.users WHERE id = $1' INTO v USING p;
  RETURN v;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

-- One PI for New / Edit PI: details, products with Shipped / Pending and the SKU check.
CREATE OR REPLACE FUNCTION public.import_orders_pi_detail(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  SELECT jsonb_build_object(
    'pi', to_jsonb(o) - 'pi_key' || jsonb_build_object('supplier_name', s.name,
            'last_updated_at', public.import_orders_ts(greatest(o.updated_at,
               (SELECT max(updated_at) FROM public.import_order_lines WHERE import_order_id = o.id),
               (SELECT max(changed_at) FROM public.import_orders_history WHERE table_name = 'import_order_lines' AND new_data IS NULL
                   AND old_data->>'import_order_id' = o.id::text)))),
    'sku_check', public.import_orders_sku_check_ok(),
    'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'line_no', l.line_no, 'sku', l.sku, 'product_description', l.product_description,
        'order_qty', l.order_qty, 'uom', l.uom, 'rate_usd', l.rate_usd, 'est_readiness_date', l.est_readiness_date, 'priority', l.priority,
        'remarks', l.remarks, 'shipped_qty', t.shipped_qty, 'pending_qty', t.pending_qty, 'closed_short_qty', t.closed_short_qty,
        'shipment_count', t.shipment_count,
        'has_shipments', EXISTS (SELECT 1 FROM public.import_shipment_lines sl WHERE sl.order_line_id = l.id),
        'sku_status', CASE WHEN l.sku IS NULL THEN 'blank' WHEN m.k IS NOT NULL THEN 'found' ELSE 'missing' END)
        ORDER BY l.pos NULLS LAST, l.created_at, l.line_no, l.item_key)
      FROM public.import_order_lines l
      JOIN public.import_order_line_totals t ON t.order_line_id = l.id
      LEFT JOIN public.import_sku_master m ON m.k = upper(public.import_orders_squash(l.sku))
     WHERE l.import_order_id = o.id), '[]'::jsonb))
    INTO v_out
    FROM public.import_orders o JOIN public.import_suppliers s ON s.id = o.supplier_id
   WHERE o.id = p_id;
  IF v_out IS NULL THEN RAISE EXCEPTION 'This PI is no longer in the dashboard'; END IF;
  RETURN v_out;
END $$;

-- View history of a PI: every save (with Undo this save) and every change, newest first.
CREATE OR REPLACE FUNCTION public.import_orders_pi_history(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  RETURN jsonb_build_object(
    'changes', public.import_orders_pi_changes(p_id, '-infinity'::timestamptz),
    'saves', coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'file_name', u.file_name, 'created_at', u.created_at,
                          'by', public.import_orders_who(u.created_by), 'undone_at', u.undone_at) ORDER BY u.created_at DESC)
                        FROM public.import_uploads u
                       WHERE EXISTS (SELECT 1 FROM public.import_orders_history h WHERE h.upload_id = u.id
                                      AND ((h.table_name = 'import_orders' AND h.row_id = p_id)
                                        OR (h.table_name = 'import_order_lines' AND coalesce(h.new_data, h.old_data)->>'import_order_id' = p_id::text)))), '[]'::jsonb));
END $$;

-- Can the SKU master be read? If not, screens say "SKU check not available" instead of marking
-- every SKU as missing.
CREATE OR REPLACE FUNCTION public.import_orders_sku_check_ok()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.import_sku_master);
EXCEPTION WHEN others THEN RETURN false;
END $$;

-- The SKU master for the screens' live check (one call per screen; matched in the browser).
CREATE OR REPLACE FUNCTION public.import_orders_sku_master()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  RETURN jsonb_build_object('available', true,
    'skus', coalesce((SELECT jsonb_agg(jsonb_build_array(m.sku, m.name) ORDER BY m.k) FROM public.import_sku_master m), '[]'::jsonb));
EXCEPTION WHEN raise_exception THEN RAISE;
  WHEN others THEN RETURN jsonb_build_object('available', false, 'skus', '[]'::jsonb);
END $$;

-- ── 9. Whole-PI actions (state is one value per PI now) ──────────────────────
-- payment (values: payment fields) · readiness (values: est_readiness_date) · hold (Open) ·
-- close (Open / Hold) · reopen (Hold / Closed) · cancel (any) · restore (Cancelled → Open)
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
    v_p := public.import_orders_patch('orders', 'order', p_values - 'pi_number' - 'supplier_order_no' - 'order_date' - 'po_number' - 'inco_term' - 'state', true);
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
    IF v_d ? 'e' THEN RAISE EXCEPTION 'Ready-by date %', v_d->>'e'; END IF;
    UPDATE public.import_orders SET est_readiness_date = (v_d->>'v')::date
     WHERE id = ANY (v_ids) AND state IN ('Draft', 'Open', 'Hold') AND est_readiness_date IS DISTINCT FROM (v_d->>'v')::date;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSIF p_action IN ('hold', 'close', 'reopen', 'cancel', 'restore') THEN
    UPDATE public.import_orders SET state = CASE p_action WHEN 'hold' THEN 'Hold' WHEN 'close' THEN 'Closed' WHEN 'cancel' THEN 'Cancelled' ELSE 'Open' END
     WHERE id = ANY (v_ids)
       AND CASE p_action WHEN 'hold' THEN state = 'Open' WHEN 'close' THEN state IN ('Open', 'Hold')
                         WHEN 'reopen' THEN state IN ('Hold', 'Closed') WHEN 'cancel' THEN state <> 'Cancelled'
                         ELSE state = 'Cancelled' END;
    GET DIAGNOSTICS v_n = ROW_COUNT;
  ELSE
    RAISE EXCEPTION 'Unknown action %', p_action;
  END IF;
  RETURN jsonb_build_object('pis', array_length(v_ids, 1), 'changed', v_n);
END $$;

-- ── 10. Create / Edit shipment ───────────────────────────────────────────────
-- As in 002, plus: draft = true saves a new shipment (or one still a draft) as a Draft, which
-- counts for nothing; saving a draft without it makes it Saved. Each save is one record (Undo).
CREATE OR REPLACE FUNCTION public.import_orders_save_shipment(p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sid text := upper(public.import_orders_squash(p->>'shipment_id'));
  v_new boolean := coalesce((p->>'is_new')::boolean, false);
  v_draft boolean := coalesce((p->>'draft')::boolean, false);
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
  v_save uuid;
BEGIN
  PERFORM public.import_orders_begin('grid', NULL);
  IF v_sid IS NULL THEN RAISE EXCEPTION 'Shipment Id missing'; END IF;
  SELECT * INTO v_sh FROM public.import_shipments WHERE shipment_id = v_sid;
  IF FOUND AND v_new THEN RETURN jsonb_build_object('saved', false, 'errors', jsonb_build_array(format('Shipment %s already exists', v_sid))); END IF;
  IF NOT FOUND AND NOT v_new THEN RAISE EXCEPTION 'Shipment % not found', v_sid; END IF;
  IF v_draft AND NOT v_new AND v_sh.state <> 'Draft' THEN
    RETURN jsonb_build_object('saved', false, 'errors', jsonb_build_array('Save as draft is only for new shipments and drafts'));
  END IF;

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
    v_save := public.import_orders_start_upload('shipment', v_sid);
    IF v_new THEN
      v_nsh := jsonb_populate_record(NULL::public.import_shipments,
                 jsonb_build_object('id', gen_random_uuid(), 'shipment_id', v_sid, 'is_legacy', false, 'is_cancelled', false) || (v_pt->'patch'));
      v_nsh.state := CASE WHEN v_draft THEN 'Draft' ELSE 'Saved' END;
      INSERT INTO public.import_shipments SELECT (v_nsh).*;
      v_sh := v_nsh;
    ELSE
      v_nsh := jsonb_populate_record(v_sh, v_pt->'patch');
      IF v_sh.state = 'Draft' AND NOT v_draft THEN v_nsh.state := 'Saved'; END IF;
      v_changes := public.import_orders_diff(to_jsonb(v_sh), to_jsonb(v_nsh), ARRAY(SELECT jsonb_object_keys(v_pt->'patch')) || ARRAY['state']);
      IF v_changes <> '[]' THEN
        UPDATE public.import_shipments SET mode = v_nsh.mode, load_type = v_nsh.load_type,
          port_of_loading = v_nsh.port_of_loading, port_of_discharge = v_nsh.port_of_discharge, inco_term = v_nsh.inco_term,
          est_departure_date = v_nsh.est_departure_date, actual_departure_date = v_nsh.actual_departure_date,
          est_arrival_date = v_nsh.est_arrival_date, actual_arrival_date = v_nsh.actual_arrival_date,
          mbl_no = v_nsh.mbl_no, hbl_no = v_nsh.hbl_no, inward_date = v_nsh.inward_date,
          forwarder = v_nsh.forwarder, cha = v_nsh.cha, warehouse = v_nsh.warehouse, state = v_nsh.state
         WHERE id = v_sh.id;
      END IF;
    END IF;

    FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p->'lines', '[]')) LOOP
      IF coalesce((it->>'remove')::boolean, false) AND nullif(it->>'row_id', '') IS NOT NULL THEN
        DELETE FROM public.import_shipment_lines WHERE id::text = it->>'row_id' AND import_shipment_id = v_sh.id;
        GET DIAGNOSTICS v_n = ROW_COUNT; v_removed := v_removed + v_n;
      END IF;
    END LOOP;

    SELECT coalesce(jsonb_agg(e || jsonb_build_object('shipment_id', v_sid, 'line', o) ORDER BY o), '[]') INTO v_rows
      FROM jsonb_array_elements(coalesce(p->'lines', '[]')) WITH ORDINALITY x(e, o)
     WHERE NOT coalesce((e->>'remove')::boolean, false);
    IF jsonb_array_length(v_rows) > 0 THEN
      v_res := public.import_orders_save_shipments(v_rows, jsonb_build_object('source', 'grid', 'dry_run', false, 'confirm_stale', true));
      IF NOT (v_res->>'saved')::boolean THEN RAISE EXCEPTION 'import_orders_rollback'; END IF;
    END IF;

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
    v_save := public.import_orders_finish_upload(v_save, jsonb_build_object('shipment_id', v_sid));
    v_out := jsonb_build_object('saved', true, 'shipment_id', v_sid, 'state', (SELECT state FROM public.import_shipments WHERE id = v_sh.id),
                                'save_id', v_save, 'changes', v_changes, 'removed', v_removed,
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
  UPDATE public.import_shipments SET state = CASE WHEN p_action = 'cancel' THEN 'Cancelled' ELSE 'Saved' END
   WHERE shipment_id = upper(public.import_orders_squash(p_shipment_id))
     AND CASE WHEN p_action = 'cancel' THEN state <> 'Cancelled' ELSE state = 'Cancelled' END;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 AND NOT EXISTS (SELECT 1 FROM public.import_shipments WHERE shipment_id = upper(public.import_orders_squash(p_shipment_id))) THEN
    RAISE EXCEPTION 'Shipment % not found', p_shipment_id;
  END IF;
  RETURN jsonb_build_object('changed', v_n);
END $$;

-- ── 11. Undo an upload or a single save ──────────────────────────────────────
-- As in 002, and rows the save removed are put back.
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
  IF u.undone_at IS NOT NULL THEN RAISE EXCEPTION 'This was already undone'; END IF;
  SELECT max(id) INTO v_last FROM public.import_orders_history WHERE upload_id = u.id;

  SELECT coalesce(jsonb_agg(jsonb_build_object('table', z.table_name, 'row_id', z.row_id, 'what', z.what, 'changed_at', z.changed_at, 'source', z.source)
                            ORDER BY z.changed_at), '[]')
    INTO v_conf
    FROM (SELECT DISTINCT ON (x.table_name, x.row_id) x.table_name, x.row_id, x.changed_at, x.source,
                 concat_ws(' · ', coalesce(x.new_data, x.old_data)->>'shipment_id', coalesce(x.new_data, x.old_data)->>'pi_number',
                           coalesce(x.new_data, x.old_data)->>'boe_no', coalesce(x.new_data, x.old_data)->>'name',
                           coalesce(coalesce(x.new_data, x.old_data)->>'sku', coalesce(x.new_data, x.old_data)->>'product_description')) AS what
            FROM (SELECT DISTINCT table_name, row_id FROM public.import_orders_history WHERE upload_id = u.id AND row_id IS NOT NULL
                     AND table_name <> 'import_shipment_orders') t
            JOIN public.import_orders_history x ON x.table_name = t.table_name AND x.row_id = t.row_id
                 AND x.id > v_last AND x.upload_id IS DISTINCT FROM u.id AND x.source NOT IN ('undo', 'migration')
                 AND NOT EXISTS (SELECT 1 FROM public.import_uploads lu WHERE lu.id = x.upload_id AND lu.undone_at IS NOT NULL)
           ORDER BY x.table_name, x.row_id, x.id DESC) z;
  IF v_conf <> '[]' AND NOT p_confirm THEN
    RETURN jsonb_build_object('done', false, 'needs_confirm', true, 'conflicts', v_conf);
  END IF;

  PERFORM set_config('import_orders.file_name', coalesce(u.file_name, ''), true);
  FOR h IN SELECT * FROM public.import_orders_history WHERE upload_id = u.id ORDER BY id DESC LOOP
    IF h.old_data IS NULL THEN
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
    ELSIF h.new_data IS NULL THEN
      -- removed by the save: put back (children come after their parents: the history runs newest first)
      BEGIN
        IF h.table_name = 'import_supplier_aliases' THEN
          INSERT INTO public.import_supplier_aliases SELECT * FROM jsonb_populate_record(NULL::public.import_supplier_aliases, h.old_data) ON CONFLICT DO NOTHING;
        ELSE
          EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I, $1) ON CONFLICT DO NOTHING', h.table_name, h.table_name)
            USING h.old_data;
        END IF;
        GET DIAGNOSTICS v_n = ROW_COUNT;
        v_restored := v_restored + v_n;
      EXCEPTION WHEN foreign_key_violation OR unique_violation THEN
        v_kept := v_kept + 1;
      END;
    ELSE
      IF public.import_orders_restore_row(h.table_name, h.old_data) THEN v_restored := v_restored + 1; END IF;
    END IF;
  END LOOP;
  v_res := jsonb_build_object('restored', v_restored, 'removed', v_removed, 'kept', v_kept, 'conflicts', jsonb_array_length(v_conf));
  UPDATE public.import_uploads SET undone_at = now(), undone_by = auth.uid(), undo_result = v_res WHERE id = u.id;
  RETURN jsonb_build_object('done', true) || v_res;
END $$;

-- ── 12. Reads ────────────────────────────────────────────────────────────────

-- Calculated fields per order line (the PI's state and ready-by date now apply to its products).
CREATE OR REPLACE FUNCTION public.import_orders_line_calc(p_today date)
RETURNS TABLE (order_line_id uuid, shipped_qty numeric, in_transit_qty numeric, inwarded_qty numeric, pending_qty numeric,
               closed_short_qty numeric, shipment_count bigint, readiness_date date, readiness_calculated boolean,
               supplier_delay_days int, pending_status text, order_value numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.id, t.shipped_qty, t.in_transit_qty, t.inwarded_qty, t.pending_qty, t.closed_short_qty, t.shipment_count,
         coalesce(l.est_readiness_date, o.est_readiness_date),
         l.est_readiness_date IS NULL AND o.est_readiness_date IS NOT NULL,
         (coalesce(l.est_readiness_date, o.est_readiness_date) - l.original_readiness_date),
         CASE WHEN o.state IN ('Closed', 'Cancelled', 'Hold', 'Draft') THEN o.state
              WHEN coalesce(l.est_readiness_date, o.est_readiness_date) < p_today THEN 'Readiness Overdue'
              ELSE 'Under Production' END,
         l.order_qty * l.rate_usd
    FROM public.import_order_lines l
    JOIN public.import_orders o ON o.id = l.import_order_id
    JOIN public.import_order_line_totals t ON t.order_line_id = l.id
$$;

-- Orders (PI) tab: one row per PI with its products.
-- list: PI Numbers, SKUs or Shipment Ids (exact, any case) → every match + not_found.
-- filter: 'sku_alerts' (a product not in the SKU master or with no SKU) · 'draft' · 'open' (Open / Hold)
-- limit: PIs (null = all, for export).
CREATE OR REPLACE FUNCTION public.import_orders_pis(p_query text DEFAULT NULL, p_list text[] DEFAULT NULL, p_filter text DEFAULT NULL, p_limit int DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tokens text[] := public.import_orders_tokens(p_list);
  v_q text := '%' || replace(replace(coalesce(public.import_orders_squash(p_query), ''), '%', '\%'), '_', '\_') || '%';
  v_check boolean := public.import_orders_sku_check_ok();
  v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  WITH ln AS (
    SELECT l.*, t.shipped_qty, t.pending_qty, t.closed_short_qty, t.shipment_count,
           CASE WHEN l.sku IS NULL THEN 'blank' WHEN NOT v_check THEN 'unknown' WHEN m.k IS NOT NULL THEN 'found' ELSE 'missing' END AS sku_status,
           ARRAY(SELECT DISTINCT sh.shipment_id FROM public.import_shipment_lines sl JOIN public.import_shipments sh ON sh.id = sl.import_shipment_id
                  WHERE sl.order_line_id = l.id AND sh.state <> 'Cancelled' ORDER BY 1) AS shipment_ids
      FROM public.import_order_lines l
      JOIN public.import_order_line_totals t ON t.order_line_id = l.id
      LEFT JOIN public.import_sku_master m ON m.k = upper(public.import_orders_squash(l.sku))
  ), pi AS (
    SELECT o.*, s.name AS supplier_name,
           (SELECT count(*) FROM ln WHERE ln.import_order_id = o.id) AS products,
           (SELECT sum(order_qty) FROM ln WHERE ln.import_order_id = o.id) AS ordered,
           (SELECT sum(shipped_qty) FROM ln WHERE ln.import_order_id = o.id) AS shipped,
           (SELECT sum(pending_qty) FROM ln WHERE ln.import_order_id = o.id) AS pending,
           (SELECT sum(closed_short_qty) FROM ln WHERE ln.import_order_id = o.id) AS closed_short,
           (SELECT sum(order_qty * rate_usd) FROM ln WHERE ln.import_order_id = o.id) AS value,
           (SELECT count(*) FROM ln WHERE ln.import_order_id = o.id AND sku_status IN ('missing', 'blank')) AS sku_alerts,
           coalesce(o.est_readiness_date, (SELECT min(est_readiness_date) FROM ln WHERE ln.import_order_id = o.id)) AS ready_by,
           ARRAY(SELECT DISTINCT x FROM ln, unnest(ln.shipment_ids) x WHERE ln.import_order_id = o.id ORDER BY 1) AS shipment_ids,
           ARRAY(SELECT upper(sku) FROM ln WHERE ln.import_order_id = o.id AND sku IS NOT NULL) AS skus
      FROM public.import_orders o JOIN public.import_suppliers s ON s.id = o.supplier_id
  ), hit AS (
    SELECT * FROM pi
     WHERE CASE WHEN v_tokens <> '{}' THEN pi_key = ANY (v_tokens) OR skus && v_tokens OR shipment_ids && v_tokens
                WHEN public.import_orders_squash(p_query) IS NULL THEN true
                ELSE pi_number ILIKE v_q OR supplier_name ILIKE v_q OR po_number ILIKE v_q OR array_to_string(shipment_ids, ' ') ILIKE v_q
                  OR EXISTS (SELECT 1 FROM ln WHERE ln.import_order_id = pi.id AND (ln.sku ILIKE v_q OR ln.product_description ILIKE v_q)) END
       AND CASE p_filter WHEN 'sku_alerts' THEN sku_alerts > 0 WHEN 'draft' THEN state = 'Draft' WHEN 'open' THEN state IN ('Open', 'Hold')
                         ELSE true END
  ), page AS (
    SELECT * FROM hit ORDER BY order_date DESC NULLS LAST, created_at DESC, pi_key LIMIT p_limit
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM hit),
    'sku_check', v_check,
    'sku_alert_pis', (SELECT count(*) FROM hit WHERE sku_alerts > 0),
    'not_found', to_jsonb(ARRAY(SELECT t FROM unnest(v_tokens) t WHERE NOT EXISTS (
                   SELECT 1 FROM hit h WHERE h.pi_key = t OR t = ANY (h.skus) OR t = ANY (h.shipment_ids)))),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'pi_number', p.pi_number, 'supplier_id', p.supplier_id, 'supplier_name', p.supplier_name, 'supplier_order_no', p.supplier_order_no,
      'order_date', p.order_date, 'po_number', p.po_number, 'inco_term', p.inco_term, 'state', p.state, 'draft_issues', p.draft_issues,
      'payment_status', p.payment_status, 'products', p.products, 'ordered', p.ordered, 'shipped', p.shipped, 'pending', p.pending,
      'closed_short', p.closed_short, 'value', p.value, 'ready_by', p.ready_by, 'sku_alerts', p.sku_alerts, 'remarks', p.remarks,
      'shipment_ids', to_jsonb(p.shipment_ids),
      'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'line_no', l.line_no, 'sku', l.sku, 'product_description', l.product_description,
          'order_qty', l.order_qty, 'uom', l.uom, 'rate_usd', l.rate_usd, 'ready_by', coalesce(l.est_readiness_date, p.est_readiness_date),
          'priority', l.priority, 'remarks', l.remarks, 'shipped_qty', l.shipped_qty, 'pending_qty', l.pending_qty,
          'closed_short_qty', l.closed_short_qty, 'sku_status', l.sku_status, 'shipment_ids', to_jsonb(l.shipment_ids))
          ORDER BY l.pos NULLS LAST, l.created_at, l.line_no, l.item_key) FROM ln l WHERE l.import_order_id = p.id), '[]'::jsonb)
      ) ORDER BY p.order_date DESC NULLS LAST, p.created_at DESC, p.pi_key) FROM page p), '[]'::jsonb))
  INTO v_out;
  RETURN v_out;
END $$;

-- Shipments tab: one row per shipment with its PIs / batches and products.
CREATE OR REPLACE FUNCTION public.import_orders_shipments(p_query text DEFAULT NULL, p_list text[] DEFAULT NULL, p_limit int DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tokens text[] := public.import_orders_tokens(p_list);
  v_q text := '%' || replace(replace(coalesce(public.import_orders_squash(p_query), ''), '%', '\%'), '_', '\_') || '%';
  v_check boolean := public.import_orders_sku_check_ok();
  -- SKU master keys read once (a lookup per shipped line through the view took seconds)
  v_keys jsonb := coalesce((SELECT jsonb_object_agg(k, true) FROM public.import_sku_master), '{}'::jsonb);
  v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  WITH so AS (
    SELECT p.*, coalesce(o.pi_number, CASE WHEN p.order_ref LIKE 'SUP:%' THEN NULL ELSE nullif(p.order_ref, '') END) AS pi_label, sp.name AS supplier_name
      FROM public.import_shipment_orders p
      LEFT JOIN public.import_orders o ON o.id = p.import_order_id
      LEFT JOIN public.import_suppliers sp ON sp.id = p.supplier_id
  ), sh AS (
    SELECT s.*, st.status, st.expected_arrival,
           ARRAY(SELECT DISTINCT pi_label FROM so WHERE so.import_shipment_id = s.id AND pi_label IS NOT NULL ORDER BY 1) AS pis,
           ARRAY(SELECT DISTINCT upper(b.boe_no) FROM public.import_shipment_boes b WHERE b.import_shipment_id = s.id ORDER BY 1) AS boe_nos,
           ARRAY(SELECT DISTINCT upper(sl.sku) FROM public.import_shipment_lines sl WHERE sl.import_shipment_id = s.id AND sl.sku IS NOT NULL) AS skus,
           ARRAY(SELECT DISTINCT supplier_name FROM so WHERE so.import_shipment_id = s.id AND supplier_name IS NOT NULL ORDER BY 1) AS suppliers
      FROM public.import_shipments s JOIN public.import_shipment_status st ON st.import_shipment_id = s.id
  ), hit AS (
    SELECT * FROM sh
     WHERE CASE WHEN v_tokens <> '{}' THEN shipment_id = ANY (v_tokens) OR skus && v_tokens OR boe_nos && v_tokens
                     OR ARRAY(SELECT public.import_orders_pi_key(x) FROM unnest(pis) x) && v_tokens
                WHEN public.import_orders_squash(p_query) IS NULL THEN true
                ELSE shipment_id ILIKE v_q OR array_to_string(pis, ' ') ILIKE v_q OR array_to_string(boe_nos, ' ') ILIKE v_q
                  OR array_to_string(suppliers, ' ') ILIKE v_q OR mbl_no ILIKE v_q OR hbl_no ILIKE v_q OR array_to_string(skus, ' ') ILIKE v_q END
  ), page AS (
    SELECT * FROM hit ORDER BY coalesce(actual_departure_date, est_departure_date, inward_date) DESC NULLS LAST, shipment_id DESC LIMIT p_limit
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM hit),
    'sku_check', v_check,
    'needs_linking', (SELECT count(*) FROM public.import_shipment_lines sl JOIN public.import_shipments s ON s.id = sl.import_shipment_id
                       WHERE sl.link_status = 'Needs linking' AND s.state <> 'Cancelled'),
    'not_found', to_jsonb(ARRAY(SELECT t FROM unnest(v_tokens) t WHERE NOT EXISTS (
                   SELECT 1 FROM hit h WHERE h.shipment_id = t OR t = ANY (h.skus) OR t = ANY (h.boe_nos)
                      OR t = ANY (ARRAY(SELECT public.import_orders_pi_key(x) FROM unnest(h.pis) x))))),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'shipment_id', p.shipment_id, 'state', p.state, 'status', p.status, 'mode', p.mode,
      'est_departure_date', p.est_departure_date, 'actual_departure_date', p.actual_departure_date,
      'est_arrival_date', p.est_arrival_date, 'actual_arrival_date', p.actual_arrival_date, 'expected_arrival', p.expected_arrival,
      'inward_date', p.inward_date, 'mbl_no', p.mbl_no, 'hbl_no', p.hbl_no, 'forwarder', p.forwarder, 'cha', p.cha, 'warehouse', p.warehouse,
      'is_legacy', p.is_legacy, 'legacy_status', p.legacy_status, 'pis', to_jsonb(p.pis), 'suppliers', to_jsonb(p.suppliers),
      'last_updated_at', public.import_orders_ts(p.updated_at),
      'boes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'boe_no', b.boe_no, 'boe_date', b.boe_date, 'supplier_name', bs.name) ORDER BY b.created_at)
                         FROM public.import_shipment_boes b LEFT JOIN public.import_suppliers bs ON bs.id = b.supplier_id
                        WHERE b.import_shipment_id = p.id), '[]'::jsonb),
      'qty', (SELECT sum(dispatched_qty) FROM public.import_shipment_lines WHERE import_shipment_id = p.id),
      'value', (SELECT sum(dispatched_qty * rate_usd) FROM public.import_shipment_lines WHERE import_shipment_id = p.id),
      'needs_linking', (SELECT count(*) FROM public.import_shipment_lines WHERE import_shipment_id = p.id AND link_status = 'Needs linking'),
      'orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', so.id, 'pi_number', so.pi_label, 'supplier_name', so.supplier_name,
          'batch', nullif(so.batch, ''), 'supplier_invoice_no', so.supplier_invoice_no, 'supplier_invoice_date', so.supplier_invoice_date,
          'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('id', sl.id, 'sku', sl.sku, 'product_description', coalesce(sl.product_description, (SELECT d.product_description FROM public.import_order_lines d WHERE d.id = sl.order_line_id)),
              'dispatched_qty', sl.dispatched_qty, 'inward_qty', sl.inward_qty, 'uom', sl.uom, 'rate_usd', sl.rate_usd, 'category', sl.category,
              'link_status', sl.link_status,
              'sku_status', CASE WHEN sl.sku IS NULL THEN 'blank' WHEN NOT v_check THEN 'unknown'
                                 WHEN v_keys ? upper(public.import_orders_squash(sl.sku)) THEN 'found' ELSE 'missing' END)
              ORDER BY sl.line_no, sl.item_key) FROM public.import_shipment_lines sl WHERE sl.import_shipment_order_id = so.id), '[]'::jsonb))
          ORDER BY so.pi_label NULLS LAST, so.batch) FROM so WHERE so.import_shipment_id = p.id), '[]'::jsonb)
      ) ORDER BY coalesce(p.actual_departure_date, p.est_departure_date, p.inward_date) DESC NULLS LAST, p.shipment_id DESC) FROM page p), '[]'::jsonb))
  INTO v_out;
  RETURN v_out;
END $$;

-- One shipment for Edit shipment (Already Shipped = other Saved shipments only).
CREATE OR REPLACE FUNCTION public.import_orders_shipment_detail(p_shipment_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_sh public.import_shipments%ROWTYPE;
  v_out jsonb;
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  SELECT * INTO v_sh FROM public.import_shipments WHERE shipment_id = upper(public.import_orders_squash(p_shipment_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'Shipment % not found', p_shipment_id; END IF;
  SELECT jsonb_build_object(
    'shipment', to_jsonb(v_sh) - 'legacy_data' || jsonb_build_object('status', st.status, 'expected_arrival', st.expected_arrival,
                  'last_updated_at', public.import_orders_ts(greatest(v_sh.updated_at,
                      (SELECT max(updated_at) FROM public.import_shipment_lines WHERE import_shipment_id = v_sh.id),
                      (SELECT max(updated_at) FROM public.import_shipment_boes WHERE import_shipment_id = v_sh.id)))),
    'boes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'boe_no', b.boe_no, 'boe_date', b.boe_date, 'supplier_id', b.supplier_id,
                        'supplier_name', sp.name) ORDER BY b.created_at, b.boe_no)
                      FROM public.import_shipment_boes b LEFT JOIN public.import_suppliers sp ON sp.id = b.supplier_id
                     WHERE b.import_shipment_id = v_sh.id), '[]'::jsonb),
    'lines', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'row_id', sl.id, 'order_line_id', sl.order_line_id, 'link_status', sl.link_status, 'shipment_order_id', sl.import_shipment_order_id,
        'pi_number', coalesce(o.pi_number, sl.link_pi_number), 'link_order_no', sl.link_order_no,
        'supplier_id', sl.supplier_id, 'supplier_name', sp.name, 'batch', nullif(sl.batch, ''), 'sku', sl.sku,
        'product_description', coalesce(sl.product_description, (SELECT d.product_description FROM public.import_order_lines d WHERE d.id = sl.order_line_id)), 'category', sl.category, 'line_no', sl.line_no, 'uom', sl.uom,
        'rate_usd', sl.rate_usd, 'dispatched_qty', sl.dispatched_qty, 'inward_qty', sl.inward_qty,
        'supplier_invoice_no', sl.supplier_invoice_no, 'supplier_invoice_date', sl.supplier_invoice_date,
        'order_qty', ol.order_qty, 'pi_state', o.state,
        'already_shipped', CASE WHEN sl.order_line_id IS NOT NULL THEN coalesce((SELECT sum(x.dispatched_qty)
            FROM public.import_shipment_lines x JOIN public.import_shipments xs ON xs.id = x.import_shipment_id
           WHERE x.order_line_id = sl.order_line_id AND x.import_shipment_id <> v_sh.id AND xs.state = 'Saved'), 0) END)
        ORDER BY o.pi_key NULLS LAST, sl.batch, sl.line_no, sl.item_key)
      FROM public.import_shipment_lines sl
      LEFT JOIN public.import_suppliers sp ON sp.id = sl.supplier_id
      LEFT JOIN public.import_order_lines ol ON ol.id = sl.order_line_id
      LEFT JOIN public.import_orders o ON o.id = ol.import_order_id
     WHERE sl.import_shipment_id = v_sh.id), '[]'::jsonb))
    INTO v_out
    FROM public.import_shipment_status st WHERE st.import_shipment_id = v_sh.id;
  RETURN v_out;
END $$;

-- The products of PIs for Create shipment: Ordered, Already Shipped (Saved shipments), Pending,
-- and each PI's next batch number.
CREATE OR REPLACE FUNCTION public.import_orders_pi_lines(p_pi_keys text[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  RETURN jsonb_build_object(
    'next_batch', public.import_orders_next_batches(p_pi_keys),
    'not_found', to_jsonb(ARRAY(SELECT x FROM unnest(p_pi_keys) x WHERE NOT EXISTS (SELECT 1 FROM public.import_orders o WHERE o.pi_key = public.import_orders_pi_key(x)))),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('order_line_id', l.id, 'pi_number', o.pi_number, 'pi_state', o.state,
        'supplier_name', s.name, 'sku', l.sku, 'product_description', l.product_description, 'line_no', l.line_no, 'uom', l.uom,
        'rate_usd', l.rate_usd, 'order_qty', l.order_qty, 'shipped_qty', t.shipped_qty, 'pending_qty', t.pending_qty)
        ORDER BY o.pi_key, l.pos NULLS LAST, l.created_at, l.line_no)
      FROM public.import_orders o JOIN public.import_suppliers s ON s.id = o.supplier_id
      JOIN public.import_order_lines l ON l.import_order_id = o.id
      JOIN public.import_order_line_totals t ON t.order_line_id = l.id
     WHERE o.pi_key = ANY (ARRAY(SELECT public.import_orders_pi_key(x) FROM unnest(p_pi_keys) x))), '[]'::jsonb));
END $$;

-- Tracker: one row per product of every PI that is not a draft. View only.
-- status: Cancelled · Closed · On hold · Fully shipped · Part shipped · Not shipped
CREATE OR REPLACE FUNCTION public.import_orders_pi_tracker()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  RETURN jsonb_build_object('rows', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'order_line_id', l.id, 'pi_number', o.pi_number, 'supplier_name', s.name, 'sku', l.sku, 'product_description', l.product_description,
      'ordered', l.order_qty, 'shipped', t.shipped_qty, 'pending', t.pending_qty, 'closed_short', t.closed_short_qty,
      'shipments', (SELECT string_agg(DISTINCT sh.shipment_id, ', ') FROM public.import_shipment_lines sl
                      JOIN public.import_shipments sh ON sh.id = sl.import_shipment_id AND sh.state = 'Saved' WHERE sl.order_line_id = l.id),
      'status', CASE WHEN o.state = 'Cancelled' THEN 'Cancelled' WHEN o.state = 'Closed' THEN 'Closed' WHEN o.state = 'Hold' THEN 'On hold'
                     WHEN l.order_qty > 0 AND t.shipped_qty >= l.order_qty THEN 'Fully shipped'
                     WHEN t.shipped_qty > 0 THEN 'Part shipped' ELSE 'Not shipped' END)
      ORDER BY s.name, o.pi_key, l.pos NULLS LAST, l.created_at, l.line_no)
    FROM public.import_order_lines l
    JOIN public.import_orders o ON o.id = l.import_order_id AND o.state <> 'Draft'
    JOIN public.import_suppliers s ON s.id = o.supplier_id
    JOIN public.import_order_line_totals t ON t.order_line_id = l.id), '[]'::jsonb));
END $$;

-- Bulk edit export: one row per product with row_id and last_updated_at (upload it back to update).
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
    SELECT l.*, o.pi_number, o.pi_key, o.supplier_order_no, o.order_date, o.po_number, o.inco_term, o.payment_status, o.state AS pi_state,
           o.advance_amount_usd, o.advance_payment_date, o.balance_amount_usd, o.balance_payment_date, o.updated_at AS o_updated,
           s.name AS supplier_name, c.*,
           ARRAY(SELECT DISTINCT sh.shipment_id FROM public.import_shipment_lines sl JOIN public.import_shipments sh ON sh.id = sl.import_shipment_id
                  WHERE sl.order_line_id = l.id ORDER BY 1) AS shipment_ids
      FROM public.import_order_lines l
      JOIN public.import_orders o ON o.id = l.import_order_id
      JOIN public.import_suppliers s ON s.id = o.supplier_id
      JOIN public.import_orders_line_calc(v_today) c ON c.order_line_id = l.id
  ), hit AS (
    SELECT b.* FROM base b
     WHERE CASE WHEN v_tokens <> '{}' THEN b.pi_key = ANY (v_tokens) OR upper(b.sku) = ANY (v_tokens) OR b.shipment_ids && v_tokens
                WHEN public.import_orders_squash(p_query) IS NULL THEN true
                ELSE b.pi_number ILIKE v_q OR b.sku ILIKE v_q OR b.product_description ILIKE v_q OR b.supplier_name ILIKE v_q
                  OR b.po_number ILIKE v_q OR array_to_string(b.shipment_ids, ' ') ILIKE v_q END
  ), page AS (
    SELECT * FROM hit ORDER BY order_date DESC NULLS LAST, pi_key, created_at, line_no, item_key LIMIT p_limit
  ), w AS (
    SELECT o_id, public.import_orders_waiting(o_id) AS n FROM (SELECT DISTINCT import_order_id AS o_id FROM page) x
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
      'est_readiness_date', p.readiness_date, 'state', p.pi_state, 'remarks', p.remarks,
      'order_value', p.order_value, 'shipped_qty', p.shipped_qty, 'pending_qty', p.pending_qty, 'closed_short_qty', p.closed_short_qty,
      'shipment_count', p.shipment_count, 'original_readiness_date', p.original_readiness_date,
      'in_transit_qty', p.in_transit_qty, 'inwarded_qty', p.inwarded_qty, 'pending_status', p.pending_status,
      'supplier_delay_days', p.supplier_delay_days, 'readiness_calculated', p.readiness_calculated,
      'waiting_link', (SELECT w.n FROM w WHERE w.o_id = p.import_order_id),
      'shipment_ids', to_jsonb(p.shipment_ids)
      ) ORDER BY p.order_date DESC NULLS LAST, p.pi_key, p.created_at, p.line_no, p.item_key) FROM page p), '[]'::jsonb))
  INTO v_out;
  RETURN v_out;
END $$;

-- Saved uploads and single saves (Undo).
CREATE OR REPLACE FUNCTION public.import_orders_uploads(p_limit int DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.import_orders_can_use() THEN RAISE EXCEPTION 'You do not have access to Import Orders'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', u.id, 'kind', u.kind, 'file_name', u.file_name, 'created_at', u.created_at,
                     'mine', u.created_by = auth.uid(), 'by', public.import_orders_who(u.created_by), 'summary', u.summary,
                     'undone_at', u.undone_at, 'undo_result', u.undo_result,
                     'changes', (SELECT count(*) FROM public.import_orders_history h WHERE h.upload_id = u.id)) ORDER BY u.created_at DESC)
                   FROM (SELECT * FROM public.import_uploads ORDER BY created_at DESC LIMIT p_limit) u), '[]'::jsonb);
END $$;

-- ── 13. Grants: only the entry points are callable from the browser ──────────
DO $$
DECLARE f text;
BEGIN
  FOR f IN SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND (p.proname LIKE 'import\_orders\_%' OR p.proname LIKE 'import\_shipment%')
              AND p.proname <> 'import_orders_can_use' LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.import_orders_save_orders(jsonb, jsonb), public.import_orders_save_shipments(jsonb, jsonb),
  public.import_orders_link(jsonb), public.import_orders_pi_action(text[], text, jsonb),
  public.import_orders_save_shipment(jsonb), public.import_orders_shipment_action(text, text),
  public.import_orders_next_shipment_id(), public.import_orders_next_batches(text[]),
  public.import_orders_undo_upload(uuid, boolean), public.import_orders_save_header_map(text, text, text), public.import_orders_context(),
  public.import_orders_order_rows(text, text[], int), public.import_orders_shipment_rows(text, text[], int),
  public.import_orders_shipment_detail(text), public.import_orders_order_line_shipments(uuid),
  public.import_orders_tracker(date), public.import_orders_needs_linking(), public.import_orders_legacy_check(),
  public.import_orders_uploads(int),
  public.import_orders_save_pi(jsonb), public.import_orders_pi_detail(uuid), public.import_orders_pi_history(uuid),
  public.import_orders_sku_master(), public.import_orders_pis(text, text[], text, int), public.import_orders_shipments(text, text[], int),
  public.import_orders_pi_lines(text[]), public.import_orders_pi_tracker()
  TO authenticated;
