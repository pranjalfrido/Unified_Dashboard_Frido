-- Roll back 005_import_orders_pi.sql
-- ===================================
-- Puts every Import Orders table back exactly as it was before 005 (from the import_bak_20270102_*
-- copies 005 made), removes what 005 added, and restores the views of 001. Afterwards run
-- 002_import_orders_engine.sql and 003_import_orders_reads.sql again to restore the functions.
--
-- WARNING: anything saved after 005 was applied (new PIs, shipments, edits, uploads) is lost.
-- Export it first if it must be kept. The backup tables are kept; drop them by hand once sure.
-- Runs as one transaction: any error leaves everything as it was.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.import_bak_20270102_orders') IS NULL THEN
    RAISE EXCEPTION 'No backup tables found (import_bak_20270102_*): 005 was not applied, nothing to roll back';
  END IF;
END $$;

-- 1. Triggers and functions added by 005
DROP TRIGGER IF EXISTS import_shipments_state ON public.import_shipments;
DROP TRIGGER IF EXISTS import_shipment_lines_parent ON public.import_shipment_lines;
DROP TRIGGER IF EXISTS import_shipment_lines_tidy ON public.import_shipment_lines;
DROP FUNCTION IF EXISTS public.import_shipments_state(), public.import_shipment_lines_parent(), public.import_shipment_lines_tidy(),
  public.import_shipment_orders_cascade(), public.import_shipment_orders_fill() CASCADE;
DROP FUNCTION IF EXISTS public.import_orders_save_pi(jsonb), public.import_orders_pi_changes(uuid, timestamptz), public.import_orders_who(uuid),
  public.import_orders_pi_detail(uuid), public.import_orders_pi_history(uuid), public.import_orders_sku_check_ok(),
  public.import_orders_sku_master(), public.import_orders_pis(text, text[], text, int), public.import_orders_shipments(text, text[], int),
  public.import_orders_pi_lines(text[]), public.import_orders_pi_tracker(), public.import_orders_tidy_pi(uuid, boolean);

-- 2. Views (005 versions read the new columns) and the SKU master view
DROP VIEW IF EXISTS public.import_order_line_totals, public.import_shipment_status, public.import_sku_master;

-- 3. The new table and columns
ALTER TABLE public.import_shipment_lines DROP COLUMN IF EXISTS import_shipment_order_id;
DROP TABLE IF EXISTS public.import_shipment_orders;
ALTER TABLE public.import_orders DROP COLUMN IF EXISTS state, DROP COLUMN IF EXISTS est_readiness_date,
  DROP COLUMN IF EXISTS remarks, DROP COLUMN IF EXISTS draft_issues;
ALTER TABLE public.import_order_lines DROP COLUMN IF EXISTS pos;
ALTER TABLE public.import_shipments DROP COLUMN IF EXISTS state;
DROP TABLE IF EXISTS public.import_orders_migrations;

-- 4. The data, from the backups (children first out, parents first in)
ALTER TABLE public.import_orders_history DISABLE TRIGGER USER;
DO $$
DECLARE
  t text;
  v_cols text;
  v_tables text[] := ARRAY['import_suppliers','import_supplier_aliases','import_orders','import_order_lines','import_shipments',
                           'import_shipment_lines','import_shipment_boes','import_header_maps','import_uploads','import_orders_history'];
BEGIN
  FOREACH t IN ARRAY v_tables LOOP
    EXECUTE format('ALTER TABLE public.%I DISABLE TRIGGER USER', t);
  END LOOP;
  FOR i IN REVERSE array_length(v_tables, 1)..1 LOOP
    EXECUTE format('DELETE FROM public.%I', v_tables[i]);
  END LOOP;
  FOREACH t IN ARRAY v_tables LOOP
    SELECT string_agg(quote_ident(column_name), ', ' ORDER BY ordinal_position) INTO v_cols
      FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'import_bak_20270102_' || substr(t, 8);
    EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM public.%I', t, v_cols, v_cols, 'import_bak_20270102_' || substr(t, 8));
    EXECUTE format('ALTER TABLE public.%I ENABLE TRIGGER USER', t);
  END LOOP;
  PERFORM setval(pg_get_serial_sequence('public.import_orders_history', 'id'), greatest((SELECT max(id) FROM public.import_orders_history), 1));
END $$;

-- 5. The check constraints of 001
DO $$
DECLARE c text;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.import_orders_history'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%source%' LOOP
    EXECUTE format('ALTER TABLE public.import_orders_history DROP CONSTRAINT %I', c);
  END LOOP;
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'public.import_uploads'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%kind%' LOOP
    EXECUTE format('ALTER TABLE public.import_uploads DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE public.import_orders_history ADD CONSTRAINT import_orders_history_source_check
  CHECK (source IN ('upload','grid','bulk action','undo'));
ALTER TABLE public.import_uploads ADD CONSTRAINT import_uploads_kind_check CHECK (kind IN ('orders','shipments'));

-- 6. The views of 001
CREATE VIEW public.import_shipment_status WITH (security_invoker = true) AS
SELECT s.id AS import_shipment_id,
       CASE WHEN s.is_cancelled THEN 'Cancelled'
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

CREATE VIEW public.import_order_line_totals WITH (security_invoker = true) AS
SELECT l.id AS order_line_id,
       coalesce(t.shipped, 0) AS shipped_qty,
       coalesce(t.in_transit, 0) AS in_transit_qty,
       coalesce(t.inwarded, 0) AS inwarded_qty,
       CASE WHEN l.line_state IN ('Closed', 'Cancelled') THEN 0
            WHEN l.order_qty IS NULL THEN NULL
            ELSE greatest(l.order_qty - coalesce(t.shipped, 0), 0) END AS pending_qty,
       CASE WHEN l.line_state = 'Closed' AND l.order_qty IS NOT NULL THEN greatest(l.order_qty - coalesce(t.shipped, 0), 0) END AS closed_short_qty,
       coalesce(t.shipments, 0) AS shipment_count
  FROM public.import_order_lines l
  LEFT JOIN (
    SELECT sl.order_line_id,
           sum(sl.dispatched_qty) AS shipped,
           coalesce(sum(sl.dispatched_qty) FILTER (WHERE st.status <> 'Inwarded'), 0) AS in_transit,
           coalesce(sum(coalesce(sl.inward_qty, sl.dispatched_qty)) FILTER (WHERE st.status = 'Inwarded'), 0) AS inwarded,
           count(DISTINCT sl.import_shipment_id) AS shipments
      FROM public.import_shipment_lines sl
      JOIN public.import_shipment_status st ON st.import_shipment_id = sl.import_shipment_id
     WHERE sl.order_line_id IS NOT NULL AND st.status <> 'Cancelled'
     GROUP BY sl.order_line_id) t ON t.order_line_id = l.id;

REVOKE ALL ON public.import_shipment_status, public.import_order_line_totals FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.import_shipment_status, public.import_order_line_totals TO authenticated;

COMMIT;
-- Now run 002_import_orders_engine.sql and 003_import_orders_reads.sql.
