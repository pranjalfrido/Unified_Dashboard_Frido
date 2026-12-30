-- Import Orders — schema
-- =====================
-- Backs Documents → Import Orders (src/importOrders/). Two data tables and one history table:
--
--   table                 one row per                              unique key
--   import_order_lines    SKU per order                            order_number + sku
--   import_shipments      SKU per batch per shipment               order_number + sku + batch + shipment_id
--   import_orders_history every insert or update of the two above  (append-only)
--
-- Writes happen only through the SECURITY DEFINER functions in 002_import_orders_engine.sql, so
-- every save is one transaction and every change lands in history. The browser can read the
-- tables but cannot insert, update or delete them directly.
--
-- Kept apart from the Purchase Ledger (purchase_ledger_import): nothing here reads or writes it.
-- SKUs are checked against item_master.product_code (the existing SKU master).
--
-- Supabase specifics (auth.uid(), the anon/authenticated roles, user_permissions,
-- is_admin_user()) are expected to exist; tests stub them as the CN tests do.

-- ── Access ───────────────────────────────────────────────────────────────────

-- View, edit and upload: admins, full Documents access, or the Import Orders sub-permission.
CREATE OR REPLACE FUNCTION public.import_orders_can_use()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_admin_user(auth.uid())
    OR EXISTS (SELECT 1 FROM public.user_permissions
                WHERE user_id = auth.uid() AND tab IN ('documents', 'documents:import-orders'))
  );
$$;
REVOKE EXECUTE ON FUNCTION public.import_orders_can_use() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.import_orders_can_use() TO authenticated;

-- ── Order lines ──────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_order_lines (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number                text NOT NULL CHECK (btrim(order_number) <> ''),
  order_date                  date NOT NULL,
  company_name                text NOT NULL CHECK (btrim(company_name) <> ''),   -- the supplier
  po_number                   text,
  pi_number                   text,
  sku                         text NOT NULL CHECK (btrim(sku) <> ''),
  order_qty                   numeric(14,3) NOT NULL CHECK (order_qty > 0),
  uom                         text NOT NULL,
  rate_usd                    numeric(14,4) NOT NULL CHECK (rate_usd >= 0),
  inco_term                   text CHECK (inco_term IN ('EXW','FCA','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP')),
  payment_status              text CHECK (payment_status IN ('Unpaid','Advance Paid','Fully Paid')),
  advance_payment_date        date,
  balance_payment_date        date,
  readiness_lead_time_days    integer CHECK (readiness_lead_time_days >= 0),
  -- Est. Readiness Date = this override when set, else order_date + readiness_lead_time_days.
  -- Calculated on read; never stored unless the user sets a different date.
  est_readiness_date_override date,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now(),
  updated_by                  uuid,
  CONSTRAINT import_order_lines_key UNIQUE (order_number, sku)
);

-- ── Shipments ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_shipments (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number       text NOT NULL,
  sku                text NOT NULL,
  batch              text NOT NULL DEFAULT '',
  shipment_id        text NOT NULL CHECK (btrim(shipment_id) <> ''),
  dispatched_qty     numeric(14,3) NOT NULL CHECK (dispatched_qty > 0),
  mode               text CHECK (mode IN ('Sea','Air','Road','Courier')),
  est_departure_date date,
  est_arrival_date   date,
  boe_no             text,
  boe_date           date,
  inward_date        date,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         uuid,
  CONSTRAINT import_shipments_key UNIQUE (order_number, sku, batch, shipment_id),
  -- Correcting an order number or SKU on the order line carries over to its shipments;
  -- an order line with shipments cannot be deleted.
  CONSTRAINT import_shipments_order_line_fk FOREIGN KEY (order_number, sku)
    REFERENCES public.import_order_lines (order_number, sku) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS import_shipments_order_line ON public.import_shipments (order_number, sku);

-- ── History ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_orders_history (
  id          bigserial PRIMARY KEY,
  table_name  text NOT NULL CHECK (table_name IN ('import_order_lines','import_shipments')),
  row_id      uuid NOT NULL,
  old_data    jsonb,                 -- NULL for an insert
  new_data    jsonb NOT NULL,
  source      text NOT NULL CHECK (source IN ('upload','grid')),
  file_name   text,                  -- the uploaded file; NULL for grid saves
  changed_by  uuid,
  changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS import_orders_history_row ON public.import_orders_history (table_name, row_id, changed_at DESC);

-- ── Triggers: updated_at / updated_by, and one history row per insert or update ──
-- The save functions set import_orders.source and import_orders.file_name for their
-- transaction; a write without them (which only the postgres role can make) is refused, so
-- nothing changes these tables without a history row. Cascaded key changes on shipments are
-- recorded too.

CREATE OR REPLACE FUNCTION public.import_orders_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'INSERT' THEN NEW.created_at := now(); END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.import_orders_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  src text := nullif(current_setting('import_orders.source', true), '');
BEGIN
  IF src IS NULL THEN
    RAISE EXCEPTION 'Import Orders tables are written only through the save functions';
  END IF;
  INSERT INTO public.import_orders_history (table_name, row_id, old_data, new_data, source, file_name, changed_by)
  VALUES (TG_TABLE_NAME, NEW.id,
          CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END,
          to_jsonb(NEW), src,
          nullif(current_setting('import_orders.file_name', true), ''),
          auth.uid());
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS import_order_lines_touch ON public.import_order_lines;
CREATE TRIGGER import_order_lines_touch BEFORE INSERT OR UPDATE ON public.import_order_lines
  FOR EACH ROW EXECUTE FUNCTION public.import_orders_touch();
DROP TRIGGER IF EXISTS import_order_lines_log ON public.import_order_lines;
CREATE TRIGGER import_order_lines_log AFTER INSERT OR UPDATE ON public.import_order_lines
  FOR EACH ROW EXECUTE FUNCTION public.import_orders_log();

DROP TRIGGER IF EXISTS import_shipments_touch ON public.import_shipments;
CREATE TRIGGER import_shipments_touch BEFORE INSERT OR UPDATE ON public.import_shipments
  FOR EACH ROW EXECUTE FUNCTION public.import_orders_touch();
DROP TRIGGER IF EXISTS import_shipments_log ON public.import_shipments;
CREATE TRIGGER import_shipments_log AFTER INSERT OR UPDATE ON public.import_shipments
  FOR EACH ROW EXECUTE FUNCTION public.import_orders_log();

-- ── Grants and row-level security ────────────────────────────────────────────
-- Read for Import Orders users; no direct write grants (the engine functions write).

REVOKE ALL ON public.import_order_lines, public.import_shipments, public.import_orders_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.import_order_lines, public.import_shipments, public.import_orders_history TO authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['import_order_lines', 'import_shipments', 'import_orders_history'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS import_orders_read ON public.%I', t);
    EXECUTE format('CREATE POLICY import_orders_read ON public.%I FOR SELECT USING (public.import_orders_can_use())', t);
  END LOOP;
END $$;
