-- Demand planning > Marketing plan (30 Dec 2026). NOT APPLIED. Run once in the Supabase SQL editor (runs as postgres) ONLY after Suraj approves.
-- Until then the plan lives in the browser session and in CSV import/export.
-- Creates one table + two helper functions. Nothing existing is changed or deleted.
--   read  : anyone holding 'inventory:demand' or 'inventory:demand:marketing' (and admins)
--   write : only 'inventory:demand:marketing' (and admins)
-- Reads of user_permissions inside the policies go through SECURITY DEFINER helpers (the table itself is not opened to the browser).

begin;

create table if not exists public.marketing_push_plan (
  sku         text        not null,
  month       text        not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),   -- planning month, 'YYYY-MM'
  push        boolean     not null default false,
  ad_spend    numeric     check (ad_spend is null or ad_spend >= 0),            -- planned ad spend for the month (₹), optional
  uplift      numeric     check (uplift is null or (uplift >= 1 and uplift <= 10)),  -- expected uplift multiplier, optional (empty = measured / estimated)
  note        text,
  updated_by  uuid        references auth.users(id),
  updated_at  timestamptz not null default now(),
  primary key (sku, month)
);
create index if not exists marketing_push_plan_month_idx on public.marketing_push_plan (month);

-- helpers: does the signed-in user hold one of these permission keys (admins always)?
create or replace function public.dp_has_key(keys text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin and is_active from public.user_profiles where user_id = auth.uid()), false)
      or exists (select 1 from public.user_permissions p
                 join public.user_profiles u on u.user_id = p.user_id and u.is_active
                 where p.user_id = auth.uid() and p.tab = any(keys));
$$;
revoke all on function public.dp_has_key(text[]) from public, anon;
grant execute on function public.dp_has_key(text[]) to authenticated;

alter table public.marketing_push_plan enable row level security;
revoke all on public.marketing_push_plan from anon;
grant select, insert, update, delete on public.marketing_push_plan to authenticated, service_role;

drop policy if exists mpp_read   on public.marketing_push_plan;
drop policy if exists mpp_insert on public.marketing_push_plan;
drop policy if exists mpp_update on public.marketing_push_plan;
drop policy if exists mpp_delete on public.marketing_push_plan;

create policy mpp_read   on public.marketing_push_plan for select to authenticated
  using (public.dp_has_key(array['inventory:demand', 'inventory:demand:marketing']));
create policy mpp_insert on public.marketing_push_plan for insert to authenticated
  with check (public.dp_has_key(array['inventory:demand:marketing']));
create policy mpp_update on public.marketing_push_plan for update to authenticated
  using (public.dp_has_key(array['inventory:demand:marketing']))
  with check (public.dp_has_key(array['inventory:demand:marketing']));
create policy mpp_delete on public.marketing_push_plan for delete to authenticated
  using (public.dp_has_key(array['inventory:demand:marketing']));

commit;

-- Verify after applying (as a user with only inventory:demand: select works, insert fails; with the marketing key: both work):
--   select count(*) from public.marketing_push_plan;
-- Rollback (if ever needed):  drop table public.marketing_push_plan; drop function public.dp_has_key(text[]);
