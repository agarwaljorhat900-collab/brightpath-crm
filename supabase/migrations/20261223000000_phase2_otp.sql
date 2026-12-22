BEGIN;
CREATE TABLE public.password_otps (
  email TEXT PRIMARY KEY,
  code_hash TEXT,
  expires_at TIMESTAMPTZ,
  attempts INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  sent_count INT NOT NULL DEFAULT 0,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.password_otps ENABLE ROW LEVEL SECURITY; -- server only

-- Stores a new code unless locked or already sent 3 times this hour
CREATE FUNCTION public.issue_otp(p_email TEXT, p_hash TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r password_otps%ROWTYPE;
BEGIN
  INSERT INTO password_otps(email) VALUES (p_email) ON CONFLICT DO NOTHING;
  SELECT * INTO r FROM password_otps WHERE email = p_email FOR UPDATE;
  IF r.locked_until > now() THEN RETURN false; END IF;
  IF r.window_start < now() - interval '1 hour' THEN r.sent_count := 0; r.window_start := now(); END IF;
  IF r.sent_count >= 3 THEN RETURN false; END IF;
  UPDATE password_otps SET code_hash = p_hash, expires_at = now() + interval '10 minutes',
    sent_count = r.sent_count + 1, window_start = r.window_start WHERE email = p_email;
  RETURN true;
END $$;

-- Single use; the 5th wrong try locks for 15 minutes. A new code does not reset the count.
CREATE FUNCTION public.consume_otp(p_email TEXT, p_hash TEXT) RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r password_otps%ROWTYPE;
BEGIN
  SELECT * INTO r FROM password_otps WHERE email = p_email FOR UPDATE;
  IF NOT FOUND THEN RETURN 'bad'; END IF;
  IF r.locked_until > now() THEN RETURN 'locked'; END IF;
  IF r.code_hash = p_hash AND r.expires_at > now() THEN
    UPDATE password_otps SET code_hash = NULL, attempts = 0, locked_until = NULL WHERE email = p_email;
    RETURN 'ok';
  END IF;
  IF r.attempts + 1 >= 5 THEN
    UPDATE password_otps SET attempts = 0, code_hash = NULL, locked_until = now() + interval '15 minutes' WHERE email = p_email;
    RETURN 'locked';
  END IF;
  UPDATE password_otps SET attempts = r.attempts + 1 WHERE email = p_email;
  RETURN 'bad';
END $$;
REVOKE EXECUTE ON FUNCTION public.issue_otp(TEXT,TEXT), public.consume_otp(TEXT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_otp(TEXT,TEXT), public.consume_otp(TEXT,TEXT) TO service_role;
COMMIT;
