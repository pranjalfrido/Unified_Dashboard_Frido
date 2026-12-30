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

export async function freshDb() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUBS);
  await db.exec(sql("scripts/sql/import-orders/001_import_orders_schema.sql"));
  await db.exec(sql("scripts/sql/import-orders/002_import_orders_engine.sql"));
  return db;
}

// Run fn as a signed-in user (role authenticated, auth.uid() = that user); back to the
// superuser afterwards even if fn throws.
export async function as(db, uid, fn) {
  await db.exec(`SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '${uid ?? ""}', false);`);
  try { return await fn(); } finally {
    await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);`);
  }
}

// The three functions the page calls, as a given user.
export const call = {
  save: (db, uid, kind, rows, opts = {}) => as(db, uid, async () => (await db.query(
    "SELECT public.import_orders_save($1, $2::jsonb, $3, $4, $5, $6) AS r",
    [kind, JSON.stringify(rows), opts.source ?? "upload", opts.fileName ?? null, opts.dryRun ?? false, opts.confirmStale ?? false])).rows[0].r),
  search: (db, uid, kind, opts = {}) => as(db, uid, async () => (await db.query(
    "SELECT public.import_orders_search($1, $2::text[], $3, $4) AS r",
    [kind, opts.orderNumbers ?? null, opts.query ?? null, opts.limit ?? 200])).rows[0].r),
  tracker: (db, uid, today) => as(db, uid, async () => (await db.query(
    "SELECT public.import_orders_tracker($1::date) AS r", [today ?? null])).rows[0].r),
};

export async function fails(promise) {
  try { await promise; } catch (e) { return e.message; }
  throw new Error("expected the statement to fail, but it succeeded");
}
