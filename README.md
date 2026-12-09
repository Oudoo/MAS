# Sheko Make-up Artist — MAS demo

A working demonstration of a bespoke **Makeup Artist Management System** for Sheko Make-up Artist (Maadi, Cairo): a public booking journey connected to an owner workspace for the calendar, booking lifecycle, client look history, bridal-party run-of-show, finances and a simulated AI reply assistant. English and Arabic (RTL).

> **Demonstration only.** Every client, booking, price, policy and venue is synthetic and clearly marked as an example awaiting Sheko's confirmation. Nothing is sent to WhatsApp, payment providers, maps or AI services.

## Stack

| Layer | Choice |
|---|---|
| Runtime | Node.js 22 LTS (tested 22.23.5; `>=20.9 <25`), npm 10 |
| Web | Next.js 16.4.6 (App Router, Turbopack), React 19.3, TypeScript 5.9 (strict) |
| Styling | Tailwind CSS 4.3, self-hosted fonts (DM Sans, Instrument Serif, IBM Plex Sans Arabic, Noto Naskh Arabic) |
| Data | MySQL / MariaDB (as on Hostinger) via Prisma ORM 7.10 (`@prisma/adapter-mariadb`) |
| Tests | Vitest 5 (unit + integration on MariaDB), Playwright 1.63 (end-to-end) |

Business timezone **Africa/Cairo**; currency **EGP** stored as integer piastres.

## Quick start

Prerequisites: Node.js 22, npm 10, and MariaDB 10.11+ or MySQL 8 (Docker is easiest).

```bash
# 1. Database (local-only demo credentials; also creates the mas_test database)
docker compose up -d

# 2. Configuration
cp .env.example .env

# 3. Install (pinned versions from package-lock.json) — also generates the Prisma client
npm ci

# 4. Create the schema and load the synthetic demo data
npm run setup            # = prisma migrate deploy + idempotent seed

# 5a. Run for a presentation (production build)
npm run build
npm start                # http://localhost:3000

# 5b. …or run in development mode
npm run dev
```

Without Docker, create a MariaDB/MySQL user and two `utf8mb4` databases that match `.env` (`mas_demo` for the app, `mas_test` for the test suites). `prisma migrate dev` also needs the user to be allowed to create a temporary shadow database.

## Demo access

| Surface | URL | Access |
|---|---|---|
| Public site | `/` | Open |
| Booking request | `/book` | Open |
| Owner workspace | `/login` → `/app/today` | Demo passcode **`sheko-demo`** (from `DEMO_OWNER_PASSCODE`, shown on the login page unless `HIDE_DEMO_PASSCODE=true`) |

Switch language with the **العربية / English** button and day/night with the moon/sun button in any header (without a stored choice, night mode follows the device setting). The walkthrough is in [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md).

## Demo data

- `npm run db:seed` — idempotent. Every fixture has a fixed ID and is upserted; dates are relative to a **baseline** (today in Cairo, or `DEMO_BASELINE=YYYY-MM-DD`), so there are always appointments today and in the coming days. Records created during a demo are kept.
- `npm run demo:reset -- --yes` — **local only.** Deletes *all* rows in the configured database (including requests, payments and drafts made during a demo) and re-seeds. It refuses when `NODE_ENV=production`, when `DATABASE_URL` is not a local host, or without `--yes`. Schema and migrations are untouched.

Run `npm run demo:reset -- --yes` shortly before presenting so "today" matches the seeded agenda.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` / `npm run build` / `npm start` | Develop / build / serve |
| `npm run lint` | ESLint (Next.js core-web-vitals + TypeScript rules) |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm test` | Vitest: unit + integration tests on `TEST_DATABASE_URL` |
| `npm run test:unit` / `npm run test:integration` | Either half on its own |
| `npm run test:e2e` | Playwright: builds the app, serves it on :3100 against `mas_test`, runs desktop 1440, mobile 390/375 and Arabic 375 projects |
| `npm run screenshots` | Same as `test:e2e`, also writing review screenshots to `docs/screenshots/` |
| `npm run verify:restart` | AT-13: submits one request, restarts the server and reads it back (needs a build) |
| `npm run db:migrate` / `npm run db:seed` / `npm run demo:reset -- --yes` | Database lifecycle |
| `npm run brochure:capture` / `npm run brochure:build` | Client brochure: screenshots from a running build, then the bilingual A4 PDF (see [docs/brochure/README.md](docs/brochure/README.md)) |

The integration and end-to-end suites wipe and re-seed their database; they **refuse to run** unless `TEST_DATABASE_URL` points at a local database whose name ends in `_test`.

## Project layout

```
prisma/                 schema, init migration (includes hand-written CHECK constraints), seed entry
src/app/(public)/       landing page, /book wizard, /booking/confirmation
src/app/app/            owner workspace: today, calendar, bookings, clients, bridal, finances, assistant, settings
src/app/api/            public availability + booking-request endpoints, owner JSON endpoint
src/server/domain/      business rules (pure: scheduling, finance, bridal) and DB services (bookings, ledger, …)
src/server/assistant/   reply-provider contract, deterministic simulated provider, grounding context
src/server/actions/     owner server actions (every one re-checks the session)
src/lib/                time (Africa/Cairo), money, phone, i18n dictionaries (en / ar)
tests/                  unit, integration (MariaDB) and Playwright e2e suites
scripts/                demo reset, e2e preparation, restart check, brochure capture and build
docs/                   PEL state, product & design specs, demo guide, QA report, handover, screenshots, brochure
```

## Documentation

- [docs/PEL_STATE.md](docs/PEL_STATE.md) — status, scope, decisions, verification, outstanding items
- [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) — product contract, business rules, roadmap, workbook reconciliation
- [docs/DESIGN_SPEC.md](docs/DESIGN_SPEC.md) — design direction, navigation, localisation, interaction
- [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) — five-to-seven-minute walkthrough, reset and recovery
- [docs/QA_REPORT.md](docs/QA_REPORT.md) — acceptance mapping, commands and results
- [docs/CLAUDE_HANDOVER.md](docs/CLAUDE_HANDOVER.md) — implementation handover to the PEL orchestrator
- [docs/brochure/README.md](docs/brochure/README.md) — how the bilingual client brochure is captured and built (photos and output stay out of git)
