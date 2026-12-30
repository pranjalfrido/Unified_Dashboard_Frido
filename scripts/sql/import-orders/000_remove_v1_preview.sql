-- Import Orders v2 — remove the v1 preview objects (run once, before v2_001)
-- ==========================================================================
-- v1 (one sheet, order_number + sku keys) was applied to live Supabase on 30 Dec 2026 and never
-- used. v2 replaces its tables with a different shape, so the v1 objects are dropped here.
-- Safety: refuses to run if any v1 table holds a row, so it can never delete real data.

DO $$
DECLARE n bigint := 0;
BEGIN
  IF to_regclass('public.import_shipments') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'import_shipments' AND column_name = 'order_number') THEN
    EXECUTE 'SELECT count(*) FROM public.import_shipments' INTO n;
    IF n > 0 THEN RAISE EXCEPTION 'v1 import_shipments has % rows — not dropping', n; END IF;
  END IF;
  IF to_regclass('public.import_order_lines') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'import_order_lines' AND column_name = 'order_number') THEN
    EXECUTE 'SELECT count(*) FROM public.import_order_lines' INTO n;
    IF n > 0 THEN RAISE EXCEPTION 'v1 import_order_lines has % rows — not dropping', n; END IF;
    EXECUTE 'SELECT count(*) FROM public.import_orders_history' INTO n;
    IF n > 0 THEN RAISE EXCEPTION 'v1 import_orders_history has % rows — not dropping', n; END IF;

    DROP FUNCTION IF EXISTS public.import_orders_save(jsonb, text, text, boolean, boolean);
    DROP FUNCTION IF EXISTS public.import_orders_save_part(text, jsonb, text, text, boolean, boolean);
    DROP FUNCTION IF EXISTS public.import_orders_search(text[], text, integer);
    DROP FUNCTION IF EXISTS public.import_orders_tracker(date);
    DROP FUNCTION IF EXISTS public.import_orders_value(text, text, text);
    DROP FUNCTION IF EXISTS public.import_orders_fields(text);
    DROP FUNCTION IF EXISTS public.import_orders_choices(text);
    DROP FUNCTION IF EXISTS public.import_orders_canon(text, text);
    DROP FUNCTION IF EXISTS public.import_orders_uniq(text[]);
    DROP TABLE public.import_shipments;
    DROP TABLE public.import_order_lines;
    DROP TABLE public.import_orders_history;
  END IF;
END $$;
