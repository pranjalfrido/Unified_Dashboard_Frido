-- Demand planning > Marketing plan (30 Dec 2026, revised 30 Dec). NOT APPLIED. Run once in the Supabase SQL editor (runs as postgres) ONLY after Suraj has reviewed it.
-- Until then the plan lives in the browser session and in CSV import/export.
-- Creates two tables, three functions and two triggers. Nothing existing is changed or deleted.
--   read  : anyone holding 'inventory:demand' or 'inventory:demand:marketing' (and admins)
--   write : only 'inventory:demand:marketing' (and admins)
--   updated_by / updated_at are always set by the database (nobody can write another person's name or time)
--   every insert / update / delete is copied to marketing_push_plan_log (read-only for users, written only by the trigger)
-- Reads of user_permissions inside the policies go through SECURITY DEFINER helpers (the table itself is not opened to the browser).

begin;

create table if not exists public.marketing_push_plan (
  sku         text        not null,
  month       text        not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),   -- planning month, 'YYYY-MM'
  push        boolean     not null default false,
  ad_spend    numeric     check (ad_spend is null or ad_spend >= 0),            -- planned ad spend for the month (₹), optional
  uplift      numeric     check (uplift is null or (uplift >= 1 and uplift <= 10)),  -- expected uplift multiplier, optional (empty = measured / estimated)
  note        text,
  updated_by  uuid        default auth.uid() references auth.users(id),
  updated_at  timestamptz not null default now(),
  primary key (sku, month)
);
create index if not exists marketing_push_plan_month_idx on public.marketing_push_plan (month);

-- history: one row per change (insert / update / delete) with who and when
create table if not exists public.marketing_push_plan_log (
  log_id      bigint generated always as identity primary key,
  sku         text        not null,
  month       text        not null,
  push        boolean,
  ad_spend    numeric,
  uplift      numeric,
  note        text,
  updated_by  uuid,
  updated_at  timestamptz,
  action      text        not null check (action in ('insert', 'update', 'delete')),
  changed_at  timestamptz not null default now()
);
create index if not exists marketing_push_plan_log_key_idx on public.marketing_push_plan_log (sku, month, changed_at desc);

-- helper: does the signed-in user hold one of these permission keys (admins always)?
create or replace function public.dp_has_key(keys text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin and is_active from public.user_profiles where user_id = auth.uid()), false)
      or exists (select 1 from public.user_permissions p
                 join public.user_profiles u on u.user_id = p.user_id and u.is_active
                 where p.user_id = auth.uid() and p.tab = any(keys));
$$;
revoke all on function public.dp_has_key(text[]) from public, anon;
grant execute on function public.dp_has_key(text[]) to authenticated;

-- BEFORE trigger: the database decides who and when. Whatever the client sends for updated_by / updated_at is ignored.
-- (auth.uid() is null for service_role / SQL-editor writes: updated_by is then null, meaning "not a signed-in user".)
create or replace function public.mpp_stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end;
$$;

-- AFTER trigger: copy every change into the log (SECURITY DEFINER so users never need write access to the log table)
create or replace function public.mpp_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.marketing_push_plan_log (sku, month, push, ad_spend, uplift, note, updated_by, updated_at, action)
    values (old.sku, old.month, old.push, old.ad_spend, old.uplift, old.note, auth.uid(), now(), 'delete');
    return old;
  end if;
  insert into public.marketing_push_plan_log (sku, month, push, ad_spend, uplift, note, updated_by, updated_at, action)
  values (new.sku, new.month, new.push, new.ad_spend, new.uplift, new.note, new.updated_by, new.updated_at, lower(tg_op));
  return new;
end;
$$;
revoke all on function public.mpp_log() from public, anon, authenticated;

drop trigger if exists mpp_stamp_trg on public.marketing_push_plan;
create trigger mpp_stamp_trg before insert or update on public.marketing_push_plan
  for each row execute function public.mpp_stamp();
drop trigger if exists mpp_log_trg on public.marketing_push_plan;
create trigger mpp_log_trg after insert or update or delete on public.marketing_push_plan
  for each row execute function public.mpp_log();

alter table public.marketing_push_plan enable row level security;
alter table public.marketing_push_plan_log enable row level security;
revoke all on public.marketing_push_plan, public.marketing_push_plan_log from anon;
grant select, insert, update, delete on public.marketing_push_plan to authenticated, service_role;
-- the log: users can only read; rows are written by the trigger (security definer), never from the browser
revoke all on public.marketing_push_plan_log from authenticated;
grant select on public.marketing_push_plan_log to authenticated;
grant select, insert on public.marketing_push_plan_log to service_role;

drop policy if exists mpp_read   on public.marketing_push_plan;
drop policy if exists mpp_insert on public.marketing_push_plan;
drop policy if exists mpp_update on public.marketing_push_plan;
drop policy if exists mpp_delete on public.marketing_push_plan;
drop policy if exists mppl_read  on public.marketing_push_plan_log;

create policy mpp_read   on public.marketing_push_plan for select to authenticated
  using (public.dp_has_key(array['inventory:demand', 'inventory:demand:marketing']));
create policy mpp_insert on public.marketing_push_plan for insert to authenticated
  with check (public.dp_has_key(array['inventory:demand:marketing']));
create policy mpp_update on public.marketing_push_plan for update to authenticated
  using (public.dp_has_key(array['inventory:demand:marketing']))
  with check (public.dp_has_key(array['inventory:demand:marketing']));
create policy mpp_delete on public.marketing_push_plan for delete to authenticated
  using (public.dp_has_key(array['inventory:demand:marketing']));
-- same readers as the plan; no insert / update / delete policy exists for the log, so the browser cannot write it
create policy mppl_read  on public.marketing_push_plan_log for select to authenticated
  using (public.dp_has_key(array['inventory:demand', 'inventory:demand:marketing']));

commit;

-- Verify after applying (as a user with only inventory:demand: select works, insert fails; with the marketing key: both work):
--   select count(*) from public.marketing_push_plan;
--   insert into public.marketing_push_plan (sku, month, push, updated_by) values ('TEST', '2027-01', true, '00000000-0000-0000-0000-000000000000');  -- updated_by is overwritten with your own id
--   select * from public.marketing_push_plan_log order by changed_at desc limit 5;
-- Rollback (if ever needed):
--   drop table public.marketing_push_plan_log; drop table public.marketing_push_plan;
--   drop function public.mpp_log(); drop function public.mpp_stamp(); drop function public.dp_has_key(text[]);
