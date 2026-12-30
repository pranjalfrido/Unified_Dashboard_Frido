-- Import Orders — schema
-- ======================
-- Backs Documents → Import Orders (src/importOrders/). The team uploads two flat files (Orders,
-- Shipments); the save functions (002_import_orders_engine.sql) split each row into these tables.
--
--   table                      one row per                     unique key
--   import_suppliers           supplier                        name (case/punctuation-insensitive)
--   import_supplier_aliases    spelling of a supplier name     alias_key
--   import_orders              PI (supplier order confirmation) pi_key
--   import_order_lines         product in a PI                 import_order_id + item_key + line_no
--   import_shipments           shipment (FSH26001…)            shipment_id
--   import_shipment_lines      product line in a shipment      import_shipment_id + item_key + line_no
--   import_header_maps         remembered header → field map   kind + header_key
--   import_orders_history      every insert/update of the above (append-only)
--
-- Same access model as the v1 preview and the CN module: Import Orders users can SELECT; nothing
-- can INSERT/UPDATE/DELETE directly. All writes go through SECURITY DEFINER functions, one
-- transaction per upload or grid save, and a trigger writes one history row per change.
--
-- Nothing here reads or writes the Purchase, COGS or Logistics Bill ledgers. SKUs are checked
-- against item_master.product_code. There is no supplier master in Supabase, so this module has
-- its own (import_suppliers).
--
-- Keys (computed by the save functions, stored so lookups are exact):
--   pi_key     PI text, trimmed, repeated spaces collapsed, uppercase
--   item_key   'SKU:' || upper(trimmed SKU); when the SKU is blank / NEW SKU / NEW / NA / N/A,
--              sku is NULL and item_key = 'DESC:' || normalised description
--   alias_key  supplier name uppercase, letters and digits only
--   supplier_order_no, batch: digits only

-- ── Access ───────────────────────────────────────────────────────────────────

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

-- ── Suppliers ────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_suppliers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (btrim(name) <> ''),     -- display name (first spelling seen)
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid
);

CREATE TABLE IF NOT EXISTS public.import_supplier_aliases (
  alias_key   text PRIMARY KEY CHECK (alias_key ~ '^[A-Z0-9]+$'),
  supplier_id uuid NOT NULL REFERENCES public.import_suppliers (id) ON DELETE RESTRICT,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid
);
CREATE INDEX IF NOT EXISTS import_supplier_aliases_supplier ON public.import_supplier_aliases (supplier_id);

-- ── Orders (one per PI) ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_orders (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pi_number             text NOT NULL CHECK (btrim(pi_number) <> ''),   -- as typed
  pi_key                text NOT NULL UNIQUE,
  supplier_id           uuid NOT NULL REFERENCES public.import_suppliers (id) ON DELETE RESTRICT,
  supplier_order_no     text CHECK (supplier_order_no ~ '^[0-9]+$'),  -- running count per supplier; never a key alone
  order_date            date,
  po_number             text,
  inco_term             text CHECK (inco_term IN ('EXW','FCA','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP')),
  payment_status        text CHECK (payment_status IN ('Unpaid','Sent for Payment','Advance Paid','Fully Paid','Paid - type not stated')),
  advance_amount_usd    numeric(14,2) CHECK (advance_amount_usd >= 0),
  advance_payment_date  date,
  balance_amount_usd    numeric(14,2) CHECK (balance_amount_usd >= 0),
  balance_payment_date  date,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  updated_by            uuid
);
CREATE INDEX IF NOT EXISTS import_orders_supplier_no ON public.import_orders (supplier_id, supplier_order_no);

