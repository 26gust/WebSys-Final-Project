# RTU Pasig Student Document Requests and Appointments

A Web Systems and Technologies group finals project for Rizal Technological University, Pasig Campus. This prototype lets students request academic records and schedule pickup at the Management Information System Office (MISO).

[Student portal](https://websysg6.vercel.app/) · [API health check](https://websys-final-project.onrender.com/api/health) · [Setup and deployment](DEPLOYMENT.md)

## Project scope

1. **Sign in** with a student number and password for a provisioned account. Three failed attempts lock the account. A new login replaces the previous session.
2. **Request a document** from the catalog or start from an available calendar date. Choose a Student Registration Form, Grade Slip, or Certificate of Enrollment. Select a purpose or enter one under Other.
3. **Schedule pickup** by choosing a date and one-hour time window. Review the details and the PHP 50 fee for one copy. A valid request reserves a slot and waits for MISO to accept it.
4. **Track or change a request** in My Requests or Appointments. Search by document or reference, filter by status, reschedule, or cancel. Cancellation releases the slot.
5. **Pick up the document** at MISO. Staff verify the student ID, request reference, and cashier receipt before confirming the handoff.

## Scheduling and notifications

- **Earliest pickup** is one working day after submission for all three documents in the demo. Dates use Philippine time. Weekends and configured holidays are closed. For an existing request, the processing period starts on its original request date.
- **Duplicate requests** are blocked while the same student has an open request for the same document and purpose, even on a different date. Capitalization and extra spaces do not matter. Reschedule the existing request or wait until it closes. A different purpose is allowed.
- **Overdue** means an open request has passed the end of its one-hour pickup window in Philippine time. It keeps its processing status. Students can reschedule in Appointments. Staff can filter Requests by **Overdue only** and confirm a late pickup when the document is ready.
- **Capacity** is 10 bookings per day across all students and time windows. Every record except a cancelled one counts, including completed pickups. The calendar shows campus totals and the signed-in student's own requests. PostgreSQL checks capacity when a request is saved.
- **Calendar range** covers the current month and the next 47 months. Recent pickup history can extend it back by up to three months. Availability updates when the portal fetches data.
- **Ready for Pickup** appears when an admin confirms preparation. A pickup date alone never advances a request. After handoff, staff select **Mark as picked up** and confirm. The request becomes **Completed** and stays in My Requests.
- **Notifications** cover approvals, rejections, schedule changes, cancellations, full dates, pickup reminders and payment instructions. Each browser keeps up to 100 entries per account, including read status. The portal clears entries at 30 days. History does not sync across devices.

## Admin dashboard

Choose Admin on the [login page](frontend/index.html) and use a provisioned staff account. Students use [student.html](frontend/student.html), and staff use [admin.html](frontend/admin.html). The server validates staff sessions and permissions for admin actions.

- Open **Requests** or select a working day. Search by name, student number, document or request reference. Accept a pending request to start processing, then confirm preparation to mark it ready. Older approved rows start in Processing. The Requests page lists open items oldest first, including past dates beyond the calendar window. Nothing closes automatically.
- **Reject** a pending request with a reason. The student sees it in My Requests, notifications and history. The slot opens again and the student can reapply. The database stores a rejection as a cancellation with a rejection reason.
- Choose **Suspend processing** to review new dates before moving pickups. The reason is public on the calendar. Leave out personal details. Affected students see why their pickup moved, even after processing resumes. Reopening a date keeps the new schedules.
- **Activity Log** shows staff actions since logging began, including the admin username, affected request, day or account, and Philippine time. It excludes credentials.
- Both dashboards check for changes every 20 seconds while visible. Automatic checks pause during input and confirmation dialogs. Admins can also use Refresh.
- **Account settings** supports adding and editing students, unlocking accounts, resetting passwords and deleting accounts without request history. Every change requires the admin password. A reset also ends the student's session. The alumni flag changes the record only.

## Transaction history

Both dashboards have a **Transaction History** page. Students see their own completed, rejected and cancelled requests. Staff can search across students by name or student number. Both views support document and reference searches, status filters and additional results in groups of 20.

The scheduled pickup time stays separate from the actual handoff or cancellation time. When confirming pickup, staff can use the current time or enter the actual earlier handoff time in Philippine time. The database rejects times before the request or in the future. Older transactions without a recorded timestamp show “Time not recorded.” Transaction history is retained independently of the calendar window and notification expiry.

## Scope boundaries

The portal uses provisioned accounts. Student self-registration, email-based login and delivery, RTU portal integration, current-enrollment verification, online payment, and digital document delivery are outside this demo. Alumni records are retained, but alumni-specific experiences are not implemented.

## Implementation

| Component | Responsibility |
| --- | --- |
| [HTML](frontend/index.html), [CSS](css/style.css), and [JavaScript](js/app.js) on Vercel | Student login, dashboard, calendar, request wizard, appointments, notifications, and transaction history |
| [Admin HTML](frontend/admin.html), [admin styles](css/admin.css), and [admin JavaScript](js/admin.js) on Vercel | Staff dashboard, request processing, account settings, suspension management, activity log, and transaction history |
| [Node.js and Express](backend/server.js) on Render | Student API, bcrypt password checks, signed tokens, session validation, and appointment updates |
| [Shared scheduling rules](backend/config/rules.js) | Working days, holidays, pickup windows, and calendar bounds used by the browser and API |
| [Supabase Edge Function](backend/portal-handler.mjs) | Admin authentication, account changes, request approvals and rejections, suspended dates, and preview bookings |
| Supabase PostgreSQL | Student and appointment records, login limits, active sessions, daily capacity checks, suspensions, transaction history, and the admin activity log |

The Vercel preview and production site share the same Supabase project and records. The preview branch has a separate Vercel deployment. Render continues to deploy from `main`; the admin dashboard becomes part of the main deployment after it is merged.

## API reference

This table describes the Express code in this branch. The preview shares the production database. Production submits requests through Render. The Vercel preview verifies the student session through Render and saves pending requests through the portal function. Both use the same database checks.

The hosted API base is `https://websys-final-project.onrender.com/api`. Send JSON for login and appointment changes. Login returns `token`, `sessionId`, and a `user` object with `studentNumber`, `fullName`, `email`, and `isAlumni`. For protected routes, send `Authorization: Bearer <token>` and `x-session-id: <sessionId>`. The API checks the signed session against the student's active session.

| Method | Path under `/api` | Result |
| --- | --- | --- |
| GET | `/health` | Express status and timestamp |
| POST | `/auth/login` | Starts a session using `studentNumber` and `password` |
| POST | `/auth/logout` | Clears the matching session and returns 204 |
| GET | `/appointments/availability` | Campus counts by date from today, such as `{"2026-12-21":2}` |
| GET | `/appointments/:studentNumber` | Signed-in student's requests, newest first |
| POST | `/appointments` | Creates a request and returns the saved row with 201 |
| PATCH | `/appointments/:id` | Returns the updated row after a schedule change or cancellation |

Example request body for `POST /appointments`. Substitute an available date in the current booking window.

```json
{
  "documentType": "Grade Slip",
  "purpose": "Scholarship",
  "pickupDate": "2026-12-21",
  "pickupTime": "10:00 AM"
}
```

Use a purpose of 1–200 characters. Send a start time of `08:00 AM`, `09:00 AM`, `10:00 AM`, `11:00 AM`, `01:00 PM`, `02:00 PM`, `03:00 PM`, or `04:00 PM`. Saved rows include `id`, `document_type`, `purpose`, `pickup_date`, `pickup_time`, `status`, and `created_at`. Use the full `id` for PATCH. The short reference shown in My Requests is a display label. Send both `pickupDate` and `pickupTime` to reschedule, or `{"status":"Cancelled"}` to cancel.

Common responses include 400 for invalid input, 401 for invalid credentials or an ended session, 403 for another student's list, 404 for a missing request, 409 for a full date or conflicting change, 423 for lockout, and 503 for a temporary service failure.

## Running the project

Use Node.js 22 and follow the [setup and deployment guide](DEPLOYMENT.md). Run `npm ci` and `npm test` in `backend/` to check the scheduling and session rules without connecting to a live database.

## License

MIT
