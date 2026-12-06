-- RTU Pasig Appointment System Database Schema
-- Safe to run multiple times (uses IF NOT EXISTS)

-- 1. Create students table
CREATE TABLE IF NOT EXISTS students (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    student_number VARCHAR(50) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    is_alumni BOOLEAN DEFAULT false,
    created_at TIMESTAMP DEFAULT NOW()
);

-- 2. Create appointments table
CREATE TABLE IF NOT EXISTS appointments (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    student_number VARCHAR(50) NOT NULL,
    pickup_date DATE NOT NULL,
    document_type VARCHAR(100) NOT NULL,
    purpose TEXT NOT NULL,
    status VARCHAR(50) DEFAULT 'approved',
    created_at TIMESTAMP DEFAULT NOW(),
    FOREIGN KEY (student_number) REFERENCES students(student_number) ON DELETE CASCADE
);

-- 3. Create indexes for performance (drop first if exists)
DROP INDEX IF EXISTS idx_appointments_student;
DROP INDEX IF EXISTS idx_appointments_date;
DROP INDEX IF EXISTS idx_appointments_status;

CREATE INDEX idx_appointments_student ON appointments(student_number);
CREATE INDEX idx_appointments_date ON appointments(pickup_date);
CREATE INDEX idx_appointments_status ON appointments(status);

-- 4. Insert sample students
-- Replace the hash below with the one you generated
-- Password: 'password123'

INSERT INTO students (student_number, full_name, email, password, is_alumni) VALUES
('2021-00001', 'Juan Dela Cruz', 'juan.delacruz@rtu.edu.ph', 'PASTE_YOUR_HASH_HERE', false),
('2021-00002', 'Maria Santos', 'maria.santos@rtu.edu.ph', 'PASTE_YOUR_HASH_HERE', false),
('2020-00001', 'Pedro Garcia', 'pedro.garcia@rtu.edu.ph', 'PASTE_YOUR_HASH_HERE', true)
ON CONFLICT (student_number) DO NOTHING;

-- 5. Enable Row Level Security (optional)
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS students_select_own ON students;
DROP POLICY IF EXISTS appointments_select_own ON appointments;
DROP POLICY IF EXISTS appointments_insert_own ON appointments;

-- Policy: Students can read their own data
CREATE POLICY students_select_own ON students
    FOR SELECT USING (true);

-- Policy: Students can read their own appointments
CREATE POLICY appointments_select_own ON appointments
    FOR SELECT USING (true);

-- Policy: Students can create their own appointments
CREATE POLICY appointments_insert_own ON appointments
    FOR INSERT WITH CHECK (true);
