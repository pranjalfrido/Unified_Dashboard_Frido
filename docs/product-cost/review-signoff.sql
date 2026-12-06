-- Product Cost → Review & sign-off (6 Dec 2026). Run once in the Supabase SQL editor (runs as postgres) after the PR is
-- approved. Creates three tables; nothing existing is changed or deleted. RLS is on with NO policies: the browser can't
-- read or write them; only /api/product-cost (service role, after checking admin / 'pnl:product-cost:review') does.

begin;

-- Exclusions of a purchase line and rate overrides (product or packaging SKU). Never deleted: "Undo" sets removed_*.
create table if not exists public.pc_review_adjustments (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('exclude_line', 'override_rate')),
  ledger           text check (ledger in ('domestic', 'packaging')),          -- exclude_line
  line_key         text,                                                     -- exclude_line: ledger|date|voucher|name|qty|value
  line_info        jsonb,                                                    -- exclude_line: date, voucher, name, vendor, qty, value (display)
  sku              text,                                                     -- SKU the adjustment is for
  sku_kind         text check (sku_kind in ('product', 'packaging')),
  rate             numeric,                                                  -- override_rate: ₹ per unit
  from_month       text check (from_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),      -- override_rate
  to_month         text check (to_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),        -- override_rate; null = until the next purchase
  reason           text not null check (length(trim(reason)) >= 3),
  created_by       uuid references auth.users(id),
  created_by_email text,
  created_at       timestamptz not null default now(),
  removed_at       timestamptz,
  removed_by       uuid references auth.users(id),
  removed_by_email text,
  removed_reason   text,
  check ((kind = 'exclude_line' and ledger is not null and line_key is not null)
      or (kind = 'override_rate' and rate > 0 and from_month is not null and sku is not null and sku_kind is not null))
);
create index if not exists pc_review_adjustments_active_idx on public.pc_review_adjustments (kind) where removed_at is null;

-- Approved SKU-months (COGS at the time of approval: a later change sends the SKU back to review).
create table if not exists public.pc_review_approvals (
  month             text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  sku               text not null,
  cogs              numeric,
  source            text,
  note              text,
  reviewed_by       uuid references auth.users(id),
  reviewed_by_email text,
  reviewed_at       timestamptz not null default now(),
  primary key (month, sku)
);

-- Month sign-offs with a COGS snapshot per source ({ overall: { SKU: cogs }, domestic: {...}, import: {...} }).
create table if not exists public.pc_review_signoffs (
  id                uuid primary key default gen_random_uuid(),
  month             text not null check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  status            text not null default 'signed' check (status in ('signed', 'reopened')),
  open_items        integer not null default 0,
  note              text,                                                    -- required when signed with open items
  snapshot          jsonb not null,
  signed_by         uuid references auth.users(id),
  signed_by_email   text,
  signed_at         timestamptz not null default now(),
  reopened_at       timestamptz,
  reopened_by       uuid references auth.users(id),
  reopened_by_email text,
  reopen_reason     text
);
create unique index if not exists pc_review_signoffs_one_signed on public.pc_review_signoffs (month) where status = 'signed';

alter table public.pc_review_adjustments enable row level security;
alter table public.pc_review_approvals   enable row level security;
alter table public.pc_review_signoffs    enable row level security;
revoke all on public.pc_review_adjustments, public.pc_review_approvals, public.pc_review_signoffs from anon, authenticated;
grant select, insert, update, delete on public.pc_review_adjustments, public.pc_review_approvals, public.pc_review_signoffs to service_role;

commit;

-- Check afterwards (read-only): three tables, RLS on, no policies, service_role can write.
select c.relname, c.relrowsecurity as rls, has_table_privilege('service_role', c.oid, 'INSERT') as service_insert,
       has_table_privilege('authenticated', c.oid, 'SELECT') as auth_select
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relname like 'pc_review_%';
