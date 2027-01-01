-- NavAI personal preferences (#30) — PROPOSED, NOT APPLIED (31 Dec 2026). Apply only with Suraj's go.
-- Read by the connector (lib/prefs.js, NAVAI_PREFS=1) with its read-only role; written by a dedicated writer
-- (service_role only) that is wired only after this table exists. One row per Navigator user (email, lower case).
create table if not exists public.navai_user_prefs (
  email          text primary key check (email = lower(email)),
  channel        text check (channel in ('d2c','amazon','flipkart','myntra','blinkit','zepto','instamart','all')),
  language       text check (language in ('english','hinglish')),
  answer_length  text check (answer_length in ('short','full')),
  updated_at     timestamptz not null default now()
);
alter table public.navai_user_prefs enable row level security;
-- no policies for anon / authenticated: only service_role (bypasses RLS) and the connector's read role below
revoke all on public.navai_user_prefs from anon, authenticated;
grant select, insert, update, delete on public.navai_user_prefs to service_role;
-- the connector's read-only Postgres role (replace <connector_read_role> with the role in its connection string):
-- grant select on public.navai_user_prefs to <connector_read_role>;
