-- DRAFT, NOT APPLIED (written 3 Dec 2026). Stop anonymous (not logged-in) access to the three purchase ledgers.
-- Review, then run in the Supabase SQL editor (it runs as postgres) at a quiet time. Nothing here deletes data.
--
-- What is open today (read-only check of pg_policies / grants, 3 Dec 2026):
--   1. Policies "Anon can read purchase_ledger_domestic / _import / _packaging" (FOR SELECT TO anon USING (true)),
--      plus a table-level SELECT grant to anon: anyone holding the public anon key can read every purchase line.
--   2. replace_voucher_lines_domestic / _import / _packaging are SECURITY DEFINER (owner postgres, so they bypass RLS)
--      and EXECUTE is granted to anon (through PUBLIC). The anon key is in the public uploader pages
--      (public/purchase-parser-*.html), so anyone could delete and re-insert ledger lines without logging in.
--
-- Who still works after this (checked in the code, 3 Dec 2026):
--   * Product Cost Analysis (/api/product-cost) reads the ledgers with the caller's own login (authenticated role):
--     the "Authenticated users can read purchase_ledger_*" SELECT policies and the authenticated SELECT grant stay.
--   * The uploader pages (/purchase-parser-*.html, shown in an iframe inside the logged-in dashboard) only call the
--     three RPCs. Their Supabase client uses the same project URL as the dashboard, so it picks up the dashboard's
--     stored session (same origin, same localStorage key sb-dkvxaekxyqjjxcjoidqz-auth-token) and calls them as
--     authenticated. The RPCs keep EXECUTE for authenticated; being SECURITY DEFINER they are not affected by RLS.
--   * Nothing else in the repo reads these tables (grep of api/, src/, scripts/, frido-data-connector/, public/):
--     no sync job, no NavAI tool. service_role has no SELECT grant on them today, so no server job reads them.
--   * Opening an uploader page directly in a browser without being logged in to the dashboard stops working
--     (intended): "Save to Supabase" then fails with "permission denied for function ...".

begin;

-- 1. No anonymous reads.
drop policy if exists "Anon can read purchase_ledger_domestic"  on public.purchase_ledger_domestic;
drop policy if exists "Anon can read purchase_ledger_import"    on public.purchase_ledger_import;
drop policy if exists "Anon can read purchase_ledger_packaging" on public.purchase_ledger_packaging;
revoke select on public.purchase_ledger_domestic, public.purchase_ledger_import, public.purchase_ledger_packaging from anon;

-- RLS stays on, with the existing authenticated-only policies (unchanged):
--   "Authenticated users can read purchase_ledger_*"  FOR SELECT USING (auth.role() = 'authenticated')
--   "Authenticated users can write purchase_ledger_*" FOR ALL    USING (auth.role() = 'authenticated')
alter table public.purchase_ledger_domestic  enable row level security;
alter table public.purchase_ledger_import    enable row level security;
alter table public.purchase_ledger_packaging enable row level security;

-- 2. The upload RPCs only for logged-in users (EXECUTE comes from PUBLIC by default, so revoke from PUBLIC too).
revoke execute on function public.replace_voucher_lines_domestic(date, text, text, jsonb)        from public, anon;
revoke execute on function public.replace_voucher_lines_import(date, text, text, text, jsonb)    from public, anon;
revoke execute on function public.replace_voucher_lines_packaging(date, text, text, jsonb)       from public, anon;
grant  execute on function public.replace_voucher_lines_domestic(date, text, text, jsonb)        to authenticated;
grant  execute on function public.replace_voucher_lines_import(date, text, text, text, jsonb)    to authenticated;
grant  execute on function public.replace_voucher_lines_packaging(date, text, text, jsonb)       to authenticated;

commit;

-- ── Check afterwards (read-only) ─────────────────────────────────────────────────────────────────────────────────
-- Expect: no anon policy, anon_select = false, anon_exec = false, auth_select = true, auth_exec = true.
select tablename, policyname, cmd, roles from pg_policies
 where schemaname = 'public' and tablename like 'purchase_ledger_%' order by 1, 2;
select c.relname,
       has_table_privilege('anon', c.oid, 'SELECT')          as anon_select,
       has_table_privilege('authenticated', c.oid, 'SELECT') as auth_select
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relname like 'purchase_ledger_%';
select p.proname,
       has_function_privilege('anon', p.oid, 'EXECUTE')          as anon_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname like 'replace_voucher_lines_%';
-- Then, in the app: open P&L → Product Cost Analysis (all three tabs load), and upload one small Tally export on each
-- of the three Purchase Ledger uploader tabs while logged in ("Saved" with no error).

-- ── Undo (puts today's state back) ───────────────────────────────────────────────────────────────────────────────
-- begin;
-- create policy "Anon can read purchase_ledger_domestic"  on public.purchase_ledger_domestic  for select to anon using (true);
-- create policy "Anon can read purchase_ledger_import"    on public.purchase_ledger_import    for select to anon using (true);
-- create policy "Anon can read purchase_ledger_packaging" on public.purchase_ledger_packaging for select to anon using (true);
-- grant select on public.purchase_ledger_domestic, public.purchase_ledger_import, public.purchase_ledger_packaging to anon;
-- grant execute on function public.replace_voucher_lines_domestic(date, text, text, jsonb)     to public;
-- grant execute on function public.replace_voucher_lines_import(date, text, text, text, jsonb) to public;
-- grant execute on function public.replace_voucher_lines_packaging(date, text, text, jsonb)    to public;
-- commit;
