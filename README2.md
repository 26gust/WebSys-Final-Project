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

- **Earliest pickup** is one working day after submission for all three documents in the demo. Dates use Philippine time. Weekends, configured holidays, fully booked dates, and suspended processing days are unavailable. For an existing request, the processing period starts on its original request date.
- **Capacity** is 10 bookings per day across all students and time windows. Every record except a cancelled one counts, including completed pickups. The calendar shows campus totals and the signed-in student's own requests. PostgreSQL checks capacity when a request is saved.
- **Calendar range** covers the current month and the next 47 months. Recent pickup history can extend it back by up to three months, based on the latest month with a transaction.
- **Request status** moves from Pending to Processing when MISO accepts it, then to Ready for Pickup after staff confirm preparation. MISO confirms the handoff and marks the request Completed. Students can see the completed transaction in My Requests and Transaction History. Student acknowledgment or problem reporting after handoff is not implemented.
- **Rejected requests** must include a reason. Rejection releases the reserved slot, and students can view the reason in My Requests, notifications, and Transaction History.
- **Suspensions** require a reason that appears on the calendar. MISO can review and move affected pickups to later working dates. Students can see why their pickup moved. Reopening a suspended date leaves the moved appointments on their new schedules.
- **Notifications** cover approvals, rejections, schedule changes, cancellations, full dates, pickup reminders, and payment instructions. Each browser keeps up to 100 entries per account, including read status. Entries are cleared after 30 days and do not sync across devices.
- Both dashboards check for updates every 20 seconds while visible. Automatic refresh pauses while the user is entering information or a confirmation dialog is open.

## Admin dashboard

Choose Admin on the [login page](frontend/index.html) and use a provisioned staff account. Students use [student.html](frontend/student.html), and staff use [admin.html](frontend/admin.html). The server validates staff sessions and permissions for admin actions.

- **Requests** lists open items oldest first, including past dates beyond the calendar window. Search by student name, student number, document, or request reference. Accept a pending request to start processing, then confirm preparation to mark it ready. Older approved requests start in Processing. Requests are not closed automatically.
- **Reject request** is available for pending requests and requires a reason. The slot is released, and the reason is visible to the student.
- **Suspend processing** lets staff choose a date, enter a reason, and review any affected pickups before moving them. Resuming processing does not move those pickups back.
- **Transaction History** lets staff search completed, rejected, and cancelled requests across students by name or student number, document, and reference.
- **Activity Log** records admin actions such as account changes, request approvals, preparation confirmations, pickup confirmations, rejections, and suspensions. It shows the staff account, affected record, and Philippine time. It does not include passwords or session credentials.
- **Account settings** supports adding and editing student accounts, unlocking accounts, resetting passwords, and deleting accounts without request history. Every account change requires the admin password. A reset also ends the student's session. The alumni flag changes the account record only.

## Transaction history

Both dashboards have a **Transaction History** page. Students see their own completed, rejected, and cancelled requests. Staff can view transactions across students. Both views support document and reference searches, status filters, and additional results in groups of 20.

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

This table describes the Express API. The preview shares the production database. Before the manual merge, Render continues to serve the production site. Preview bookings use the portal function to verify the student session through Render and save a pending request.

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
