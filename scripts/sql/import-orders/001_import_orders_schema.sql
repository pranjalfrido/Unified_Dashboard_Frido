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
--   import_shipment_lines      product, per batch, per order,  import_shipment_id + order_ref + batch
--                              inside a shipment               + item_key + line_no
--   import_shipment_boes       BOE of a shipment               import_shipment_id + boe_no
--   import_header_maps         remembered header → field map   kind + header_key
--   import_uploads             one upload (for Undo upload)
--   import_orders_history      every insert/update/delete of the above (append-only)
--
-- Orders and shipments are many-to-many: one order line ships in many batches / shipments, and
-- one shipment carries lines of many orders and suppliers. Supplier, batch and invoice therefore
-- live on the shipment line; the shipment holds only what is typed once (mode, dates, inward …).
--
-- Views (security_invoker, so they follow the tables' row access):
--   import_shipment_status     status of each shipment
--   import_order_line_totals   shipped / in transit / inwarded / pending / closed short per order
--                              line, calculated live from shipment lines (never stored)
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
--   order_ref  what the shipment file said about the order, kept after linking: the PI key, else
--              supplier alias_key || '/' || order no, else ''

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
  inward_date            date,          -- the register's FACTORY ARRIVAL DATE
  forwarder              text,
  cha                    text,
  warehouse              text,
  is_cancelled           boolean NOT NULL DEFAULT false,   -- a cancelled shipment counts for nothing
  is_legacy              boolean NOT NULL DEFAULT false,   -- grouped from old register rows (OLD-… ids)
  legacy_status          text CHECK (legacy_status IN ('CLOSED','INTRANSIT')),  -- the register's Status; used by the status rules
  legacy_data            jsonb,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  updated_by             uuid
);

-- ── Shipment lines (one per product, per batch, per order, in a shipment) ─────

CREATE TABLE IF NOT EXISTS public.import_shipment_lines (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_shipment_id   uuid NOT NULL REFERENCES public.import_shipments (id) ON DELETE RESTRICT,
  order_line_id        uuid REFERENCES public.import_order_lines (id) ON DELETE RESTRICT,
  supplier_id          uuid REFERENCES public.import_suppliers (id) ON DELETE RESTRICT,  -- NULL only on old rows with no vendor
  order_ref            text NOT NULL DEFAULT '',
  batch                text NOT NULL DEFAULT '' CHECK (batch = '' OR batch ~ '^[0-9]+$'),
  sku                  text,
  product_description  text,
  item_key             text NOT NULL,
  line_no              integer NOT NULL DEFAULT 1 CHECK (line_no >= 1),
  category             text,           -- the register's CATEGORY (ORTHOTICS, SPARE PARTS, MOULD …)
  dispatched_qty       numeric(14,3) CHECK (dispatched_qty >= 0),
  uom                  text,
  rate_usd             numeric(14,4) CHECK (rate_usd >= 0),
  inward_qty           numeric(14,3) CHECK (inward_qty >= 0),
  supplier_invoice_no  text,
  supplier_invoice_date date,
  link_pi_number       text,           -- PI / order no. typed on the row: used to find the order line
  link_order_no        text,
  link_status          text NOT NULL DEFAULT 'Needs linking' CHECK (link_status IN ('Linked','Needs linking','Not on an order')),
  legacy_data          jsonb,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  updated_by           uuid,
  CONSTRAINT import_shipment_lines_key UNIQUE (import_shipment_id, order_ref, batch, item_key, line_no),
  CONSTRAINT import_shipment_lines_link CHECK ((link_status = 'Linked') = (order_line_id IS NOT NULL)),
  CONSTRAINT import_shipment_lines_item CHECK (sku IS NOT NULL OR btrim(coalesce(product_description,'')) <> '')
);
CREATE INDEX IF NOT EXISTS import_shipment_lines_order_line ON public.import_shipment_lines (order_line_id);
CREATE INDEX IF NOT EXISTS import_shipment_lines_sku ON public.import_shipment_lines (sku);
CREATE INDEX IF NOT EXISTS import_shipment_lines_supplier ON public.import_shipment_lines (supplier_id);

