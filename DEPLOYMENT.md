# Setup and deployment

The frontend is a static site at the repository root. The Express API runs from `backend/` and connects to Supabase PostgreSQL. Use Node.js 22, npm, and a separate Supabase project for local tests.

| Group deployment | URL |
| --- | --- |
| Vercel student portal | [websysg6.vercel.app](https://websysg6.vercel.app/) |
| Render API | [websys-final-project.onrender.com](https://websys-final-project.onrender.com) |
| Health check | [GET /api/health](https://websys-final-project.onrender.com/api/health) |

## 1. Configure the API

From the repository root, install the locked dependencies and create a local configuration if you do not already have one.

```sh
cd backend
npm ci
cp -n .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Use the generated value for `JWT_SECRET`. Set these variables in `backend/.env` locally and in the Render service environment for deployment. Use separate secrets for each environment.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_KEY` | Backend-only Supabase service role key for that project |
| `JWT_SECRET` | Random signing secret generated above |
| `PORT` | Local default is `3000`. Render supplies its own port. |

Keep credentials out of the frontend, Git, and demonstration recordings. The migration restricts table access to the backend. An anonymous key cannot perform the required operations.

## 2. Prepare Supabase

### New database

1. For an isolated local demo, run `node utils/hashPassword.js` from `backend/`. It prints a bcrypt hash for a fixed example password. For a public deployment, omit the sample INSERT and provision accounts with unique bcrypt hashes.
2. In the Supabase SQL Editor, start a new query with `BEGIN;`. Paste [schema.sql](database/schema.sql). For a local demo, replace **all** occurrences of `PASTE_YOUR_HASH_HERE` in the query before running it.
3. Append [migration_001.sql](database/migration_001.sql) to the same query, followed by `COMMIT;`. Execute the entire query together. The migration removes the permissive policies from the base schema and adds session tracking, lockout, pickup times, and the daily booking limit.
4. Confirm that `students` has `active_session_id` and `failed_login_attempts`, that `appointments` has `pickup_time`, and that the `claim_login_attempt` function and `appointments_daily_limit` trigger exist.

### Existing database

If the migration is already applied, skip database setup. For an older installation, configure the backend service role key first, then apply only [migration_001.sql](database/migration_001.sql).

**Do not rerun the base schema after migration.** It recreates permissive access policies. If placeholder passwords were inserted earlier, update the affected demo rows with valid bcrypt hashes. The sample INSERT skips existing student numbers.

## 3. Run locally

Start the API from `backend/` with `npm start`, or use `npm run dev` for automatic restarts. Check [localhost:3000/api/health](http://localhost:3000/api/health).

The frontend defaults to the group's Render API. To keep tests off the shared database, temporarily set `API_URL` at the top of [js/app.js](js/app.js) to `http://localhost:3000/api`. In another terminal, run the following from the repository root with Python 3 installed.

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [the local portal](http://127.0.0.1:8080/). Restore the deployed HTTPS API URL before committing or publishing the frontend.

## 4. Deploy

### Render API

Connect the repository as a web service. Set the root directory to `backend`, build command to `npm ci`, and start command to `npm start`. Configure the environment variables from step 1 and deploy. Check the service's `/api/health` route. This checks Express only. Sign in to verify database connectivity.

### Vercel frontend

Set `API_URL` in [js/app.js](js/app.js) to the Render service URL ending in `/api`. Import the repository with the project root set to `./` and the framework preset set to Other. Use the existing [vercel.json](vercel.json) settings. The output directory is `.` and there is no frontend compilation step.

Deploy both services when changing processing times or holidays. The demo uses one working day in [js/app.js](js/app.js) and [backend/config/rules.js](backend/config/rules.js).

## 5. Verify the demo

Use a designated test account and synthetic records.

- Sign in, open the calendar, and confirm that weekends and listed holidays cannot be booked.
- Choose an available date at least one working day ahead. Submit a request and verify the approval in My Requests and the notification bell.
- Reload the portal to confirm the request persists. Reschedule it, then cancel it and verify the slot is released.
- Mark notifications as read and reload in the same browser to confirm the unread count stays cleared.

If login fails, check the project's URL and key, the migration, and the account's bcrypt hash. HTTP 423 indicates a locked account. If the portal cannot reach the API, check `API_URL`, the health endpoint, and Render logs.

See the [API reference](README.md#api-reference) for request fields and routes.
