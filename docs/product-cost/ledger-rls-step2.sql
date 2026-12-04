-- DRAFT, NOT APPLIED (written 4 Dec 2026). Step 2 for the three purchase ledgers: only admins and holders of a
-- Product Cost key ('pnl:product-cost:*', or the old single 'pnl:product-cost') can READ them. Writes and the uploader
-- RPCs are unchanged. Review, then run in the Supabase SQL editor (runs as postgres) at a quiet time. No data is deleted.
--
-- Today (read-only check of pg_policies / grants, 4 Dec 2026):
--   * purchase_ledger_domestic / _import / _packaging have RLS on, and two permissive policies each (roles: public):
--       "Authenticated users can read purchase_ledger_*"   FOR SELECT  USING (auth.role() = 'authenticated')
--       "Authenticated users can write purchase_ledger_*"  FOR ALL     USING (…authenticated) WITH CHECK (…authenticated)
--     => every logged-in user can read every purchase line through the Supabase API, whatever page access they have.
--     NOTE: the FOR ALL write policy also allows SELECT (FOR ALL covers every command), so dropping the read policy
--     alone would change nothing. This script therefore splits the write policy into INSERT / UPDATE / DELETE with
--     the same condition: write rights stay exactly as they are; only SELECT is narrowed.
--   * The anon read policies are already gone and anon has no SELECT grant (step 1's read part holds). Step 1's RPC
--     part (revoke anon EXECUTE on replace_voucher_lines_*) is still in docs/product-cost/ledger-rls.sql; this file
--     does not touch the RPCs.
--   * replace_voucher_lines_domestic / _import / _packaging are SECURITY DEFINER, owner postgres: they bypass RLS, so
--     the uploader pages keep working for whoever can call them today (unchanged).
--   * service_role has no SELECT grant on the ledgers; no job reads them. /api/product-cost reads them with the
--     caller's own login, so after this an admin or a Product Cost key holder still gets every row, anyone else none.
--
-- Who reads after this: active admins (user_profiles.is_admin and is_active), and active users holding any
-- 'pnl:product-cost…' row in user_permissions. Checked against production on 4 Dec 2026: 3 admins, nobody holds a
-- Product Cost key, so today only the 3 admins can read.

begin;

-- 1. Who may read: a SECURITY DEFINER helper (reads user_profiles / user_permissions as its owner, so it does not
--    depend on those tables' own RLS), fixed search_path, callable by logged-in users only.
create or replace function public.can_read_purchase_ledgers()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.user_profiles p
     where p.user_id = auth.uid() and p.is_active is true
       and (p.is_admin is true
            or exists (select 1 from public.user_permissions u
                        where u.user_id = p.user_id and u.tab like 'pnl:product-cost%'))
  )
$$;
revoke all on function public.can_read_purchase_ledgers() from public, anon;
grant execute on function public.can_read_purchase_ledgers() to authenticated;

-- 2. Reads: replace "any logged-in user" with the helper.
drop policy if exists "Authenticated users can read purchase_ledger_domestic"  on public.purchase_ledger_domestic;
drop policy if exists "Authenticated users can read purchase_ledger_import"    on public.purchase_ledger_import;
drop policy if exists "Authenticated users can read purchase_ledger_packaging" on public.purchase_ledger_packaging;
create policy "Product Cost readers can read purchase_ledger_domestic"  on public.purchase_ledger_domestic  for select to authenticated using (public.can_read_purchase_ledgers());
create policy "Product Cost readers can read purchase_ledger_import"    on public.purchase_ledger_import    for select to authenticated using (public.can_read_purchase_ledgers());
create policy "Product Cost readers can read purchase_ledger_packaging" on public.purchase_ledger_packaging for select to authenticated using (public.can_read_purchase_ledgers());

-- 3. Writes: same rights as today, but no longer FOR ALL (which would keep SELECT open to every logged-in user).
drop policy if exists "Authenticated users can write purchase_ledger_domestic"  on public.purchase_ledger_domestic;
drop policy if exists "Authenticated users can write purchase_ledger_import"    on public.purchase_ledger_import;
drop policy if exists "Authenticated users can write purchase_ledger_packaging" on public.purchase_ledger_packaging;
create policy "Authenticated users can insert purchase_ledger_domestic"  on public.purchase_ledger_domestic  for insert with check (auth.role() = 'authenticated');
create policy "Authenticated users can update purchase_ledger_domestic"  on public.purchase_ledger_domestic  for update using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "Authenticated users can delete purchase_ledger_domestic"  on public.purchase_ledger_domestic  for delete using (auth.role() = 'authenticated');
create policy "Authenticated users can insert purchase_ledger_import"    on public.purchase_ledger_import    for insert with check (auth.role() = 'authenticated');
create policy "Authenticated users can update purchase_ledger_import"    on public.purchase_ledger_import    for update using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "Authenticated users can delete purchase_ledger_import"    on public.purchase_ledger_import    for delete using (auth.role() = 'authenticated');
create policy "Authenticated users can insert purchase_ledger_packaging" on public.purchase_ledger_packaging for insert with check (auth.role() = 'authenticated');
create policy "Authenticated users can update purchase_ledger_packaging" on public.purchase_ledger_packaging for update using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy "Authenticated users can delete purchase_ledger_packaging" on public.purchase_ledger_packaging for delete using (auth.role() = 'authenticated');
-- (An UPDATE / DELETE with a WHERE needs to see the rows first, so for a direct table write a non-reader now changes
--  0 rows. Nothing in the app writes to these tables directly: the uploaders only call the SECURITY DEFINER RPCs.)

commit;

-- ── Checks afterwards (read-only) ─────────────────────────────────────────────────────────────────────────────────
-- a) Policies: per table one SELECT policy using can_read_purchase_ledgers(), plus INSERT / UPDATE / DELETE; no FOR ALL.
select tablename, policyname, cmd, roles, qual, with_check from pg_policies
 where schemaname = 'public' and tablename like 'purchase_ledger_%' order by 1, 3, 2;
