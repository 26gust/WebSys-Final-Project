# Setup and deployment

The student portal runs on [Vercel](https://websysg6.vercel.app/). Its [Express API on Render](https://websys-final-project.onrender.com/api/health) connects to Supabase PostgreSQL. Use Node.js 22, npm and Python 3 for the local commands below.

**For the existing group deployment, skip database initialization.** The project already has the session fields, login-attempt function and daily booking trigger. Use a separate Supabase project and synthetic accounts for testing.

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

### Manual account recovery

Only an authorized database operator should perform recovery. Verify the account owner and student number first. Generate a fresh hash using the command above. In a private copy of [reset_pass.sql](database/reset_pass.sql), replace `REPLACE_STUDENT_NUMBER` and `REPLACE_BCRYPT_HASH`, then run the block in the SQL Editor. It updates one account, resets the failed-attempt counter and invalidates the active session. Sign in again with the new password. Keep populated SQL out of the repository.

## 3. Run locally

Start the API in `backend/` with `npm start` or `npm run dev`. Check [local API health](http://localhost:3000/api/health). In another terminal, run these commands from the repository root.

```sh
node build.js
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [the local portal](http://127.0.0.1:8080/). On `localhost` and `127.0.0.1`, [js/app.js](js/app.js) uses `http://localhost:3000/api`. Other hostnames, including preview deployments and LAN addresses, use the group's hosted API by default. Set the intended test API before testing from a phone or preview URL. Rebuild after editing the frontend or shared rules.

## 4. Release the project

### Render API

The group's Render service tracks `main`, with `backend/` as its root, `npm install` as its build command and `npm start` as its start command. For a fresh deployment use `npm ci` with the committed lockfile. Configure the variables in step 1. Email and SMTP variables are unused.

Release the API first so the new logout route is available. Check [GET /api/health](https://websys-final-project.onrender.com/api/health) for Express availability. Sign in and open the calendar to verify database connectivity.

### Vercel frontend

Use the repository root and the Other framework preset. [vercel.json](vercel.json) runs `node build.js` and publishes `dist/`. The [build script](build.js) copies the HTML, stylesheet, app script, public scheduling rules and public images in `assets/` including the favicon. Confirm that the deployed page loads `/backend/config/rules.js` and `/assets/favicon.png`. Only the public rules file belongs under `dist/backend/`.

Deploy both services after changing [scheduling rules](backend/config/rules.js). The 48-month window includes years where only recurring closures are configured. Check each year's proclamations and add special closures as announced, including separately declared Eid dates. See [Proclamation No. 1427 for 2027](https://lawphil.net/executive/proc/proc2026/proc_1427_2026.html). Update the academic year in [index.html](index.html) at rollover. If changing daily capacity, also update the PostgreSQL trigger and the calendar explanation.

## 5. Rehearse the demo

- Reserve a second test account for the three-attempt lockout demonstration. Keep the presenter account available.
- Check the health endpoint, sign in, and confirm that weekends, holidays and a full date cannot be booked.
- Choose an available date at least one working day ahead. Submit a request, reload, then search for the reference in My Requests.
- Reschedule, switch between requests to check their pickup times, then cancel one. Verify that the slot is released and the notification history updates.
- Mark notifications as read and reload in the same browser. Confirm logout and sign in again.

If a save is followed by a refresh warning, reload My Requests and check the reference before retrying. A 503 during session verification is retryable. A 423 means the account is locked. For other responses, see the [API reference](README.md#api-reference).
