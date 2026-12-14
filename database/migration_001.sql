-- Run once in Supabase SQL Editor AFTER the backend uses the service_role key
ALTER TABLE students ADD COLUMN IF NOT EXISTS active_session_id TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS failed_login_attempts INT NOT NULL DEFAULT 0;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS pickup_time VARCHAR(10) NOT NULL DEFAULT '10:00 AM';

-- Only the backend (service_role) may touch the tables
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS students_select_own ON students;
DROP POLICY IF EXISTS appointments_select_own ON appointments;
DROP POLICY IF EXISTS appointments_insert_own ON appointments;

-- Atomically use one login attempt; returns NULL when locked
CREATE OR REPLACE FUNCTION claim_login_attempt(p_student TEXT) RETURNS INT
LANGUAGE sql SET search_path = public, pg_temp AS $$
  UPDATE students SET failed_login_attempts = failed_login_attempts + 1
  WHERE student_number = p_student AND failed_login_attempts < 3
  RETURNING failed_login_attempts;
$$;

-- 10 active bookings per day, safe against simultaneous requests
CREATE OR REPLACE FUNCTION enforce_daily_limit() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status <> 'Cancelled' THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.pickup_date::text));
    IF (SELECT count(*) FROM appointments
        WHERE pickup_date = NEW.pickup_date AND status <> 'Cancelled' AND id <> NEW.id) >= 10 THEN
      RAISE EXCEPTION 'DAY_FULL';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS appointments_daily_limit ON appointments;
CREATE TRIGGER appointments_daily_limit BEFORE INSERT OR UPDATE OF pickup_date, status
ON appointments FOR EACH ROW EXECUTE FUNCTION enforce_daily_limit();

-- Restrict the login RPC and grant only the API operations needed on a fresh project.
REVOKE EXECUTE ON FUNCTION public.claim_login_attempt(text) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION public.claim_login_attempt(text) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE EXECUTE ON FUNCTION public.claim_login_attempt(text) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, UPDATE ON public.students TO service_role;
    GRANT SELECT, INSERT, UPDATE ON public.appointments TO service_role;
    GRANT EXECUTE ON FUNCTION public.claim_login_attempt(text) TO service_role;
  END IF;
END $$;