-- ── BOEs (one by default; more only when suppliers clear separately) ─────────

CREATE TABLE IF NOT EXISTS public.import_shipment_boes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  import_shipment_id  uuid NOT NULL REFERENCES public.import_shipments (id) ON DELETE RESTRICT,
  supplier_id         uuid REFERENCES public.import_suppliers (id) ON DELETE RESTRICT,  -- NULL = the whole shipment
  boe_no              text NOT NULL CHECK (btrim(boe_no) <> ''),
  boe_date            date,             -- set = filed
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  updated_by          uuid,
  CONSTRAINT import_shipment_boes_key UNIQUE (import_shipment_id, boe_no)
);
CREATE INDEX IF NOT EXISTS import_shipment_boes_no ON public.import_shipment_boes (boe_no);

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

-- ── Uploads (one row per saved upload; Undo upload restores from history) ─────

CREATE TABLE IF NOT EXISTS public.import_uploads (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text NOT NULL CHECK (kind IN ('orders','shipments')),
  file_name   text,
  summary     jsonb,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  undone_at   timestamptz,
  undone_by   uuid,
  undo_result jsonb
);

-- ── History ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.import_orders_history (
  id          bigserial PRIMARY KEY,
  table_name  text NOT NULL,
  row_id      uuid,                  -- NULL for tables keyed by text (aliases, header maps)
  old_data    jsonb,                 -- NULL for an insert
  new_data    jsonb,                 -- NULL for a delete (Undo upload, a line removed in Edit shipment)
  source      text NOT NULL CHECK (source IN ('upload','grid','bulk action','undo')),
  file_name   text,
  upload_id   uuid,                  -- the upload that made this change (Undo upload)
  changed_by  uuid,
  changed_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (old_data IS NOT NULL OR new_data IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS import_orders_history_row ON public.import_orders_history (table_name, row_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS import_orders_history_upload ON public.import_orders_history (upload_id) WHERE upload_id IS NOT NULL;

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
  BEGIN rid := (to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END)->>'id')::uuid; EXCEPTION WHEN others THEN rid := NULL; END;
  INSERT INTO public.import_orders_history (table_name, row_id, old_data, new_data, source, file_name, upload_id, changed_by)
  VALUES (TG_TABLE_NAME, rid,
          CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END,
          CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END, src,
          nullif(current_setting('import_orders.file_name', true), ''),
          nullif(current_setting('import_orders.upload_id', true), '')::uuid,
          auth.uid());
  RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['import_suppliers','import_supplier_aliases','import_orders','import_order_lines',
                           'import_shipments','import_shipment_lines','import_shipment_boes','import_header_maps'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_touch', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.import_orders_touch()', t || '_touch', t);
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_log', t);
    EXECUTE format('CREATE TRIGGER %I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.import_orders_log()', t || '_log', t);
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
                           'import_shipments','import_shipment_lines','import_shipment_boes','import_header_maps',
                           'import_uploads','import_orders_history'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS import_orders_read ON public.%I', t);
    EXECUTE format('CREATE POLICY import_orders_read ON public.%I FOR SELECT USING (public.import_orders_can_use())', t);
  END LOOP;
END $$;

-- ── Calculated views (security_invoker: the reader's own row access applies) ──
-- Shipment status, first match wins: Cancelled; inward date or old status CLOSED = Inwarded;
-- every BOE filed (has a date) and every supplier in the shipment covered by a BOE = BOE Filed;
-- actual arrival date = Arrived; otherwise In Transit.
CREATE OR REPLACE VIEW public.import_shipment_status WITH (security_invoker = true) AS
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

-- Per order line, from linked shipment lines only (cancelled shipments count for nothing):
--   shipped     sum of dispatched qty, all batches and shipments (counts as soon as it is saved)
--   in transit  dispatched qty on shipments not inwarded
--   inwarded    inward qty (else dispatched qty) on inwarded shipments
--   pending     order qty − shipped; 0 when the line is Closed or Cancelled
--   closed short  Closed lines only: order qty − shipped
CREATE OR REPLACE VIEW public.import_order_line_totals WITH (security_invoker = true) AS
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
