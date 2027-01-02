// In-memory Postgres (PGlite) with the Import Orders migrations applied, for tests. Never Supabase.
//
// Supabase provides auth.uid(), auth.role(), the anon/authenticated roles, user_permissions,
// is_admin_user() and item_master (the SKU master); the stubs below stand in for them so the
// migration files run unmodified.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const sql = (rel) => readFileSync(resolve(root, rel), "utf8");

export const USERS = {
  admin: "00000000-0000-0000-0000-00000000000a",
  docs: "00000000-0000-0000-0000-00000000000b", // has 'documents'
  importer: "00000000-0000-0000-0000-00000000000c", // has only 'documents:import-orders'
  outsider: "00000000-0000-0000-0000-00000000000d", // signed in, no documents access
};

export const SKUS = ["FR-3DEM-B1", "FR-3DEM-G1", "FR-ULWC-PL-WG1", "FR-TNP-CB1"];

const SUPABASE_STUBS = `
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE SCHEMA auth;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE
    AS $$ SELECT current_user::text $$;

  CREATE TABLE public.user_profiles (user_id uuid PRIMARY KEY, is_admin boolean NOT NULL DEFAULT false, is_active boolean NOT NULL DEFAULT true);
  CREATE TABLE public.user_permissions (id uuid DEFAULT gen_random_uuid() PRIMARY KEY, user_id uuid NOT NULL, tab text NOT NULL);
  CREATE FUNCTION public.is_admin_user(uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
    AS $$ SELECT EXISTS (SELECT 1 FROM public.user_profiles WHERE user_id = uid AND is_admin = true AND is_active = true) $$;
  CREATE TABLE public.item_master (product_code text, name text, product_source text);
  INSERT INTO public.item_master (product_code, name, product_source) VALUES
    ${SKUS.map((s) => `('${s}', '${s} name', 'Import')`).join(", ")};

  INSERT INTO public.user_profiles (user_id, is_admin) VALUES
    ('${USERS.admin}', true), ('${USERS.docs}', false), ('${USERS.importer}', false), ('${USERS.outsider}', false);
  INSERT INTO public.user_permissions (user_id, tab) VALUES
    ('${USERS.docs}', 'documents'), ('${USERS.importer}', 'documents:import-orders'), ('${USERS.outsider}', 'sales');
`;

// extraSkus: more SKUs for the SKU master (the real-file tests load every SKU in the files).
// The migrated database is built once per SKU list and each test gets a clone (starting PGlite is slow).
const templates = new Map();
export const MIGRATIONS = ["001_import_orders_schema.sql", "002_import_orders_engine.sql", "003_import_orders_reads.sql", "005_import_orders_pi.sql"];
export const applyMigration = (db, f) => db.exec(sql(`scripts/sql/import-orders/${f}`));

// before005: stop before 005 (to test moving the data of the earlier version)
async function build(extraSkus, before005) {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  if (extraSkus.length) {
    await db.query("INSERT INTO public.item_master (product_code, name) SELECT x, x FROM unnest($1::text[]) x", [extraSkus]);
  }
  for (const f of MIGRATIONS.filter((m) => !(before005 && m.startsWith("005")))) await applyMigration(db, f);
  return db;
}
export async function freshDb({ extraSkus = [], before005 = false } = {}) {
  const key = extraSkus.join(",") + (before005 ? "|before005" : "");
  if (!templates.has(key)) templates.set(key, build(extraSkus, before005));
  return (await templates.get(key)).clone();
}

// Run fn as a signed-in user (role authenticated, auth.uid() = that user); back to the
// superuser afterwards even if fn throws.
export async function as(db, uid, fn) {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  try { return await fn(); } finally {
    await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
  }
}

// The functions the page calls, as a given user. Each returns the jsonb result.
const fn = (name, types) => (db, uid, ...args) => as(db, uid, async () => (await db.query(
  `SELECT public.${name}(${types.map((t, i) => `$${i + 1}::${t}`).join(", ")}) AS r`,
  args.map((a, i) => (types[i] === "jsonb" ? JSON.stringify(a ?? null) : a ?? null)))).rows[0].r);

export const call = {
  orders: (db, uid, rows, opts = {}) => fn("import_orders_save_orders", ["jsonb", "jsonb"])(db, uid, rows, { dry_run: false, ...opts }),
  shipments: (db, uid, rows, opts = {}) => fn("import_orders_save_shipments", ["jsonb", "jsonb"])(db, uid, rows, { dry_run: false, ...opts }),
  link: fn("import_orders_link", ["jsonb"]),
  piAction: fn("import_orders_pi_action", ["text[]", "text", "jsonb"]),
  saveShipment: fn("import_orders_save_shipment", ["jsonb"]),
  shipmentAction: fn("import_orders_shipment_action", ["text", "text"]),
  shipmentDetail: fn("import_orders_shipment_detail", ["text"]),
  lineShipments: fn("import_orders_order_line_shipments", ["uuid"]),
  nextShipmentId: fn("import_orders_next_shipment_id", []),
  nextBatches: fn("import_orders_next_batches", ["text[]"]),
  undo: fn("import_orders_undo_upload", ["uuid", "boolean"]),
  uploads: fn("import_orders_uploads", ["int"]),
  context: fn("import_orders_context", []),
  orderRows: fn("import_orders_order_rows", ["text", "text[]", "int"]),
  shipmentRows: fn("import_orders_shipment_rows", ["text", "text[]", "int"]),
  tracker: fn("import_orders_tracker", ["date"]),
  needsLinking: fn("import_orders_needs_linking", []),
  legacyCheck: fn("import_orders_legacy_check", []),
  savePi: fn("import_orders_save_pi", ["jsonb"]),
  piDetail: fn("import_orders_pi_detail", ["uuid"]),
  piHistory: fn("import_orders_pi_history", ["uuid"]),
  pis: fn("import_orders_pis", ["text", "text[]", "text", "int"]),
  shipmentList: fn("import_orders_shipments", ["text", "text[]", "int"]),
  piLines: fn("import_orders_pi_lines", ["text[]"]),
  piTracker: fn("import_orders_pi_tracker", []),
  skuMaster: fn("import_orders_sku_master", []),
};

export async function fails(promise) {
  try { await promise; } catch (e) { return e.message; }
  throw new Error("expected the statement to fail, but it succeeded");
}
