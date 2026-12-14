CREATE EXTENSION IF NOT EXISTS pgcrypto;

SELECT id, "student_number", password
FROM students
WHERE password NOT LIKE '$2%';

-- -------------------------------------------

UPDATE students
SET password = crypt(password, gen_salt('bf', 10))
WHERE password NOT LIKE '$2%';
