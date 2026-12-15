# Setup and deployment

The student portal runs on [Vercel](https://websysg6.vercel.app/). Its [Express API on Render](https://websys-final-project.onrender.com/api/health) connects to Supabase PostgreSQL. Use Node.js 22, npm and Python 3 for the local commands below.

**For the existing group deployment, skip database initialization.** Check the applied migrations before upgrading and run only missing ones in order. **The preview uses the same accounts, suspensions and bookings as production.** Use a separate Supabase project and synthetic accounts for testing.

## 1. Configure the API

From the repository root, install the locked dependencies and create a local configuration. The last command prints a new signing secret. Run it privately.

```sh
cd backend
npm ci
npm test
cp -n .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set the following values in `backend/.env` locally and in the Render service environment when deploying.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Project URL for the intended database |
| `SUPABASE_KEY` | Backend-only service role key for the same project |
| `JWT_SECRET` | Random signing secret, different for each environment |
| `PORT` | Local default `3000`. Use the assigned service port on Render. |

Keep secrets out of Git, Vercel's static files and recordings. The API needs database access through its server key. See [Supabase's Data API guide](https://supabase.com/docs/guides/api/securing-your-api) for the distinction between grants and row-level security.

## 2. Prepare Supabase

### New database

1. In the Supabase SQL Editor, run one transaction starting with `BEGIN;`, followed by the contents of [schema.sql](database/schema.sql), then [migration_001.sql](database/migration_001.sql), then `COMMIT;`.
2. Verify that both tables have row-level security enabled. Check for `students.active_session_id`, `students.failed_login_attempts`, `appointments.pickup_time`, the `claim_login_attempt(text)` function and the `appointments_daily_limit` trigger.
3. Provision accounts separately. For an isolated demo, generate a different bcrypt hash for each entry in [demo_students.sql](database/demo_students.sql). Replace the three placeholders in a private copy and run it after the migration. Existing student numbers are skipped.

Run the following from `backend/` in a terminal with Bash or Zsh. Enter one nonempty password of up to 72 bytes at the hidden prompt. Copy only the resulting bcrypt hash into the SQL editor.

```sh
python3 -c "import getpass; print(getpass.getpass('Password: '))" | node utils/hashPassword.js
```

### Existing database

Skip the schema and sample accounts. If upgrading from the original base tables without session tracking, configure the service role key first and apply [migration_001.sql](database/migration_001.sql) once. Review any custom policies and grants separately. Previously migrated projects can review the function permissions in that file without recreating the database.

### Admin service

For a new installation or an upgrade from migration 001, enable pgcrypto in the extensions schema and run [migration_002.sql](database/migration_002.sql) once. Check that anonymous and authenticated clients cannot access the admin tables or call the password functions. Use a unique random password and the private hash command above. Insert the username and bcrypt hash into `public.portal_admins(username, password_hash)` using the SQL Editor. Keep the password outside Git. A new login replaces the previous four-hour session. Five failed password checks trigger a ten-minute cooldown.

Before deploying the history feature, run [migration_003.sql](database/migration_003.sql) and then [migration_004.sql](database/migration_004.sql) once per project. The first records closure times on status changes. The second restricts the cross-student history query to the service role with a valid admin session. Leave missing historical timestamps empty.

Apply [migration_005.sql](database/migration_005.sql) after updating both booking services. Existing duplicate groups stay intact. The database serializes new submissions per student and checks daily capacity across students. Use UTC for the database time zone to match the existing creation timestamps.

Apply [migration_006.sql](database/migration_006.sql), [migration_007.sql](database/migration_007.sql), and [migration_008.sql](database/migration_008.sql) before updating the portal function. Migration 006 adds rejection and suspension reasons, the last suspension move and the admin activity log. Migration 007 keeps the earlier dashboard's suspension call working during the preview rollout. Migration 008 removes direct table grants from anonymous and signed-in client roles, leaving database access to the server role. Logging begins with the upgraded function and covers actions through the admin dashboard. Earlier events are not reconstructed. Older forms that omit the suspension reason receive a generic MISO notice.

Deploy the Supabase Edge Function named `portal` with [backend/portal.mjs](backend/portal.mjs) as its index.js, plus [portal-handler.mjs](backend/portal-handler.mjs) and [config/rules.js](backend/config/rules.js) at the same relative paths. The function authenticates its own admin sessions and delegates student verification to Render. Set gateway JWT verification off for this function only. Use the hosted function's built-in Supabase URL and service role key. Never copy the key into the frontend.

For a separate test deployment, update the Render address in the function's booking check and both service URLs in [js/portal.js](js/portal.js) to target the same test project. **Local admin actions use the hosted portal function unless you change its URL.** Preview bookings use the function while Render tracks main. Local bookings and the production domain use Express.

### Manual account recovery

Only an authorized database operator should perform recovery. Verify the account owner and student number first. Generate a fresh hash using the command above. In a private copy of [reset_pass.sql](database/reset_pass.sql), replace `REPLACE_STUDENT_NUMBER` and `REPLACE_BCRYPT_HASH`, then run the block in the SQL Editor. It updates one account, resets the failed-attempt counter and invalidates the active session. Sign in again with the new password. Keep populated SQL out of the repository.

## 3. Run locally

Start the API in `backend/` with `npm start` or `npm run dev`. Check [local API health](http://localhost:3000/api/health). In another terminal, run these commands from the repository root.

```sh
node build.js
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [the local portal](http://127.0.0.1:8080/). On `localhost` and `127.0.0.1`, [js/portal.js](js/portal.js) uses `http://localhost:3000/api`. Other hostnames, including preview deployments and LAN addresses, use the group's hosted API by default. Set the intended test API before testing from a phone or preview URL. Rebuild after editing the frontend or shared rules.

## 4. Release the project

### Render API

The group's Render service tracks `main`, with `backend/` as its root, `npm install` as its build command and `npm start` as its start command. For a fresh deployment use `npm ci` with the committed lockfile. Configure the variables in step 1. Email and SMTP variables are unused.

After merging, verify Render deployed the same commit as Vercel. Confirm a new request is Pending before demonstrating approval. Check [GET /api/health](https://websys-final-project.onrender.com/api/health) for Express availability. Sign in and open the calendar to verify database connectivity.

### Vercel frontend

Use the repository root and the Other framework preset. [vercel.json](vercel.json) runs `node build.js` and publishes `dist/`. The [build script](build.js) copies the three pages from [frontend/](frontend/) directly into `dist/` so the public paths stay `/`, `/student.html` and `/admin.html`. It also copies styles, scripts, public scheduling rules and images, including the favicon. Confirm that the deployed page loads `/backend/config/rules.js` and `/assets/favicon.png`. Only the public rules file belongs under `dist/backend/`.

Redeploy Render, Vercel and the portal function after changing [scheduling rules](backend/config/rules.js). The 48-month window includes years where only recurring closures are configured. Check each year's proclamations and add special closures as announced, including separately declared Eid dates. See [Proclamation No. 1427 for 2027](https://lawphil.net/executive/proc/proc2026/proc_1427_2026.html). Update the academic year in [student.html](frontend/student.html) at rollover. If changing daily capacity, also update the PostgreSQL trigger and the calendar explanation.

## 5. Rehearse the demo

- Reserve a second test account for the three-attempt lockout demonstration. Keep the presenter account available.
- Check the health endpoint, sign in, and confirm that weekends, holidays and a full date cannot be booked.
- Choose an available date at least one working day ahead. Submit a request, reload, then search for the reference in My Requests.
- In a second browser, sign in as Admin, select the date, accept the request and confirm preparation. Leave the student dashboard open and verify each status after 20 seconds. Test suspensions and account changes on isolated data only.
- Reject a pending test request and check both histories, the released slot and student notification. Suspend another test date, verify the public reason and new pickup, then check Activity Log for the staff actions.
- Reschedule, switch between requests to check their pickup times, then cancel one. Verify that the slot is released and the notification history updates.
- On isolated test records, confirm pickup and cancel another request. Verify both history pages show the correct outcomes in Philippine time and a different student cannot see them.
- In an isolated database, retry the same document and purpose on a second date. Confirm only one request exists. With nine bookings on a working day, submit two different requests simultaneously and verify exactly one succeeds. Check that rescheduling away from a full day releases capacity.
- Verify a missed pickup is flagged after the window ends. Move it to a future day and check that the overdue label clears while the processing status stays the same.
- Mark notifications as read and reload in the same browser. Confirm logout and sign in again.

If a save is followed by a refresh warning, reload My Requests and check the reference before retrying. A 503 during session verification is retryable. A 423 means the account is locked. For other responses, see the [API reference](README.md#api-reference).
