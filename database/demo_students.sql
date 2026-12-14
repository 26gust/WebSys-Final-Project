-- Optional synthetic accounts for an isolated demo only.
-- Replace each placeholder with a bcrypt hash from backend/utils/hashPassword.js.
DO $$
DECLARE
    first_hash text := 'PASTE_YOUR_HASH_HERE';
    second_hash text := 'PASTE_YOUR_HASH_HERE';
    alumni_hash text := 'PASTE_YOUR_HASH_HERE';
BEGIN
    IF EXISTS (SELECT FROM unnest(ARRAY[first_hash, second_hash, alumni_hash]) AS h WHERE h !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$') THEN
        RAISE EXCEPTION 'Replace each demo password placeholder with a bcrypt hash';
    END IF;

    INSERT INTO public.students (student_number, full_name, email, password, is_alumni) VALUES
    ('2021-00001', 'Juan Dela Cruz', 'juan.delacruz@rtu.edu.ph', first_hash, false),
    ('2021-00002', 'Maria Santos', 'maria.santos@rtu.edu.ph', second_hash, false),
    ('2020-00001', 'Pedro Garcia', 'pedro.garcia@rtu.edu.ph', alumni_hash, true)
    ON CONFLICT (student_number) DO NOTHING;
END $$;
