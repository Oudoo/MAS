# MAS — PEL state

| | |
|---|---|
| Project | Makeup Artist Management System (MAS) |
| Prospect | Sheko Make-up Artist — Maadi, Cairo (male; owner-facing Arabic uses masculine forms) |
| Orchestrator | ChatGPT (PEL) on behalf of Oudo / PDX |
| Implementation | Claude (coding agent) |
| Repository | https://github.com/Oudoo/MAS · branch `ccr-4febb8cd-5v0sx1` |
| Phase | **Functional client demo — live on Hostinger (https://gifted-darkred-grouse-45.hostingersite.com, MySQL); night mode and a bilingual client brochure added; ready for independent review** |
| Updated | 29 November 2026 |

## 1. Candidate identity

| | |
|---|---|
| Baseline | Empty repository (remote had no refs; local branch had no commits) |
| Implementation revision | `5a1caa2` (verified: lint, typecheck, 71 Vitest, build, 17 Playwright, restart, clean install) |
| Candidate revision | The documentation commit on top of `5a1caa2` (`3b3ce1b`, now also `main`) — reported in the handover message |
| Follow-up revision | Night mode, fixes found while capturing the brochure, and the brochure pipeline — the commit on top of `3b3ce1b` that updates this row (draft PR into `main`) |
| Runtime | Node.js 22 · Next.js 16.4.6 · React 19.3.1 · TypeScript 5.9.3 · Tailwind 4.3.5 · Prisma 7.10.1 · MySQL / MariaDB (MariaDB 10.11 locally) |

## 2. Scope (feature IDs)

| ID | Feature | Implementation | Verification |
|---|---|---|---|
| BK-01 | Public booking requests | Implemented | Verified (integration + e2e desktop/mobile/AR) |
| BK-02 | Smart calendar & availability | Implemented | Verified |
| BK-03 | Booking lifecycle | Implemented (no no-show state) | Verified |
| CL-01 | Client CRM & look history | Implemented | Verified |
| BR-01 | Bridal party management | Implemented | Verified |
| FIN-01 | Financial management | Implemented (manual ledger; no live payments) | Verified |
| AI-01 | AI-assisted communications | **Simulated** (deterministic provider behind a provider interface) | Verified |
| CFG-01 | Business settings | Implemented | Partially verified (settings persistence exercised indirectly; price change → assistant grounding verified; settings forms not covered by e2e) |
| UX-01 | Responsive & bilingual | Implemented | Verified at 1440 / 390 / 375 px, EN + AR; no screen-reader pass |

Reconciliation with the 80-feature workbook: `docs/PRODUCT_SPEC.md` §7.

## 3. Decisions and assumptions

| # | Decision | Rationale |
|---|---|---|
| D1 | ~~PostgreSQL~~ → **MySQL / MariaDB** (superseded 9 December 2026; see D22) | PostgreSQL was first chosen at Oudo's request ("Postgres … whichever is better"). Moved to MySQL so the demo can run on Hostinger's Business web hosting, which offers MySQL/MariaDB only. |
| D2 | Prisma 7 with `@prisma/adapter-pg` (pure-JS driver) | Current Prisma major; no native modules to compile. |
| D3 | Next.js 16 App Router without Cache Components; every route dynamic | All pages are per-request, cookie-dependent and DB-backed; simpler and correct for a demo. |
| D4 | Hand-written SQL in the init migration: CHECK constraints (the PostgreSQL exclusion constraint was removed with D22) | Prisma cannot express them. |
| D5 | Pending requests do not reserve capacity | Matches "remains pending until the artist confirms"; confirmation is the serialisation point (resource row lock + constraint). |
| D6 | Travel = one-way zone estimate counted before **and** after (studio↔venue) | Transparent and conservative without live maps; shown to customers and owner. |
| D7 | Party window = max(bride, guests × guest duration) when an assistant exists | Deterministic, explainable rule; shown in the review panel and assistant replies. |
| D8 | Uniform demo hours 09:00–22:00 every day; closures via dated blocked periods | Keeps baseline-relative fixtures valid on any weekday. |
| D9 | Fixture dates relative to a baseline (today in Cairo or `DEMO_BASELINE`) | "Today" always has appointments; reset before presenting. |
| D10 | Single owner account with a demo passcode (scrypt-hashed) and DB sessions (SHA-256 token ids) | "Clearly identified local demo entry" with real server-side enforcement. Passcode hint opt-out via `HIDE_DEMO_PASSCODE`. |
| D11 | Assistant modelled as a scheduling resource only | Per brief; accounts deferred. |
| D12 | Public confirmation links carry an unguessable token | References are sequential; prevents reading other customers' requests. |
| D13 | Latin digits in Arabic UI (`ar-EG-u-nu-latn`); Arabic-Indic input accepted | Legibility next to phone numbers, references and EGP amounts; configurable later. |
| D14 | Customer-facing Arabic: neutral controls, feminine hero address; assistant uses «حضرتك» | Bridal clientele; Sheko's own voice masculine. Needs native review. |
| D15 | Default deposit 25 %, cancellation 14 days, balance on the day; prices EGP 8,000 bridal etc. | Provisional demo policies chosen to reproduce the brief's 8,000/2,000 example; all marked "demo". |
| D16 | Test suites refuse non-local or non-`*_test` databases; no `prisma migrate reset` in scripts | Prisma blocks agent-initiated resets; tests use `migrate deploy` + scoped truncation. |
| D17 | vitest pinned to 5.1.2 (4 days old) | 5.1.0 crashes npm 10's peer resolver. |
| D18 | Night mode by redefining the colour tokens (`data-theme="dark"`, or the device preference when no choice is stored); the `theme` cookie is read on the server | No duplicated components and no flash of the wrong theme; every text pair re-measured ≥ 4.5:1. |
| D19 | The assistant's notes (information used, guardrails) follow Sheko's interface language; the reply follows the customer's | The notes are for Sheko; the parser now returns codes and the client's own words instead of English sentences. |
| D20 | Typed text (notes, venues, addresses, look fields, block reasons) is isolated with `<bdi>` | English notes inside Arabic pages kept their punctuation in the wrong place. |
| D21 | Client brochure generated from the running app (Playwright capture → HTML → Chromium PDF), Roboto/Cairo embedded; portfolio photos, screenshots and PDF are git-ignored | Reproducible and always in step with the product; supplied photos stay private. |
| D22 | **MySQL / MariaDB on Hostinger** (Oudo's choice, 9 December 2026): `@prisma/adapter-mariadb`; double booking prevented by the resource row lock + re-check in READ COMMITTED transactions instead of an exclusion constraint | Hostinger Business offers MySQL only; Oudo chose porting over an external PostgreSQL. Race tests (2 and 4 simultaneous confirmations) prove the lock; they fail when it is removed. |

## 4. Implementation status

Complete for the demo contract. Public: landing, booking wizard, confirmation. Owner: Today, Calendar (day/week/agenda + panel), Bookings list and record, Clients and record, Bridal list and run-of-show, Finances, Assistant, Settings, More (mobile). APIs: public availability (day and range), booking requests, owner bookings JSON. Seed, reset, restart check.

## 5. Verification status

See `docs/QA_REPORT.md`. Final run on `5a1caa2`: lint 0 issues · typecheck clean · Vitest 71/71 · build OK · Playwright 17/17 (desktop 1440, mobile 390, mobile 375, Arabic 375) · restart persistence PASS · clean-clone install/setup/build PASS. AT-01 … AT-13 all pass.

Follow-up run (night mode, fixes, brochure pipeline; QA report §7): lint 0 · typecheck clean · Vitest 73/73 · build OK · Playwright 19/19 · `npm audit` unchanged · brochure capture and build OK.

## 6. Outstanding items (for review / next phase)

1. Independent PEA-X review of code, UX and Arabic copy (native speaker).
2. Confirm with Sheko: services, prices, durations, deposit/cancellation terms, hours, areas and travel fees, team, brand assets (see research report "six decisions").
3. Screen-reader pass (VoiceOver/TalkBack), Safari and Firefox checks, tablet widths.
4. Decide on the Prisma `effect` advisory once a patched Prisma is released.
5. Authorisation needed before any deployment or live integration (WhatsApp, payments, maps, AI provider).
6. Brochure: native review of its Arabic copy, and confirmation that the supplied portfolio photos may be shared with the prospect.

## 7. Known functional limitations

- One owner account; no assistant/freelancer logins, MFA or password recovery.
- Pending requests can target the same slot; only one can be confirmed (by design).
- Travel uses zone estimates, not job-to-job routing; no address change UI after a request.
- Bridal planner: participants come from the plan draft (party size) or fixtures; no add/remove-participant UI; Sheko's lane in the calendar shows the party booking as one envelope.
- No expiring holds, waitlist, no-show status, invoices/receipts, exports, inquiry pipeline or reminders.
- No rate limiting on public endpoints; session cookie is `Secure` only behind HTTPS or with `COOKIE_SECURE=true`.
- No photography or portfolio inside the app (the brochure uses privately supplied photos, kept out of the repository).
- `next dev` re-adds its block to `AGENTS.md` (kept, with project notes appended).
