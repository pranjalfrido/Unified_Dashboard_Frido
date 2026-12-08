-- push-migration-v2.sql
-- Run this in Supabase SQL Editor (Dashboard → SQL Editor → New query).
-- Adds the afternoon slot to push_send_log, afternoon_time column to push_config,
-- and afternoon preference to notification_prefs.

-- ── 1. push_send_log: add 'afternoon' to slot constraint ─────────────────────
-- Drop existing check constraint (name may vary — find it first if this fails)
ALTER TABLE push_send_log
  DROP CONSTRAINT IF EXISTS push_send_log_slot_check;

ALTER TABLE push_send_log
  ADD CONSTRAINT push_send_log_slot_check
  CHECK (slot IN ('morning', 'afternoon', 'evening'));

-- ── 2. push_config: add afternoon_time column ────────────────────────────────
ALTER TABLE push_config
  ADD COLUMN IF NOT EXISTS afternoon_time text NOT NULL DEFAULT '14:00';

-- Update the existing singleton row
UPDATE push_config SET afternoon_time = '14:00' WHERE id = 1;

-- ── 3. notification_prefs: add afternoon column ──────────────────────────────
ALTER TABLE notification_prefs
  ADD COLUMN IF NOT EXISTS afternoon boolean NOT NULL DEFAULT true;
