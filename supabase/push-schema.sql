-- Push notification tables for Frido Navigator.
-- Run this in the Supabase SQL editor (Dashboard → SQL Editor → New query).
-- All three tables use Row Level Security with no public policies:
-- only the service-role key (server code) can read or write them.

-- ── 1. Push subscriptions (one row per browser/device) ───────────────────────
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint      text NOT NULL UNIQUE,
  p256dh        text NOT NULL,
  auth          text NOT NULL,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_success_at timestamptz
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx ON push_subscriptions(user_id);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
-- No public policies: only service-role key (server) can access.

-- ── 2. Per-user notification preferences ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS notification_prefs (
  user_id        uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled        boolean NOT NULL DEFAULT true,
  morning        boolean NOT NULL DEFAULT true,
  evening        boolean NOT NULL DEFAULT true,
  logistics      boolean NOT NULL DEFAULT true,
  sales_returns  boolean NOT NULL DEFAULT true,
  inventory      boolean NOT NULL DEFAULT true,
  targets        boolean NOT NULL DEFAULT false,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notification_prefs ENABLE ROW LEVEL SECURITY;

-- ── 3. Send log (deduplication: never send same slot twice per user per day) ──
CREATE TABLE IF NOT EXISTS push_send_log (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slot         text NOT NULL CHECK (slot IN ('morning', 'evening')),
  sent_date    date NOT NULL,       -- IST date (YYYY-MM-DD)
  alert_keys   jsonb NOT NULL DEFAULT '[]',
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, slot, sent_date)
);

CREATE INDEX IF NOT EXISTS push_send_log_user_date_idx ON push_send_log(user_id, sent_date);

ALTER TABLE push_send_log ENABLE ROW LEVEL SECURITY;

-- ── 4. Push config (singleton row: schedule times, paused state) ──────────────
CREATE TABLE IF NOT EXISTS push_config (
  id            int PRIMARY KEY DEFAULT 1 CHECK (id = 1),  -- singleton
  morning_time  text NOT NULL DEFAULT '10:00',  -- IST HH:MM
  evening_time  text NOT NULL DEFAULT '18:00',  -- IST HH:MM
  paused        boolean NOT NULL DEFAULT false,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE push_config ENABLE ROW LEVEL SECURITY;

-- Seed the singleton row if not present
INSERT INTO push_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
