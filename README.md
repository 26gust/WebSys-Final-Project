# RTU Pasig Appointment Booking System

A web-based appointment booking system for RTU Pasig campus students to request document pickups.

## Features

✅ Student authentication via Supabase
✅ Interactive 3-month calendar with availability indicators
✅ Automatic appointment approval
✅ Email notifications to institutional email
✅ Responsive design
✅ Weekend/holiday detection (static Saturdays & Sundays)
✅ Random availability spoofing (red/yellow/green days)

## Project Structure

```
├── frontend/          # HTML/CSS/JS (Deploy to Vercel)
│   ├── index.html
│   ├── css/style.css
│   └── js/app.js
└── backend/           # Node.js API (Deploy to Render)
    ├── server.js
    ├── routes/
    ├── config/
    └── utils/
```

## Setup Instructions

### 1. Supabase Database Setup

Create these tables in your Supabase project:

#### `students` table
```sql
CREATE TABLE students (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    student_number VARCHAR(50) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    is_alumni BOOLEAN DEFAULT false,
    created_at TIMESTAMP DEFAULT NOW()
);
```

#### `appointments` table
```sql
CREATE TABLE appointments (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    student_number VARCHAR(50) REFERENCES students(student_number),
    pickup_date DATE NOT NULL,
    document_type VARCHAR(100) NOT NULL,
    purpose TEXT NOT NULL,
    status VARCHAR(50) DEFAULT 'approved',
    created_at TIMESTAMP DEFAULT NOW()
);
```

#### Insert sample student (password: `password123`)
```sql
INSERT INTO students (student_number, full_name, email, password, is_alumni)
VALUES (
    '2021-00001',
    'Juan Dela Cruz',
    'juan.delacruz@rtu.edu.ph',
    '$2a$10$YourHashedPasswordHere',
    false
);
```

### 2. Backend Deployment (Render)

1. Push backend code to GitHub
2. Create new Web Service on Render
3. Connect your repository
4. Set build command: `cd backend && npm install`
5. Set start command: `npm start`
6. Add environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_KEY`
   - `JWT_SECRET`
   - `EMAIL_USER`
   - `EMAIL_PASSWORD`

### 3. Frontend Deployment (Vercel)

1. Update `API_URL` in `frontend/js/app.js` with your Render backend URL
2. Create `vercel.json`:
```json
{
  "buildCommand": "echo 'No build needed'",
  "outputDirectory": "frontend"
}
```
3. Deploy: `vercel --prod`

### 4. Email Setup (Gmail)

1. Enable 2-Factor Authentication on your Gmail account
2. Generate App Password: Google Account → Security → App Passwords
3. Use the generated password in `EMAIL_PASSWORD` environment variable

## Usage

1. **Login**: Use student number and password
2. **Select Date**: Click available (green) days in the calendar
   - Green = Available
   - Yellow = Almost full
   - Red = Fully booked
   - Grey = Past dates or no processing
3. **Choose Document**: Select document type from dropdown
4. **Submit**: Appointment is auto-approved, email sent immediately

## Calendar Logic

- **Weekends (Sat/Sun)**: Static, always disabled
- **Availability Colors**: Randomly generated per page load
  - 10% chance of red (fully booked)
  - 15% chance of yellow (almost full)
  - 75% chance of green (available)
- **Selected Date**: Highlighted in blue

## API Endpoints

### POST `/api/auth/login`
Login with student credentials

### POST `/api/appointments`
Create new appointment (requires auth)

### GET `/api/appointments/:studentNumber`
Get user's appointments (requires auth)

## Security Notes

- Passwords hashed with bcrypt
- JWT authentication
- CORS enabled for frontend domain
- Environment variables for sensitive data

## TODO for Production

- [ ] Add actual availability tracking in database
- [ ] Implement holiday calendar API
- [ ] Add appointment cancellation
- [ ] Admin dashboard for managing bookings
- [ ] SMS notifications
- [/] Add RTU logo image (`frontend/assets/rtu-logo.png`)

## License

MIT