-- b) Who the helper lets read (expect: the active admins, plus anyone holding a pnl:product-cost key; 3 admins today).
select p.name, p.is_admin,
       (p.is_active and (p.is_admin or exists (select 1 from public.user_permissions u where u.user_id = p.user_id and u.tab like 'pnl:product-cost%'))) as can_read
  from public.user_profiles p order by can_read desc, p.name;
-- c) The RPCs are untouched (SECURITY DEFINER, owner postgres).
select p.proname, p.prosecdef, r.rolname as owner from pg_proc p join pg_roles r on r.oid = p.proowner
 where p.pronamespace = 'public'::regnamespace and p.proname like 'replace_voucher_lines_%';
-- d) In the app: as an admin, P&L → Product Cost Analysis loads all three tabs with data, and one small upload on each
--    Purchase Ledger uploader still says "Saved". As a member without a Product Cost key, a direct Supabase read
--    (select * from purchase_ledger_domestic limit 1) returns 0 rows.

-- ── Undo (puts today's state back exactly) ───────────────────────────────────────────────────────────────────────
-- begin;
-- drop policy if exists "Product Cost readers can read purchase_ledger_domestic"  on public.purchase_ledger_domestic;
-- drop policy if exists "Product Cost readers can read purchase_ledger_import"    on public.purchase_ledger_import;
-- drop policy if exists "Product Cost readers can read purchase_ledger_packaging" on public.purchase_ledger_packaging;
-- drop policy if exists "Authenticated users can insert purchase_ledger_domestic"  on public.purchase_ledger_domestic;
-- drop policy if exists "Authenticated users can update purchase_ledger_domestic"  on public.purchase_ledger_domestic;
-- drop policy if exists "Authenticated users can delete purchase_ledger_domestic"  on public.purchase_ledger_domestic;
-- drop policy if exists "Authenticated users can insert purchase_ledger_import"    on public.purchase_ledger_import;
-- drop policy if exists "Authenticated users can update purchase_ledger_import"    on public.purchase_ledger_import;
-- drop policy if exists "Authenticated users can delete purchase_ledger_import"    on public.purchase_ledger_import;
-- drop policy if exists "Authenticated users can insert purchase_ledger_packaging" on public.purchase_ledger_packaging;
-- drop policy if exists "Authenticated users can update purchase_ledger_packaging" on public.purchase_ledger_packaging;
-- drop policy if exists "Authenticated users can delete purchase_ledger_packaging" on public.purchase_ledger_packaging;
-- create policy "Authenticated users can read purchase_ledger_domestic"   on public.purchase_ledger_domestic  for select using (auth.role() = 'authenticated');
-- create policy "Authenticated users can read purchase_ledger_import"     on public.purchase_ledger_import    for select using (auth.role() = 'authenticated');
-- create policy "Authenticated users can read purchase_ledger_packaging"  on public.purchase_ledger_packaging for select using (auth.role() = 'authenticated');
-- create policy "Authenticated users can write purchase_ledger_domestic"  on public.purchase_ledger_domestic  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
-- create policy "Authenticated users can write purchase_ledger_import"    on public.purchase_ledger_import    for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
-- create policy "Authenticated users can write purchase_ledger_packaging" on public.purchase_ledger_packaging for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
-- drop function if exists public.can_read_purchase_ledgers();
-- commit;
