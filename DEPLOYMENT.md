# BusGo deployment

## Current deployment status

**Do not deploy the current application to production yet.** The app currently
uses synchronous `node:sqlite` against `database/busgo.db`. Vercel Functions
have a read-only filesystem apart from ephemeral `/tmp`; that storage is not
shared between instances and is not durable. The Vercel guard in
`database/db.js` intentionally fails before opening or creating a local
database. This prevents a deployment from appearing to work while silently
losing bookings, users, sessions, or passes.

The Express 5 app has a Vercel function entry at `api/index.js`, and
`vercel.json` sends `/api/*` to that function. Node.js 24 is selected through
`package.json`. Those settings do not make SQLite persistent and are not a
substitute for the database migration.

## Local database backup

An online SQLite backup was created while the local BusGo process was running:

- File: `database/backups/busgo-pre-vercel-20261230-141536.sqlite`
- SQLite `integrity_check`: `ok`
- Backup row counts match the source across all 11 application tables:
  `audit_logs` 534, `booking_passengers` 339, `bookings` 218, `bus_passes` 44,
  `buses` 4, `route_stops` 4, `routes` 5, `schedules` 10, `stations` 9,
  `user_sessions` 68, `users` 190.

The backup is intentionally ignored by Git. Keep a second protected copy outside
the project folder before starting any hosted-database migration. The original
`database/busgo.db` was not modified.

## Required production migration

Use a managed PostgreSQL service (for example, Neon) and migrate in a controlled
maintenance window. The application does not yet include a PostgreSQL driver,
PostgreSQL schema, or database adapter; adding only a connection string would
not make the current SQLite queries work.

Before any Vercel deployment:

1. Provision PostgreSQL and keep credentials in the provider/Vercel settings,
   never in source control or chat.
2. Implement and test a PostgreSQL adapter for all current data paths, including
   booking transactions/seat uniqueness, sessions, bus passes, audit logs, and
   seeding. Replace SQLite-only SQL and `DatabaseSync` use; preserve existing
   API response shapes.
3. Keep the current SQLite file read-only during migration. Take a final
   consistent SQLite backup and import the 11 tables with explicit IDs and
   foreign-key ordering. Do not run seed or destructive schema migrations
   against either source or target.
4. Compare row counts, foreign-key references, unique constraints, booking seat
   availability, user login, pass verification, and ID-proof decryption against
   the source. Keep the source and verified backup until production validation
   is complete.
5. Only after those checks pass, configure Vercel environment variables and
   remove the fail-closed SQLite guard as part of the PostgreSQL adapter change.

No hosted database was provisioned and no user data was sent to a third party
during this preparation.

## Vercel setup after migration

1. Push the approved code to GitHub, then import
   `kumarrahulhzb557389-cpu/BusGo` in Vercel.
2. Set the project root to the repository root and use Node.js 24.x. No custom
   build command is needed for the Express app.
3. Add the environment variables below in Vercel Project Settings for
   Development, Preview, and Production as appropriate. Do not commit a filled
   `.env`.
4. Set Google OAuth authorized origin and callback to the deployed URL, and
   configure SMTP sender/domain authentication before enabling those features.
5. Deploy a Preview first. Verify login, booking/cancellation, pass issuance and
   verification, email reset, and database persistence across separate
   invocations before approving a production deployment.

Google OAuth must remain disabled for now: its CSRF `state` is stored in a
process-local `Map`, which is not shared across Vercel function instances. The
callback also places the session token in the redirect query string. Before
enabling OAuth, move state verification to a durable/shared mechanism and
replace the query-string session handoff with a short-lived one-time exchange.

## Environment variables

Required for the application after the PostgreSQL adapter is implemented:

- `BUSGO_ENCRYPTION_KEY`: exactly 64 hex characters; preserve the key used to
  encrypt existing ID-proof values or those values cannot be decrypted.
- `BUSGO_HMAC_SECRET`: at least 32 characters; preserve the key used to sign
  existing bus passes or signatures will no longer validate.
- `DATABASE_URL`: hosted PostgreSQL runtime connection string (not consumed by
  the current SQLite implementation).
- `APP_BASE_URL`: canonical deployed HTTPS URL used in email links.
- `CORS_ALLOWED_ORIGINS`: comma-separated exact browser origins; include the
  production custom domain and any Vercel preview origins that need access.

Optional:

- `BUSGO_SESSION_TTL_HOURS` (defaults to 24)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- `ENABLE_GOOGLE_AUTH`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `GOOGLE_REDIRECT_URI`
- `GEMINI_API_KEY`, `OPENAI_API_KEY`

`PORT` is managed by Vercel and is only needed for local runs. Do not set
`NODE_ENV` manually in Vercel; Vercel sets it by deployment environment.

## Git safety and commands

`.env`, SQLite files, backups, and `.vercel/` are excluded from Git; the local
database and backups are also excluded from Vercel uploads by `.vercelignore`.
Verify before staging:

```powershell
git status --short
git check-ignore -v .env database\busgo.db database\backups\busgo-pre-vercel-20261230-141536.sqlite
```

After review and explicit approval, stage only source/config/docs (never `.env`
or database files), then commit and push:

```powershell
git add package.json package-lock.json .gitignore .env.example vercel.json api\index.js database\db.js server.js DEPLOYMENT.md
git diff --cached --check
git commit -m "Prepare BusGo for Vercel deployment"
git push origin <your-branch>
```

These commands have not been run; no commit, push, or deployment was performed.
