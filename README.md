# RTU Student Services Document Request & Appointment System

A web-based online platform designed to complement the existing RTU portal for scheduling appointment requests and claiming student credentials. Through this system, students can book appointments on available schedules, request academic documents, and select dates and time slots for pickup—reducing long queues and overcrowding at the MISU office.

- **Live Portal:** https://websysg6.vercel.app/
- **Backend API Health Check:** https://websys-final-project.onrender.com/api/health
- **Repository:** https://github.com/26gust/WebSys-Final-Project

---

## 1. Project Overview, Objectives, and Scope

### 1.1 Overview
The **RTU Student Services Document Request & Appointment System** simplifies document-related transactions and provides greater efficiency and convenience for both MISU personnel and students. By accommodating only students with scheduled pickup dates and times, the system minimizes unnecessary campus trips and streamlines credential preparation and distribution.

### 1.2 Objectives
- Reduce long queues and student waiting times when requesting and claiming documents.
- Simplify the process of requesting and claiming student credentials.
- Help students avoid unnecessary trips to the university.
- Improve the preparation and distribution of requested student documents.
- Promote better time management for both students and MISU personnel.

### 1.3 Scope
- **Student Registration and Login:** Account authentication using registered student credentials.
- **Login Attempt Monitoring & Automatic Lockout:** Tracks consecutive failed logins and automatically locks accounts after three (3) failed attempts.
- **Single-Session Login Management:** Automatically ends the previous session when the same account logs in from another device or browser.
- **Online Document Request:** Allows students to request academic documents online.
- **Appointment Scheduling and Pickup Status:** Enables selection of preferred pickup dates/times and real-time tracking of request status.
- **Request Cancellation:** Lets students cancel submitted requests before processing begins.
- **Color-Coded Appointment Calendar:** Displays available, scheduled/processing, holiday, and fully booked dates.
- **Notification System:** Provides status updates, appointment confirmations, and pickup reminders.
- **Admin Dashboard:** Allows MISU personnel to approve, reject, process, and confirm document pickups.
- **Processing Suspension:** Enables administrators to suspend processing on selected dates and reschedule affected appointments.
- **Transaction History & Activity Log:** Stores completed, rejected, and cancelled requests alongside an administrative audit trail.
- **Booking Safeguards & Responsive Design:** Prevents duplicate requests/double bookings and adapts across desktop and mobile devices.

### 1.4 Out of Scope
- **Document Delivery:** Students must personally visit the university to claim physical documents.
- **Document Creation and Editing:** Actual printing and issuance remain the responsibility of university personnel.
- **Academic Record Modification:** Students cannot modify grades or official enrollment records through the system.
- **Real-Time Communication:** No built-in live chat or direct messaging between students and staff.
- **Document Requests Outside Available Options:** Only listed documents can be requested online.
- **Offline Access:** Requires an active internet connection.

---

## 2. System Architecture

The system uses a three-tier cloud architecture: a static web frontend hosted on **Vercel**, a **Node.js + Express** REST API hosted on **Render**, and a managed **Supabase PostgreSQL** database.

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend** | HTML5, CSS3 (`style.css`, `admin.css`), Vanilla JS (`app.js`, `login.js`, `history.js`, `portal.js`, `admin.js`), `localStorage` | Login UI, dashboard stats, color-coded scheduling calendar, 3-step request wizard, "My Requests" tracking table, and API calls |
| **Backend** | Node.js, Express, `jsonwebtoken`, `bcryptjs`, CORS | REST API (`/api/auth`, `/api/appointments`), JWT & single-session verification (`x-session-id`), password hashing, and request updates |
| **Database** | Supabase (PostgreSQL) via `config/supabase.js` | Stores `students` (credentials, `active_session_id`) and `appointments` (`id`, `student_number`, `pickup_date`, `document_type`, `purpose`, `status`, `created_at`) |
| **Storage** | Supabase PostgreSQL & Browser `localStorage` (`rtu_appointment_meta`) | Persists student and appointment records in the cloud while caching UI pickup metadata locally |
| **External Services** | Vercel, Render, Supabase, Email Utility (`utils/email.js`) | Cloud hosting for frontend and backend, managed PostgreSQL, and automated approval notifications |

