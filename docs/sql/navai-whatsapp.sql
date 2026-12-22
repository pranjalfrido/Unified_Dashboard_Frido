-- NavAI on WhatsApp — allow-list of phone numbers (run once in the Supabase SQL editor, as the project owner).
--
-- One row per WhatsApp number: the Navigator user it belongs to and an on/off switch. The connector never reads this table
-- directly: it calls public.navai_whatsapp_lookup(phone) (SECURITY DEFINER, read-only), which returns that one number's
-- user, active flag, admin flag and dashboard tabs — the same inputs api/pulse.js uses for the dashboard's NavAI. So the
-- connector's own SQL tool (which NavAI's model can use) cannot list the numbers.
-- A number works only when: the row exists, enabled = true, the user's user_profiles.is_active = true, and the user has
-- NavAI (the 'ask' tab, or is one of the two owners — checked in the connector, same as api/pulse.js).
-- Changes take effect on the number's next message (no cache).

create table if not exists public.navai_whatsapp_numbers (
  phone_e164  text primary key check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),   -- E.164, e.g. +919876543210
  user_id     uuid not null references auth.users(id) on delete cascade,      -- the Navigator user (user_profiles.user_id)
  enabled     boolean not null default true,                                    -- false = blocked at once
  note        text,
  added_by    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists navai_whatsapp_numbers_user_idx on public.navai_whatsapp_numbers (user_id);

-- No client access: RLS on with no policies, and no grants to the browser roles. Admins manage rows in the SQL editor
-- (or a later admin page through the service role).
alter table public.navai_whatsapp_numbers enable row level security;
revoke all on table public.navai_whatsapp_numbers from anon, authenticated;

create or replace function public.navai_whatsapp_numbers_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists navai_whatsapp_numbers_touch on public.navai_whatsapp_numbers;
create trigger navai_whatsapp_numbers_touch before update on public.navai_whatsapp_numbers
  for each row execute function public.navai_whatsapp_numbers_touch();

-- The connector's only way in: one number → its person. Returns no row for an unknown number.
create or replace function public.navai_whatsapp_lookup(p_phone text)
returns table (email text, full_name text, enabled boolean, is_active boolean, is_admin boolean, tabs text[])
language sql stable security definer
set search_path = public, pg_temp
as $$
  select lower(p.email)::text,
         p.name::text,
         n.enabled,
         coalesce(p.is_active, false),
         coalesce(p.is_admin, false),
         coalesce(array(select up.tab::text from public.user_permissions up where up.user_id = n.user_id), '{}'::text[])
  from public.navai_whatsapp_numbers n
  join public.user_profiles p on p.user_id = n.user_id
  where n.phone_e164 = p_phone
  limit 1
$$;
revoke all on function public.navai_whatsapp_lookup(text) from public, anon, authenticated;

-- Grant the connector's database login (the user in the connector's SUPABASE_DB_URL) the right to call it.
-- Find that login's role with:   select current_user;   run through the connector's connection, or read the user name
-- from the URL in the Cloud Run env (postgres.<project-ref> → role "postgres").
-- If it is "postgres" (the owner), nothing more is needed. Otherwise replace <connector_role> and run:
-- grant execute on function public.navai_whatsapp_lookup(text) to <connector_role>;

-- ── Everyday use ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- Add a number (by the person's Navigator email):
--   insert into public.navai_whatsapp_numbers (phone_e164, user_id, note, added_by)
--   select '+919876543210', user_id, 'work phone', 'suraj.s@myfrido.com' from public.user_profiles where email = 'name@myfrido.com';
-- Disable a number at once (its next message gets "Not authorised"):
--   update public.navai_whatsapp_numbers set enabled = false where phone_e164 = '+919876543210';
-- Re-enable:   update public.navai_whatsapp_numbers set enabled = true where phone_e164 = '+919876543210';
-- Remove:      delete from public.navai_whatsapp_numbers where phone_e164 = '+919876543210';
-- Check one:   select * from public.navai_whatsapp_lookup('+919876543210');
-- List:        select n.phone_e164, p.email, n.enabled, p.is_active, n.updated_at
--              from public.navai_whatsapp_numbers n join public.user_profiles p using (user_id) order by p.email;