-- ── Order lines (one per product in a PI) ────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_order_lines (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_order_id           uuid NOT NULL REFERENCES public.import_orders (id) ON DELETE RESTRICT,
  sku                       text,                                      -- NULL until the real SKU is known
  product_description       text,
  item_key                  text NOT NULL,
  line_no                   integer NOT NULL DEFAULT 1 CHECK (line_no >= 1),
  order_qty                 numeric(14,3) CHECK (order_qty >= 0),      -- blank allowed: info arrives over months
  uom                       text,
  rate_usd                  numeric(14,4) CHECK (rate_usd >= 0),
  priority                  text NOT NULL DEFAULT 'Normal' CHECK (priority IN ('Normal','Important')),
  remarks                   text,
  readiness_lead_time_days  integer CHECK (readiness_lead_time_days >= 0),
  est_readiness_date        date,      -- only an ENTERED date; order_date + lead time is calculated on read
  original_readiness_date   date,      -- first readiness date ever saved; never overwritten
  readiness_confirmed       boolean NOT NULL DEFAULT false,
  line_state                text NOT NULL DEFAULT 'Open' CHECK (line_state IN ('Open','Hold','Closed','Cancelled')),
  legacy_data               jsonb,     -- the original old-file row, untouched
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  updated_by                uuid,
  CONSTRAINT import_order_lines_key UNIQUE (import_order_id, item_key, line_no),
  CONSTRAINT import_order_lines_item CHECK (sku IS NOT NULL OR btrim(coalesce(product_description,'')) <> '')
);
CREATE INDEX IF NOT EXISTS import_order_lines_sku ON public.import_order_lines (sku);

-- ── Shipments (one per Shipment Id) ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_shipments (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id            text NOT NULL UNIQUE CHECK (shipment_id = upper(btrim(shipment_id)) AND shipment_id <> ''),
  supplier_id            uuid REFERENCES public.import_suppliers (id) ON DELETE RESTRICT,  -- NULL only on old rows with no vendor
  batch                  text CHECK (batch ~ '^[0-9]+$'),
  mode                   text CHECK (mode IN ('Sea','Air','Road','Courier')),
  load_type              text,          -- LCL / FCL / 1 X 20 …
  port_of_loading        text,
  port_of_discharge      text,
  inco_term              text CHECK (inco_term IN ('EXW','FCA','FOB','CFR','CIF','CPT','CIP','DAP','DPU','DDP')),
  est_departure_date     date,
  actual_departure_date  date,
  est_arrival_date       date,
  actual_arrival_date    date,
  mbl_no                 text,
  hbl_no                 text,
  supplier_invoice_no    text,
  supplier_invoice_date  date,
  boe_no                 text,
  boe_date               date,
  inward_date            date,          -- the register's FACTORY ARRIVAL DATE
  forwarder              text,
  cha                    text,
  warehouse              text,
  is_legacy              boolean NOT NULL DEFAULT false,   -- grouped from old register rows (OLD-… ids)
  legacy_status          text CHECK (legacy_status IN ('CLOSED','INTRANSIT')),  -- the register's Status; used by the status rules
  legacy_data            jsonb,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  updated_by             uuid
);
CREATE INDEX IF NOT EXISTS import_shipments_boe ON public.import_shipments (boe_no);

-- ── Shipment lines (one per product line in a shipment) ──────────────────────

CREATE TABLE IF NOT EXISTS public.import_shipment_lines (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_shipment_id   uuid NOT NULL REFERENCES public.import_shipments (id) ON DELETE RESTRICT,
  order_line_id        uuid REFERENCES public.import_order_lines (id) ON DELETE RESTRICT,
  sku                  text,
  product_description  text,
  item_key             text NOT NULL,
  line_no              integer NOT NULL DEFAULT 1 CHECK (line_no >= 1),
  category             text,           -- the register's CATEGORY (ORTHOTICS, SPARE PARTS, MOULD …)
  dispatched_qty       numeric(14,3) CHECK (dispatched_qty >= 0),
  uom                  text,
  rate_usd             numeric(14,4) CHECK (rate_usd >= 0),
  inward_qty           numeric(14,3) CHECK (inward_qty >= 0),
  link_pi_number       text,           -- PI / invoice / order no. typed on the row: used to find the order line
  link_order_no        text,
  link_invoice_no      text,
  link_status          text NOT NULL DEFAULT 'Needs linking' CHECK (link_status IN ('Linked','Needs linking','Not on an order')),
  legacy_data          jsonb,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid,
  CONSTRAINT import_shipment_lines_key UNIQUE (import_shipment_id, item_key, line_no),
  CONSTRAINT import_shipment_lines_link CHECK ((link_status = 'Linked') = (order_line_id IS NOT NULL)),
  CONSTRAINT import_shipment_lines_item CHECK (sku IS NOT NULL OR btrim(coalesce(product_description,'')) <> '')
);
CREATE INDEX IF NOT EXISTS import_shipment_lines_order_line ON public.import_shipment_lines (order_line_id);
CREATE INDEX IF NOT EXISTS import_shipment_lines_sku ON public.import_shipment_lines (sku);