### Production Request & Session Flow
In production, the frontend on Vercel (`https://websysg6.vercel.app/`) sends cross-origin `fetch` requests to `https://websys-final-project.onrender.com/api` with `Authorization: Bearer <token>` and `x-session-id` headers to enforce single-browser sessions across separate cloud hosts. JSON payloads use `camelCase` fields (`studentNumber`, `pickupDate`, `documentType`, `purpose`), which the Express API maps to `snake_case` columns in Supabase.

---

## 3. Feature Walkthrough

- **Student Login & Authentication:** Separate login access for students and administrators with 3-attempt account lockout and single-session enforcement.
- **Home Page (Dashboard):** Summarizes total requests, documents in processing, and documents ready for pickup.
- **Request Document (3-Step Wizard):**
  1. **Document Details:** Select document type (*Student Registration Form*, *Certificate of Enrollment*, or *Grade Slip*) and purpose.
  2. **Pickup Schedule:** Choose an available pickup date and time slot on the calendar.
  3. **Review Request:** Verify summary details (name, purpose, date/time, office location, and fee) before submission.
- **My Requests & Cancellation:** Track request statuses (*Pending*, *Processing*, *Ready for Pickup*) with search filtering and cancel unprocessed requests.
- **Color-Coded Pickup Calendar:** Enforces a maximum of **10 appointments per day** and blocks weekends/holidays (**Green:** Ready/Available, **Blue:** Scheduled/Processing, **Yellow:** Holiday, **Red:** Fully Booked).
- **Notifications & Reminders:** Displays status alerts and reminds students to bring their Student ID, payment receipt, and reference number.
- **Admin Dashboard, Suspension & Logs:** Enables staff to manage student accounts (create, edit, unlock, reset password, delete), process/reject/complete requests, suspend processing dates, and audit transaction history and activity logs.

---

## 4. API and Database Integration

### 4.1 Express API Endpoint Reference (`/api`)

| Method | Path | Access | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Server status and timestamp |
| `POST` | `/api/auth/login` | Public | Student authentication, 3-attempt lockout check, and session/JWT creation |
| `POST` | `/api/auth/logout` | Logged in | Session termination (`204`) and clearing `active_session_id` |
| `GET` | `/api/appointments/availability` | Logged in | Active booking counts by date |
| `GET` | `/api/appointments/:studentNumber` | Logged in | Retrieve logged-in student's request history |
| `POST` | `/api/appointments` | Logged in | Create and auto-approve a document request (`201`) |
| `PATCH` | `/api/appointments/:id` | Logged in | Reschedule or cancel an active request |

### 4.2 Admin Portal / Edge Function Actions (`backend/portal-handler.mjs`)

| Actions | Purpose |
| :--- | :--- |
| `login`, `logout` | Admin session management |
| `state`, `history`, `activity` | Dashboard metrics, transaction history, and activity log |
| `add`, `edit`, `unlock`, `reset`, `delete` | Student account management |
| `advance`, `reject`, `collect` | Request processing and pickup confirmation |
| `suspend`, `resume` | Processing suspension management |
| `closures`, `closureDetails`, `book` | Closure information and preview booking |

---

## 5. Technical Implementation, Workflow, and Deployment

### 5.1 Project Structure

```text
WebSys-Final-Project/
├── assets/               Static image assets (favicon.png, rtu-bg.jpg, rtu-logo.png)
├── backend/              Node.js/Express API server, session middleware, rules, and tests
│   ├── config/           rules.js and supabase.js database client
│   ├── middleware/       session.js (JWT & active_session_id authentication)
│   ├── routes/           appointments.js and auth.js API route handlers
│   ├── test/             portal.test.mjs, rules.test.js, session.test.js
│   ├── utils/            Backend utility helpers
│   ├── .env.example      Sample environment variables
│   ├── package.json      Backend dependencies and npm scripts
│   ├── portal-handler.mjs Portal request handler module
│   ├── portal.mjs        Portal runner script
│   └── server.js         Main Express server entry point
├── css/                  Frontend stylesheets (admin.css, style.css)
├── database/             SQL schema, migrations, password reset, and demo seed data
│   ├── demo_students.sql
│   ├── migration_001.sql – migration_004.sql
│   ├── reset_pass.sql
│   └── schema.sql
├── frontend/             HTML views (admin.html, index.html, student.html)
├── js/                   Client-side scripts (admin.js, app.js, history.js, login.js, portal.js)
├── .gitignore            Git ignore rules
├── .vercelignore         Vercel deployment ignore rules
├── DEPLOYMENT.md         Deployment guide (Vercel, Render, Supabase)
├── README.md             Project documentation and setup instructions
├── build.js              Frontend build script
└── vercel.json           Vercel routing and hosting configuration
```

