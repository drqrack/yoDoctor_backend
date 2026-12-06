# yo Dr. — Studio Session Booking Backend

Backend API and database layer for **yo Dr.**, a studio session booking platform for producer **Dr. Crack**. Artists can browse session types, view real-time availability, pay deposits in **GHS** via Paystack (as guests or signed-in artists), manage bookings, and receive branded transactional emails.

---

## Tech Stack

- **Framework:** Next.js 14 (App Router, TypeScript, Route Handlers)
- **Database:** PostgreSQL (Neon / Supabase) + Prisma ORM
- **Validation:** Zod
- **Authentication:** NextAuth v4 (Credentials provider, JWT sessions, `ADMIN` and `ARTIST` roles, bcrypt password hashing, email verification & password reset)
- **Payments:** Paystack (deposit checkout in `GHS`, HMAC-SHA512 webhook verification, refunds)
- **Email:** Resend (dark-themed `#0a0a0a` / `#c6ff3d` branded HTML templates)
- **Calendar (optional):** Google Calendar API behind `GOOGLE_CALENDAR_ENABLED`
- **Testing:** Vitest

---

## Setup Steps

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and fill in your PostgreSQL, NextAuth, Paystack, Resend, and Admin credentials:
```bash
cp .env.example .env
```

> **Supabase note:** Supabase direct hostnames (`db.<project-ref>.supabase.co:5432`) resolve to IPv6 only by default. If your machine or deployment host uses IPv4, copy the **Session Pooler** connection string (port `5432`, `aws-0-<region>.pooler.supabase.com`) from **Supabase → Project Settings → Database → Connection string** into `DATABASE_URL`.

### 3. Run Prisma migrations & seed the database
The initial migration creates all tables and adds the PostgreSQL GiST exclusion constraint (`Booking_no_overlap_excl`) to prevent double booking at the database level.

```bash
npm run prisma:generate
npm run prisma:deploy
npm run prisma:seed
```

The seed script creates:
- The single `ADMIN` user (`ADMIN_EMAIL` / `ADMIN_PASSWORD`)
- 4 active session types: **Recording**, **Mixing**, **Mastering**, **Production Consult**
- Weekly availability rules for **Monday–Saturday, 10:00–20:00** (`Africa/Accra`)

### 4. Start the development server
```bash
npm run dev
```

### 5. Run tests & typecheck
```bash
npm test
npm run typecheck
```

---

## Paystack Webhook & Cron Jobs

### Paystack Webhook & Demo Payment Mode
Point your Paystack dashboard webhook URL to:
```
POST https://<your-domain>/api/webhooks/paystack
```
Requests are verified against `PAYSTACK_SECRET_KEY` using the `x-paystack-signature` HMAC-SHA512 header and processed idempotently.

If you don't have a Paystack account yet, set `PAYSTACK_DEMO_MODE="true"` in `.env`:
- `POST /api/bookings` returns an `authorizationUrl` pointing to `/demo-checkout?reference=...`
- Clicking **Simulate Successful Deposit** (or calling `POST /api/demo/paystack/complete` with `{ "reference": "..." }`) runs the same idempotent confirmation flow (marking `CONFIRMED`, sending emails, and creating calendar events)
- Cancellations >48h issue simulated refunds without hitting Paystack
- When ready for live/test Paystack, set `PAYSTACK_DEMO_MODE="false"` and add `PAYSTACK_SECRET_KEY` and `PAYSTACK_PUBLIC_KEY`.

### Scheduled Cron Endpoints
Protect both endpoints with `Authorization: Bearer <CRON_SECRET>` (or `x-cron-secret: <CRON_SECRET>`):
- **Expire unpaid holds** (run every 1–5 minutes): `POST /api/cron/expire-bookings`
- **Send 24h session reminders** (run every 15–30 minutes): `POST /api/cron/reminders`

---

## API Reference

All errors follow a consistent JSON shape:
```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable description",
    "details": {}
  }
}
```

### Public Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/session-types` | List active studio session types |
| `GET` | `/api/availability?sessionTypeId=&date=YYYY-MM-DD` | Get open UTC & local start-time slots |
| `POST` | `/api/bookings` | Create a 15-min `PENDING_PAYMENT` hold and initialize Paystack checkout (rate-limited) |
| `GET` | `/api/bookings/[reference]` | Fetch booking status & confirmation details |
| `POST` | `/api/webhooks/paystack` | Handle Paystack `charge.success` webhook |

### Authentication Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/[...nextauth]` | NextAuth credentials sign-in / session |
| `POST` | `/api/auth/signup` | Register `ARTIST` account, link past guest bookings by email, send verification email |
| `GET` / `POST` | `/api/auth/verify-email` | Verify email address using token |
| `POST` | `/api/auth/forgot-password` | Request password reset email |
| `POST` | `/api/auth/reset-password` | Reset password with token |

### Artist Endpoints (Authenticated)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/me/bookings` | List the authenticated artist's upcoming and past bookings |
| `POST` | `/api/me/bookings/[id]/cancel` | Cancel own booking; issues full Paystack refund if cancelled `> 48h` before start |

### Admin Endpoints (`ADMIN` role required)

| Method | Path | Description |
| --- | --- | --- |
| `GET`, `POST` | `/api/admin/session-types` | List or create session types |
| `PATCH`, `DELETE` | `/api/admin/session-types/[id]` | Update or delete a session type |
| `GET`, `POST` | `/api/admin/availability/rules` | List or upsert weekly availability rules (`dayOfWeek` `0–6`) |
| `PATCH`, `DELETE` | `/api/admin/availability/rules/[id]` | Update or delete a weekly rule |
| `GET`, `POST` | `/api/admin/availability/exceptions` | List or upsert date exceptions/overrides (`YYYY-MM-DD`) |
| `PATCH`, `DELETE` | `/api/admin/availability/exceptions/[id]` | Update or delete an exception |
| `GET` | `/api/admin/bookings` | List bookings with `?status=`, `?from=`, `?to=`, `?search=` filters |
| `PATCH` | `/api/admin/bookings/[id]` | `CANCEL`, `RESCHEDULE` (`startAt`), `COMPLETE`, or `NO_SHOW` |

### Cron Endpoints (`CRON_SECRET` required)

| Method | Path | Description |
| --- | --- | --- |
| `GET`, `POST` | `/api/cron/expire-bookings` | Cancel expired `PENDING_PAYMENT` holds |
| `GET`, `POST` | `/api/cron/reminders` | Send 24-hour reminder emails for confirmed sessions |
