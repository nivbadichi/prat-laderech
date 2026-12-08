# פרט לדרך · Department vehicle booking

[![CI](https://github.com/nivbadichi/prat-laderech/actions/workflows/ci.yml/badge.svg)](https://github.com/nivbadichi/prat-laderech/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Edge%20Functions-3ecf8e)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A mobile-first, Hebrew (RTL) web app that runs the booking of a department's single car. Staff request the car from their phones, an administrator approves or rejects, and everyone is notified by email. The database itself guarantees that no two bookings can ever overlap, even when two admins approve at the same moment.

**Live:** [prat-laderech.vercel.app](https://prat-laderech.vercel.app) · in daily use by the department.

---

## Features

**For staff**
- Live availability calendar (month grid on phones, week list, day detail) showing only "busy", never other people's details.
- Request the car in a few taps; pending, approved, rejected and cancelled states with clear colours.
- Email for every step of a request, with the pickup point and return instructions.
- Installable PWA with optional Web Push notifications; works on iPhone from the home screen.

**For the administrator**
- Dashboard with the request queue, conflicts shown plainly, and one-tap approve or reject.
- Direct bookings (for staff or for people without an account) and maintenance blocks.
- User management: approve sign-ups, edit, deactivate, grant admin rights.
- Outgoing-email monitor: per-message status, attempts, last error, manual resend and a live SMTP connection check.
- Full history with CSV and XLSX export (right-to-left sheets), and an append-only audit log.
- Guided first sign-in: the first admin sets their own email and password before anything else.

## Engineering highlights

| Problem | Solution |
|---|---|
| Two approvals racing for the same slot | A `tsrange` column with a `btree_gist` **exclusion constraint** on `availability_blocks`. Half-open ranges `[)` let a booking end at 10:00 and the next start at 10:00. The app takes a row lock for a friendly message; the constraint is the final referee. |
| "Approved" but the email never left, or left twice | **Transactional outbox:** the email row is written in the same transaction as the status change. A dispatcher claims rows with `FOR UPDATE SKIP LOCKED`, sends outside the transaction, and every message carries an idempotency key. A send that may already have been delivered is never retried blindly. |
| The browser must not be able to cheat | **Row-level security** on every table; the browser can only read what it is allowed to. Every write goes through `SECURITY DEFINER` RPC functions that check role, hours and conflicts server-side. Users cannot approve their own bookings or raise their own role. |
| Username sign-in on top of email-based auth | A `login` Edge Function maps username → email with the service role only, with per-user and per-IP rate limiting and a single generic error, so the user list is never exposed. |
| Timely delivery without a queue service | `pg_net` kicks the dispatcher right after commit, and `pg_cron` sweeps every minute for retries with backoff. |
| Time zones | All dates are stored and shown in Asia/Jerusalem; "today" is computed with `Intl.DateTimeFormat.formatToParts`, never `new Date('YYYY-MM-DD')`. |
| Deploys that break open tabs | Hashed assets cached for a year, `index.html` and the service worker never cached, missing assets return 404, and a stale tab reloads itself once. |

More detail and the prior art behind each decision: [docs/references.md](docs/references.md).

## Architecture

```mermaid
flowchart LR
  subgraph Client["Browser / PWA"]
    UI["React 19 + TypeScript<br/>TanStack Query · Tailwind 4"]
    SW["Service worker<br/>Web Push"]
  end
  subgraph Supabase
    Auth["Auth"]
    DB[("Postgres<br/>RLS · RPC · exclusion constraint<br/>email outbox · audit log")]
    RT["Realtime"]
    Login["Edge Function: login"]
    Setup["Edge Function: first-setup"]
    Dispatch["Edge Function: dispatch"]
  end
  Gmail["Gmail SMTP"]

  UI -- "reads (RLS) + RPC writes" --> DB
  UI -- "username sign-in" --> Login --> Auth
  UI --> Setup --> Auth
  RT -- "live updates" --> UI
  DB -- "pg_net after commit / pg_cron every minute" --> Dispatch
  Dispatch -- "emails" --> Gmail
  Dispatch -- "push" --> SW
```

## Tech stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router, Radix Dialog, Sonner, Lucide icons, Rubik (self-hosted).
- **Backend:** Supabase: Postgres (RLS, PL/pgSQL RPCs, `btree_gist`, `pg_net`, `pg_cron`), Auth, Realtime, Deno Edge Functions.
- **Delivery:** Gmail SMTP for email, VAPID Web Push.
- **Ops:** Docker (multi-stage build, unprivileged nginx, read-only filesystem, security headers), Vercel, GitHub Actions.
- **Testing:** Vitest, with unit tests and backend integration tests that run against a real local Supabase stack.

## Getting started

Requirements: **Node.js 24** and **Docker**.

```bash
npm ci
npx supabase start                 # local Postgres, Auth, Realtime and Studio in Docker
npm run setup:local                # writes .env.local and supabase/functions/.env, wires the dispatcher
npx supabase functions serve --env-file supabase/functions/.env   # keep running in a second terminal
```

Create the local administrator: copy `.env.admin.example` to `.env.admin`, fill in the service-role key shown by `npx supabase status`, and run `npm run create-admin`. Then:

```bash
npm run dev                        # http://localhost:5173
```

Locally, emails are not really sent (`EMAIL_PROVIDER=log`); they appear in the admin's email monitor.

## Tests

```bash
npm run typecheck
npm test                           # unit tests + backend integration tests
```

The backend suite signs up users, races approvals, checks RLS boundaries, the outbox and the audit log against the local stack, so it needs `supabase start` and `functions serve` running. Each run uses fresh users and free days, so it can be re-run safely. The acceptance checklist and how each item is proven: [docs/acceptance.md](docs/acceptance.md).

## Deployment

The site is static; the database, auth and functions run on Supabase.

- **Vercel / any static host:** `npm run build`, publish `dist/`. Routing, caching and security headers are in [`vercel.json`](vercel.json).
- **Docker:** `docker compose --env-file .env.production up --build -d` serves the app on port 8080 behind your HTTPS proxy; health check at `/healthz`.

Setting up a new Supabase project (migrations, functions, secrets, SMTP, first admin) is covered step by step in the Hebrew operator guide: [docs/setup.he.md](docs/setup.he.md).

## Project structure

```
src/
  pages/user/       home, new request, my bookings, calendar, notifications, profile, guidelines
  pages/admin/      dashboard, requests, bookings, users, maintenance, emails, history, audit, settings
  pages/auth/       sign-in, sign-up, first setup, password reset and change
  components/       shared UI: data table, reservation card, road animation, layout shell
  lib/              queries, RPC client, Israel time, phone numbers, CSV/XLSX export, realtime, push
supabase/
  migrations/       schema, constraints, RLS, RPC functions, realtime, scheduling
  functions/        login, first-setup, dispatch (+ shared email code)
tests/              backend integration tests
scripts/            local setup, first admin, VAPID keys
deploy/             nginx config and security headers
docs/               operator guide (Hebrew), acceptance checklist, design system, references
```

## Security notes

- Only the Supabase URL and the public anon key reach the browser; the service-role key, the Gmail app password, the dispatcher secret and the VAPID private key live only in Supabase secrets.
- No booking or user data is kept in `localStorage`; the service worker caches only the app's own files.
- Phone numbers and the email queue are visible to admins only. The audit log is written server-side and cannot be edited or deleted.

## License

[MIT](LICENSE) © 2026 Niv Badichi