-- ── Remembered header mappings ("map this unknown header to a field") ────────

CREATE TABLE IF NOT EXISTS public.import_header_maps (
  kind        text NOT NULL CHECK (kind IN ('orders','shipments')),
  header_key  text NOT NULL,           -- header uppercase, letters and digits only
  field       text NOT NULL,           -- a template field, or '-' for "ignore this column"
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid,
  PRIMARY KEY (kind, header_key)
);

-- ── History ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_orders_history (
  id          bigserial PRIMARY KEY,
  table_name  text NOT NULL,
  row_id      uuid,                  -- NULL for tables keyed by text (aliases, header maps)
  old_data    jsonb,                 -- NULL for an insert
  new_data    jsonb NOT NULL,
  source      text NOT NULL CHECK (source IN ('upload','grid','bulk action')),
  file_name   text,
  changed_by  uuid,
  changed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS import_orders_history_row ON public.import_orders_history (table_name, row_id, changed_at DESC);

-- ── Triggers ─────────────────────────────────────────────────────────────────
-- The save functions set import_orders.source / import_orders.file_name for their transaction.
-- A write without them is refused, so nothing changes these tables without a history row.
-- original_readiness_date is set once, from the first readiness date saved, and kept.

CREATE OR REPLACE FUNCTION public.import_orders_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  IF TG_OP = 'INSERT' THEN NEW.created_at := now(); END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.import_order_lines_readiness()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN NEW.original_readiness_date := OLD.original_readiness_date; END IF;
  IF NEW.original_readiness_date IS NULL THEN NEW.original_readiness_date := NEW.est_readiness_date; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.import_orders_log()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  src text := nullif(current_setting('import_orders.source', true), '');
  rid uuid;
BEGIN
  IF src IS NULL THEN
    RAISE EXCEPTION 'Import Orders tables are written only through the save functions';
  END IF;
  BEGIN rid := (to_jsonb(NEW)->>'id')::uuid; EXCEPTION WHEN others THEN rid := NULL; END;
  INSERT INTO public.import_orders_history (table_name, row_id, old_data, new_data, source, file_name, changed_by)
  VALUES (TG_TABLE_NAME, rid,
          CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END,
          to_jsonb(NEW), src,
          nullif(current_setting('import_orders.file_name', true), ''),
          auth.uid());
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['import_suppliers','import_supplier_aliases','import_orders','import_order_lines',
                           'import_shipments','import_shipment_lines','import_header_maps'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_touch', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.import_orders_touch()', t || '_touch', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_log', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.import_orders_log()', t || '_log', t);
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS import_order_lines_readiness ON public.import_order_lines;
CREATE TRIGGER import_order_lines_readiness BEFORE INSERT OR UPDATE ON public.import_order_lines
  FOR EACH ROW EXECUTE FUNCTION public.import_order_lines_readiness();

-- ── Grants and row-level security ────────────────────────────────────────────

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['import_suppliers','import_supplier_aliases','import_orders','import_order_lines',
                           'import_shipments','import_shipment_lines','import_header_maps','import_orders_history'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS import_orders_read ON public.%I', t);
    EXECUTE format('CREATE POLICY import_orders_read ON public.%I FOR SELECT USING (public.import_orders_can_use())', t);
  END LOOP;
END $$;
