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

-- Atomic "check code, else count the attempt" (fixes a TOCTOU race: without this, two concurrent guesses
-- can both read attempts < 5 before either write lands, so more than 5 real guesses get through). One round
-- trip, one UPDATE, done under the row's own lock -- the increment and the re-check of the cap both happen
-- inside the same statement, so no interleaving between two concurrent calls is possible.
CREATE OR REPLACE FUNCTION public.check_password_reset_otp(p_email text, p_otp_hash text, p_max_attempts int)
RETURNS TABLE (out_id uuid, ok boolean, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.password_reset_otps%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.password_reset_otps
    WHERE email = p_email AND used = false
    ORDER BY created_at DESC LIMIT 1
    FOR UPDATE; -- locks this row until the transaction ends, so a concurrent call waits instead of racing

  IF r.id IS NULL OR r.expires_at < now() THEN
    RETURN QUERY SELECT NULL::uuid, false, 'expired';
    RETURN;
  END IF;
  IF r.attempts >= p_max_attempts THEN
    RETURN QUERY SELECT r.id, false, 'locked';
    RETURN;
  END IF;
  IF r.otp_hash = p_otp_hash THEN
    RETURN QUERY SELECT r.id, true, 'ok';
    RETURN;
  END IF;
  UPDATE public.password_reset_otps SET attempts = attempts + 1 WHERE public.password_reset_otps.id = r.id;
  RETURN QUERY SELECT r.id, false, 'wrong';
END;
$$;

REVOKE ALL ON FUNCTION public.check_password_reset_otp(text, text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_password_reset_otp(text, text, int) TO service_role;
