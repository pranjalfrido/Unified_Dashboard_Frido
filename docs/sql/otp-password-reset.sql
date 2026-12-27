-- OTP-based self-serve "Forgot password" flow. Run once in the Supabase SQL editor. Safe to re-run.
-- Only the service role (api/auth-admin.js, via SUPABASE_SECRET_KEY) ever touches this table — no browser
-- access, so RLS stays default-deny (no policies needed, but enabled for defense in depth).

CREATE TABLE IF NOT EXISTS public.password_reset_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  otp_hash text NOT NULL,       -- sha256(otp + email), never store the plain OTP
  expires_at timestamptz NOT NULL,
  attempts int NOT NULL DEFAULT 0,   -- failed verify attempts against this row
  used boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_reset_otps_email_idx ON public.password_reset_otps (email, created_at DESC);

ALTER TABLE public.password_reset_otps ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role (which bypasses RLS) can read/write this table.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.password_reset_otps TO service_role;

-- Housekeeping: old rows (expired/used) can be purged periodically; not required for correctness since
-- every lookup filters on used = false AND expires_at > now().
-- DELETE FROM public.password_reset_otps WHERE expires_at < now() - interval '1 day';
