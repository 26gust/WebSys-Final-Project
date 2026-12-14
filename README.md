# RTU Pasig Student Document Requests and Appointments

A Web Systems and Technologies group finals project for Rizal Technological University, Pasig Campus. Students can request an academic record, choose a campus pickup time, and track the request before visiting the Management Information System Office (MISO).

[Student portal](https://websysg6.vercel.app/) · [API health check](https://websys-final-project.onrender.com/api/health) · [Setup and deployment](DEPLOYMENT.md)

## Project scope

The system helps students plan campus visits and limits the number of pickups scheduled each day. It covers the student workflow from request submission through scheduled pickup.

1. **Sign in** with a student number and password for an existing account. Three incorrect attempts lock the account. Signing in on another browser replaces the previous session.
2. **Request a document** by choosing a Student Registration Form, Grade Slip, or Certificate of Enrollment. Select a purpose or choose Other and enter your own.
3. **Schedule pickup** from the calendar or request form. Review the date, one-hour time range, pickup location, and PHP 50 fee for one copy. A valid request is approved immediately if capacity remains.
4. **Track or change a request** in My Requests or Appointments. Search by document or reference number, filter by status, reschedule, or cancel. Cancellation releases the slot.
5. **Collect the document** at MISO. Pay at the campus cashier and bring your receipt, student ID, and request reference.

## Scheduling and notifications

- The finals demo uses **one working day** of processing for all three documents. Weekends and configured holidays are excluded. Scheduling uses Philippine time.
- Each date allows **10 active bookings across all students**, shared across time ranges. The calendar shows remaining capacity and the signed-in student's own pickups. PostgreSQL enforces the limit when saving a booking.
- The notification bell shows approvals, schedule changes, cancellations, fully booked dates, pickup reminders, and payment instructions. The browser keeps up to 100 updates per account, including read status. The portal clears entries once they reach 30 days old. These updates appear when the app refreshes its data.
- For automatically approved requests, the portal displays **Ready for Pickup** when the pickup date arrives. This is a date-based estimate. Staff preparation and collection are not verified in the portal.

## Implementation

| Component | Responsibility |
| --- | --- |
| [HTML](index.html), [CSS](css/style.css), [JavaScript](js/app.js) on Vercel | Login, dashboard, calendar, request wizard, appointment management, and in-app notifications |
| [Node.js and Express](backend/server.js) on Render | REST API, bcrypt password checks, 24-hour JWTs, session validation, and [booking rules](backend/config/rules.js) |
| Supabase PostgreSQL | [Student and appointment records](database/schema.sql), [login attempts, sessions, and daily capacity enforcement](database/migration_001.sql) |

## API reference

The deployed API base URL is `https://websys-final-project.onrender.com/api`. Login accepts JSON with `studentNumber` and `password`. For appointment requests, the frontend sends `Authorization: Bearer <token>` and `x-session-id: <sessionId>` from the login response.

| Method | Path relative to the API base | Purpose |
| --- | --- | --- |
| GET | `/health` | Check whether Express is responding |
| POST | `/auth/login` | Start a session and return the student profile |
| GET | `/appointments/availability` | Return active booking counts by date, starting today |
| GET | `/appointments/:studentNumber` | List the signed-in student's requests |
| POST | `/appointments` | Create a request with `documentType`, `purpose`, `pickupDate`, and `pickupTime` |
| PATCH | `/appointments/:id` | Reschedule with `pickupDate` and `pickupTime`, or cancel with `{"status":"Cancelled"}` |

Dates use `YYYY-MM-DD`. The API stores the start of the selected range, such as `10:00 AM`. A full date returns HTTP 409. A locked account returns HTTP 423.

## Limitations and possible improvements

Accounts are provisioned in advance. Self-registration, password recovery, staff administration, online payment, and digital document delivery are outside the current scope. The database retains alumni account information, and the login response includes `isAlumni`.

Future work could add verified account recovery, staff-confirmed document readiness, configurable daily limits, and a shared holiday calendar. Until then, maintain holiday dates in both the frontend and backend.

## Running the project

Follow the [setup and deployment guide](DEPLOYMENT.md) for database initialization, local development, hosting, and demo checks. The frontend uses the deployed API by default.

## License

MIT
