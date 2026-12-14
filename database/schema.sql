-- RTU Pasig Appointment System Database Schema
-- New database only. Follow with migration_001.sql in the same transaction.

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

-- No direct student access. The API verifies identity before using its service role.
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_appointments_student ON appointments(student_number);
CREATE INDEX IF NOT EXISTS idx_appointments_date ON appointments(pickup_date);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
