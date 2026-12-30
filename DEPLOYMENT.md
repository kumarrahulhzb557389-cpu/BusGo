# BusGo Deployment Guide (Vercel + Neon PostgreSQL)

## Architecture Overview

BusGo runs on **Node.js 24** and **Express 5** with an asynchronous database adapter (`database/db.js`) supporting:
- **Neon PostgreSQL (`@neondatabase/serverless` `Pool`)** in production and Vercel serverless (`VERCEL=1` or `DATABASE_URL` configured).
- **Local SQLite (`node:sqlite`)** for offline/local development when `DB_CLIENT=sqlite` or when `DATABASE_URL` is unset.

The Vercel serverless entry point is `api/index.js` (`module.exports = require('../server').app`), with `vercel.json` routing `/api/:path*` to `/api`.

## Required Environment Variables

Configure these in **Vercel Project Settings -> Environment Variables** (never commit `.env` or `.env.local`):

- `DATABASE_URL`: Neon pooled PostgreSQL connection string (required in production/Vercel).
- `DATABASE_URL_UNPOOLED`: Neon direct/unpooled connection string (used for schema migration and verification).
- `BUSGO_ENCRYPTION_KEY`: 64 hexadecimal characters (32 bytes) for AES-256-GCM ID proof encryption. **Must match the key used for existing records.**
- `BUSGO_HMAC_SECRET`: Long random secret (>= 32 characters) for HMAC-SHA256 bus pass signatures and stateless OAuth state signing. **Must match the key used for existing passes.**
- `APP_BASE_URL`: Canonical HTTPS URL of the deployed app (e.g. `https://busgo.vercel.app`).
- `CORS_ALLOWED_ORIGINS`: Comma-separated allowed browser origins.

Optional variables:
- `BUSGO_SESSION_TTL_HOURS` (defaults to `24`)
- `DB_CLIENT` (`sqlite` to force local SQLite when `DATABASE_URL` is present locally; ignored on Vercel)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
- `ENABLE_GOOGLE_AUTH`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- `GEMINI_API_KEY`, `OPENAI_API_KEY`

> Note: Do not set `NODE_ENV` manually on Vercel; Vercel manages it automatically.

## Local Development

1. Install dependencies:
   ```powershell
   npm install
   ```
2. Copy `.env.example` to `.env` and set `BUSGO_ENCRYPTION_KEY` and `BUSGO_HMAC_SECRET`.
3. To run locally with SQLite (`database/busgo.db`):
   ```powershell
   $env:DB_CLIENT="sqlite"
   npm start
   ```
4. To run locally against Neon PostgreSQL, ensure `DATABASE_URL` is set and `DB_CLIENT` is unset (or not `sqlite`), then run `npm start`.

## SQLite Backup & Neon PostgreSQL Migration

1. **Create a consistent timestamped SQLite backup** (never modifies `database/busgo.db`):
   ```powershell
   npm run backup:sqlite
   ```
2. **Run the resumable, idempotent migration** (requires `--confirm` or `CONFIRM_PG_MIGRATION=true`):
   ```powershell
   node database/migrate-sqlite-to-pg.js --confirm
   ```
   This applies `database/pg-schema.sql`, imports all 11 tables in foreign-key order with `ON CONFLICT DO NOTHING`, and resets all PostgreSQL identity sequences.
3. **Verify migration integrity and row counts**:
   ```powershell
   npm run verify:pg
   ```
   Confirms exact SQLite vs PostgreSQL row counts, max primary keys, foreign key integrity, and business uniqueness constraints across all 11 tables.

## Vercel Deployment

1. Push the approved code to GitHub (`kumarrahulhzb557389-cpu/BusGo`).
2. Import the repository in Vercel with root directory `.` and Node.js `24.x`.
3. Configure all required environment variables in Vercel Project Settings.
4. Deploy a Preview first and verify `/api/stats`, `/api/schedules`, booking creation/cancellation, pass issuance/verification, and login.
5. Promote to Production after verification.

## Troubleshooting

- **`DATABASE_URL must be configured for Vercel serverless deployments`**: Ensure `DATABASE_URL` is set in Vercel Project Settings for the target environment (Preview/Production).
- **Seat booking returns `409 Conflict`**: Expected when two concurrent requests target the same seat; PostgreSQL row locking (`FOR UPDATE`) and partial unique indexes (`idx_unique_confirmed_seat`, `idx_unique_passenger_seat`) prevent double-booking.
- **ID proof decryption shows `[PROTECTED_ENCRYPTED_DATA]`**: Verify `BUSGO_ENCRYPTION_KEY` matches the 64-hex key used when the records were encrypted.

## Rollback Procedure

1. Keep `database/busgo.db` and `database/backups/*.sqlite` untouched as the authoritative offline snapshot.
2. In Vercel, roll back to the previous deployment from the Vercel Deployments tab if an application regression occurs.
3. If a Neon database restore is needed, use Neon's point-in-time branch restore or re-run `node database/migrate-sqlite-to-pg.js --confirm` against a clean branch.