### 5.2 Development Workflow
We developed the system iteratively across core stages—building the frontend views and calendar first, then integrating the Express REST API (`rtu-appointment-backend`), single-session JWT middleware (`middleware/session.js`), login lockout rules, and Supabase PostgreSQL persistence. We used Git and GitHub (`26gust/WebSys-Final-Project`) with feature branches (such as `Login-Page`) and unit/integration tests in `backend/test/`.

| Command | Purpose |
| :--- | :--- |
| `node build.js` | Build and prepare static frontend assets for deployment |
| `npm install` (inside `backend/`) | Install Express, Supabase, JWT, and `bcryptjs` dependencies |
| `npm run dev` (inside `backend/`) | Start the Express API server in development mode (`nodemon server.js`) |
| `npm start` (inside `backend/`) | Start the Express API server in production mode (`node server.js`) |
| `npm test` (inside `backend/`) | Run backend unit tests (`node --test`) |

### 5.3 Setup and Deployment Details
1. **Database Setup (Supabase PostgreSQL):** Run `database/schema.sql` and migration files (`database/migration_001.sql` through `database/migration_004.sql`) in the Supabase SQL Editor to initialize `students`, `appointments`, and `claim_login_attempt`. Optionally run `database/demo_students.sql` for sample accounts.
2. **Backend Deployment (Render):** Deploy the `backend/` directory as a Render Web Service (`Build: npm install`, `Start: npm start`) and configure `SUPABASE_URL`, `SUPABASE_KEY`, `JWT_SECRET`, `PORT`, and CORS origins from `backend/.env.example`.
3. **Frontend Deployment (Vercel):** Deploy the repository using `vercel.json` and `node build.js`, pointing API requests to the live Render backend URL.
4. **Local Development:** Copy `backend/.env.example` to `backend/.env`, fill in Supabase credentials and `JWT_SECRET`, run `npm install && npm run dev` in `backend/`, and serve the frontend locally.

---

## 6. Known Limitations and Proposed Improvements

### Known Limitations
1. **Limited Document Availability:** Supports three document types (*Student Registration Form*, *Certificate of Enrollment*, and *Grade Slip*).
2. **No Self-Service Forgot Password:** Locked or forgotten accounts require administrator assistance.
3. **Registered Students Only:** Only students with existing database records can log in.
4. **Daily Appointment Cap:** Limited to 10 appointments per day.
5. **Physical Pickup Only:** No downloadable digital copies of official credentials.
6. **In-App Notifications Only:** Does not yet include SMS notifications.
7. **No Online Payment Integration:** Fees follow existing university payment procedures.

### Proposed Improvements
1. Expand supported academic document types.
2. Add self-service password reset and account recovery.
3. Support student self-registration with official ID verification.
4. Make daily appointment capacity configurable by administrators.
5. Provide downloadable digital copies where permitted.
6. Integrate automated SMS and institutional email alerts.
7. Add online payment gateway integration.

---

## 7. Appendix & Project Links

- **Source Code Repository:** [26gust/WebSys-Final-Project](https://github.com/26gust/WebSys-Final-Project)
- **Live Student & Admin Portal:** https://websysg6.vercel.app/
- **Backend Health Check:** https://websys-final-project.onrender.com/api/health
- **Express API Base URL:** https://websys-final-project.onrender.com/api/
- **Portal / Edge Function Handler:** [`backend/portal-handler.mjs`](https://github.com/26gust/WebSys-Final-Project/blob/main/backend/portal-handler.mjs)
- **Database Schema & Migrations:** [`database/schema.sql`](https://github.com/26gust/WebSys-Final-Project/blob/main/database/schema.sql) | [`database/`](https://github.com/26gust/WebSys-Final-Project/tree/main/database)
- **Deployment Guide:** [`DEPLOYMENT.md`](https://github.com/26gust/WebSys-Final-Project/blob/main/DEPLOYMENT.md)
- **Backend Unit Tests:** [`backend/test/`](https://github.com/26gust/WebSys-Final-Project/tree/main/backend/test)
