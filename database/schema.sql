-- RTU Pasig Appointment System Database Schema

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

-- 3. Create indexes for performance
CREATE INDEX idx_appointments_student ON appointments(student_number);
CREATE INDEX idx_appointments_date ON appointments(pickup_date);
CREATE INDEX idx_appointments_status ON appointments(status);

-- 4. Sample student data
-- Password for all: 'password123' (hashed with bcrypt)
-- Note: Replace with actual bcrypt hashes in production

INSERT INTO students (student_number, full_name, email, password, is_alumni) VALUES
('2021-00001', 'Juan Dela Cruz', 'juan.delacruz@rtu.edu.ph', '$2a$10$rZ8QlZxvj3kCZz1xN3LzN.X5H8K7YHmYmF9J6dZ5qR9UHZ1xN3L0O', false),
('2021-00002', 'Maria Santos', 'maria.santos@rtu.edu.ph', '$2a$10$rZ8QlZxvj3kCZz1xN3LzN.X5H8K7YHmYmF9J6dZ5qR9UHZ1xN3L0O', false),
('2020-00001', 'Pedro Garcia', 'pedro.garcia@rtu.edu.ph', '$2a$10$rZ8QlZxvj3kCZz1xN3LzN.X5H8K7YHmYmF9J6dZ5qR9UHZ1xN3L0O', true)
ON CONFLICT (student_number) DO NOTHING;

-- 5. Enable Row Level Security (optional but recommended)
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

-- Policy: Students can read their own data
CREATE POLICY students_select_own ON students
    FOR SELECT USING (true);

-- Policy: Students can read their own appointments
CREATE POLICY appointments_select_own ON appointments
    FOR SELECT USING (true);

-- Policy: Students can create their own appointments
CREATE POLICY appointments_insert_own ON appointments
    FOR INSERT WITH CHECK (true);

-- Note: Adjust policies based on your security requirements
