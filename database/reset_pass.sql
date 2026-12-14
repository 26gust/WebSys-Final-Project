-- Operator-only recovery for one verified account. Run after migration_001.sql.
-- Replace both placeholders. Use a fresh bcrypt hash, never a plaintext password.
DO $$
DECLARE
    target_student text := 'REPLACE_STUDENT_NUMBER';
    new_hash text := 'REPLACE_BCRYPT_HASH';
BEGIN
    IF target_student LIKE 'REPLACE%' OR new_hash !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' THEN
        RAISE EXCEPTION 'Supply a student number and a valid bcrypt hash';
    END IF;
    UPDATE public.students
       SET password = new_hash, failed_login_attempts = 0, active_session_id = NULL
     WHERE student_number = target_student;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No matching account';
    END IF;
END $$;
