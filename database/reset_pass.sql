UPDATE students
SET password = crypt('NewPassword123', gen_salt('bf', 10))
WHERE "studentNumber" = '20XX-XXXXX';