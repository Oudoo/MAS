# Claude → ChatGPT: PEL Implementation Handover

## 1. Executive summary

The Makeup Artist Management System demo for Sheko Make-up Artist is implemented, persisted in PostgreSQL, and verified locally end to end. A customer can request a bridal booking against live availability (travel, setup and ready-by aware). Sheko can then confirm it with a deposit, see it on the calendar and in his finances, resolve a bridal-party scheduling clash, retrieve a returning client's look (products, shades, lip colour, trial feedback), record a further payment against a correctly derived balance, and draft a grounded, editable WhatsApp reply with a clearly labelled simulated AI. English and Arabic (RTL) are both supported. All nine feature IDs are implemented (AI-01 as specified: simulated). AT-01 to AT-13 pass with automated evidence. **Demo readiness: ready for independent review.** The material deviation is PostgreSQL instead of SQLite, which Oudo requested during the session.

## 2. Repository

| | |
|---|---|
| URL | https://github.com/Oudoo/MAS |
| Branch | `ccr-4febb8cd-5v0sx1` |
| Baseline revision | None. The repository was empty (no remote refs, no local commits) |
| Implementation revision | `5a1caa2` (all verification ran on this revision) |
| Candidate revision | The documentation commit that adds this file, on top of `5a1caa2`. The exact hash is in the handover message and `git log -1` |
| Working tree | Clean after commit; `.env`, build output and test artefacts are git-ignored |

Relevant files:
- `prisma/schema.prisma`, `prisma/migrations/*_init/migration.sql` (incl. exclusion and CHECK constraints), `prisma/seed.ts`
- `src/server/domain/` — `scheduling.ts`, `finance.ts`, `bridal.ts` (pure rules); `availability.ts`, `bookings.ts`, `ledger.ts`, `bridal-service.ts`, `clients.ts`, `settings.ts`
- `src/server/assistant/` — `types.ts` (provider contract), `parse.ts`, `simulated.ts`, `index.ts` (grounding)
- `src/server/auth/`, `src/server/actions/owner.ts`, `src/proxy.ts`, `src/server/queries.ts`, `src/server/demo/{fixtures,seed}.ts`
- `src/app/(public)/…`, `src/app/app/…`, `src/app/api/…`, `src/components/*`, `src/lib/{time,money,phone}.ts`, `src/lib/i18n/{en,ar}.ts`
- `tests/unit/*`, `tests/integration/*`, `tests/e2e/*`, `playwright.config.ts`, `vitest.config.mts`
- `scripts/demo-reset.ts`, `scripts/e2e-prepare.ts`, `scripts/verify-restart.sh`, `docker-compose.yml`
- `README.md`, `AGENTS.md`, `docs/*`, `docs/screenshots/*`

## 3. Technical architecture

- **Stack:** Node.js 22 · Next.js 16.4.6 (App Router, Turbopack, `proxy.ts`) · React 19.3.1 · TypeScript 5.9.3 strict (`noUncheckedIndexedAccess`) · Tailwind CSS 4.3.5 · Prisma 7.10.1 + `@prisma/adapter-pg` · PostgreSQL 16 · Zod 4 · Vitest 5.1.2 · Playwright 1.63.0. All versions pinned exactly, with `package-lock.json`.
- **Database:** 19 tables: settings, working hours, services, travel zones, resources, blocked periods, clients, looks and look products, bookings, booking events (history), payments (append-only ledger with refund links), expenses, bridal events, participants, sample inquiries, communication drafts, users, sessions. Instants are `timestamptz`; money is integer piastres. `Booking_no_overlap_per_resource` (btree_gist exclusion on `tstzrange` for CONFIRMED/IN_PROGRESS) makes double-booking impossible at the DB level; CHECK constraints keep amounts positive and service windows inside occupied windows.
- **Modules:** pure scheduling/finance/bridal rules (unit-tested) → DB services with transactions and row locks (`SELECT … FOR UPDATE` on the resource for confirm/reschedule/bridal save; on the booking for ledger writes) → thin server actions (every one calls `requireOwner()`) and route handlers → server components with small client components for interactive forms.
- **Access:** scrypt-hashed demo passcode; random session token in an httpOnly cookie, stored as its SHA-256; `proxy.ts` gives an optimistic redirect only. Public APIs return bookable start times only, and confirmation pages need an unguessable token.
- **Design & localisation:** design tokens in `globals.css`; self-hosted fonts; dictionaries `en.ts`/`ar.ts` (Arabic typed against English, so missing keys fail typecheck); `<html lang dir>` from a cookie; logical CSS properties; `<bdi dir="ltr">` for phones, references and times; Africa/Cairo formatting with Latin digits.

## 4. Implementation feature matrix

| ID | Implementation | Verification | Files | Acceptance evidence |
|---|---|---|---|---|
| BK-01 | **Implemented.** Five-step wizard with live day/time availability, studio/on-location + area + address, party size, ready-by with recommended start, itemised estimate + deposit, server re-validation, race → alternatives, tokenised confirmation | **Verified** | `src/app/(public)/book/*`, `api/public/*`, `domain/bookings.ts#createBookingRequest` | AT-01, AT-10, AT-11; e2e Scene 1, mobile & Arabic requests |
| BK-02 | **Implemented.** Day (artist lanes) / week / agenda, side panel via `?booking=`, hours, blocks, service durations, setup/pack-down, travel estimates, conflict reasons, alternatives, owner reschedule picker with reasons | **Verified** | `app/app/calendar/page.tsx`, `domain/scheduling.ts`, `domain/availability.ts` | AT-02, AT-03; unit scheduling; e2e Scene 2 calendar |
| BK-03 | **Implemented** (no no-show state). Confirm (+deposit), reschedule, start, complete, cancel with reason; transitions enforced; full history | **Verified** | `domain/bookings.ts`, `app/app/bookings/[id]/*` | AT-03, AT-04 |
| CL-01 | **Implemented.** Directory/search, profile with owner-only notes, look cards (finish, coverage, prep, lip shade, products & shades, trial feedback, adjustments, versions), edit / new version | **Verified** | `app/app/clients/*`, `domain/clients.ts` | AT-05; e2e Scene 4 |
| BR-01 | **Implemented.** Run-of-show timeline, live checks (overlap, changeover, short slot, ready-by, touch-up), deterministic suggestion, persisted save with server re-validation, draft plan from any party booking, mobile list | **Verified** | `app/app/bridal/*`, `domain/bridal.ts`, `domain/bridal-service.ts` | AT-06; e2e Scene 3 |
| FIN-01 | **Implemented** (manual records; no payment processing). Quote lines, agreed price, ledger (deposit/payment/refund + method + reference), expenses, derived collected/outstanding/contribution, finance overview with drill-down; invalid amounts and inconsistencies rejected | **Verified** | `domain/finance.ts`, `domain/ledger.ts`, `app/app/finances/page.tsx`, booking money card | AT-07 (8,000 / 2,000 / 6,000 / 1,200 / 6,800, then +3,000 → 3,000); e2e Scene 5 |
| AI-01 | **Simulated.** Deterministic provider behind `ReplyProvider`; grounding from configured services, policies, zones and public availability (incl. ready-by filter); sources, interpretations, clarifications, guardrails; edit, copy, history; EN/AR | **Verified** | `src/server/assistant/*`, `app/app/assistant/*` | AT-08; e2e Scene 6 |
| CFG-01 | **Implemented.** Business names/taglines/default language, services & prices, hours, rules & buffers, zones, team, policies EN/AR, blocked periods | **Partially verified.** Persistence and grounding are verified through integration tests; the settings forms have no e2e test | `app/app/settings/*`, `domain/settings.ts` | AT-08 price-change test; manual review |
| UX-01 | **Implemented.** EN/AR with RTL, Arabic typefaces, LTR isolation, focus, ≥ 44 px targets, reduced motion, loading/empty/error/conflict states | **Verified** at 1440 / 390 / 375 (no screen-reader pass) | `globals.css`, `components/*`, `lib/i18n/*` | AT-10, AT-11 |

## 5. Running the project

```bash
docker compose up -d                 # PostgreSQL 16 with mas_demo + mas_test (local-only credentials)
cp .env.example .env
npm ci                               # also runs prisma generate
npm run setup                        # migrate deploy + idempotent seed
npm run build && npm start           # http://localhost:3000
```

- Owner access: `/login`, demo passcode **`sheko-demo`** (shown on the page; set `HIDE_DEMO_PASSCODE=true` to hide it).
- Before a presentation, run `npm run demo:reset -- --yes` (local only) so the seeded agenda falls on today.
- Walkthrough: `docs/DEMO_GUIDE.md`.

## 6. Verification results

| Check | Command / evidence | Result |
|---|---|---|
| Lint | `npm run lint` | Pass, 0 problems |
| Types | `npm run typecheck` | Pass |
| Unit + integration | `npm test` | 71/71 pass (unit 39, integration 32) |
| Build | `npm run build` | Pass (22 dynamic routes) |
| End-to-end | `npm run screenshots` | 17/17 pass: desktop-1440 (11), mobile-390 (2), mobile-375 (2), arabic-375 (2) |
| AT-12 | Fresh clone → `npm ci` → setup → build → run | Pass |
| AT-13 | `npm run verify:restart` (demo DB and clean clone) | Pass |
| AT-01 … AT-11 | Mapping in `docs/QA_REPORT.md` §3 | All pass |
| `npm audit` | 3 "high" = one advisory in Prisma's config loader dependency `effect` | Open, documented |

Browser: Chromium 1243 (Playwright 1.63.0) at 1440 × 900, 390 × 844 and 375 × 812, in English and Arabic. Screenshots are in `docs/screenshots/`: the public booking page (`02`), the owner's agenda (`04`), the bridal timeline (`06`, `07`), the client profile (`08`), the financial booking summary (`09`), the AI composer (`11`), and the Arabic mobile interface (`17`–`21`).

## 7. Design implementation

- **Concept A:** the appointment book is the primary organiser. On the public site, a ruled "page from Sheko's appointment book" shows real next openings and links straight into the booking flow. A second device, the **timing strip** (travel → setup → makeup → pack-down → travel, with a ready-by marker), recurs in booking review, confirmation, Today, booking record and calendar panel; on the calendar it appears as hatched buffers.
- **Public:** typographic "Sheko" wordmark, decision-ordered sections (when → services → where → how → policies), every price and policy marked as an example, no invented testimonials or photos. The booking wizard is one page with a sticky review column on desktop.
- **Operational navigation:** a quiet sidebar on desktop and a bottom tab bar on mobile. Today is the first screen: counts link to filtered lists; Next up shows leave-by, balance and last look; then requests, travel and payment exceptions.
- **Calendar:** artist lanes, dashed pending requests, grey blocks, and a side panel that keeps position. Week view and agenda are included; phones always show the agenda.
- **Bridal:** a Checks panel with plain-language issues and a one-click suggestion, with save controls beside it. The timeline has artist lanes, a ready-by line and a touch-up buffer; on mobile it becomes chronological cards.
- **Mobile:** every principal flow works at 375 px without horizontal page scroll; touch targets are at least 44 px.

## 8. Assumptions and deviations

- **Deviation:** PostgreSQL 16 replaced SQLite at Oudo's request; on 9 December 2026 the database moved to MySQL/MariaDB for Hostinger (see §14 and `docs/PEL_STATE.md` D22). A Docker compose file (MariaDB) is included.
- Provisional business rules, all marked as demo: uniform hours 09:00–22:00; 24 h notice for online requests; 120-day horizon; 30-minute start grid; 25 % deposit rounded up to the pound; 14-day cancellation; balance due on the day; travel zones from Maadi with one-way minutes and fees; party changeover 10 min; touch-up buffer 15 min; maximum party size 6; prices (bridal 8,000 + 1,200 per guest, trial 2,000, engagement 4,500, soirée 2,500, guest 1,500, lesson from 3,000, editorial on request).
- Pending requests do not reserve capacity. Travel is counted studio↔venue on both sides. A party's window is max(bride, guests × guest duration) with an assistant present.
- Assistants are scheduling resources only. There is a single owner account with a demo passcode.
- The full decision log (D1–D17) is in `docs/PEL_STATE.md` §3.

## 9. Known issues and limitations

- `npm audit`: GHSA-7589-6fvf-x4pw in `effect` via Prisma 7's `@prisma/config`; the only automated fix is a breaking downgrade. Not applied.
- No screen-reader testing; Chromium only; no tablet widths tested; settings forms are not covered by e2e.
- Arabic copy needs native review, especially the assistant phrasing and the feminine hero line.
- Functional gaps (by design for the demo): no assistant logins or MFA, no expiring holds, waitlist or no-show, no invoices or exports, no inquiry pipeline or reminders, no add/remove-participant UI in the bridal planner, no rate limiting, travel by zone estimates. The full list is in `docs/PEL_STATE.md` §7; the workbook reconciliation is in `docs/PRODUCT_SPEC.md` §7.

## 10. Documentation

`README.md` · `AGENTS.md` · `docs/PEL_STATE.md` · `docs/PRODUCT_SPEC.md` · `docs/DESIGN_SPEC.md` · `docs/DEMO_GUIDE.md` · `docs/QA_REPORT.md` · `docs/CLAUDE_HANDOVER.md` · `docs/screenshots/` · `docs/brochure/README.md`

## 11. Recommended next action

1. Run an independent PEA-X review on the candidate revision. Priorities: the booking and ledger transactions (`domain/bookings.ts`, `domain/ledger.ts`, migration constraints), access enforcement (`server/actions/owner.ts`, `server/auth/session.ts`, `proxy.ts`), and the assistant's grounding rules (`server/assistant/simulated.ts`).
2. Coordinate UX refinement with a native Arabic reviewer, and run a screen-reader pass.
3. Prepare the prospect meeting: confirm the research report's "six decisions" with Sheko (services/prices, venues and travel, deposit and refund terms, who verifies payments, notes and photos, phone and WhatsApp setup), then replace the demo defaults through Settings.
4. Decide whether to authorise the next increment, e.g. inquiry capture + WhatsApp handoff, receipts, assistant accounts, or a hosted demo. Deployment and any live integration need separate authorisation.

## 12. Demo readiness

**Ready for independent review.** All feature IDs are implemented (AI-01 simulated by design), all thirteen acceptance checks pass with automated evidence, and the documented setup works from a clean clone. Outstanding items are review activities and prospect confirmations; none block the demo.

## 13. Follow-up after the handover (29 November 2026)

- **Branches.** `main` was created from `3b3ce1b` at Oudo's request. Deleting `ccr-4febb8cd-5v0sx1` was refused by the session's Git proxy (HTTP 403); delete it on GitHub once the follow-up PR is merged.
- **Night mode (new).** Token-based theme for the whole app: moon/sun switch in every header, device preference when no choice is stored, the `theme` cookie read on the server (no flash), contrast re-measured (`docs/DESIGN_SPEC.md` §2, decision D18).
- **Fixes found while capturing the brochure** (QA report §7): the timing-strip "Ready by" label pushed phone layouts 16 px past the screen, and the e2e overflow check could not see it under mobile emulation (both fixed); the assistant's notes were English-only in the Arabic workspace (now follow the interface language, D19); English notes were reordered inside Arabic pages (typed text now isolated, D20).
- **Client brochure.** `npm run brochure:capture` + `npm run brochure:build` produce a 10-page bilingual A4 PDF from the running app (Roboto/Cairo, both embedded). Portfolio photos, screenshots and the PDF stay out of git (`docs/brochure/README.md`, D21). The PDF was delivered to Oudo directly.
- **Verification:** lint 0 · typecheck clean · Vitest 73/73 · build OK · Playwright 19/19 · `npm audit` unchanged.

## 14. Live on Hostinger (9 December 2026)

- Moved to MySQL/MariaDB (D22) and deployed as a Hostinger Node.js web app on the eagleeyeco.ae Business plan: https://gifted-darkred-grouse-45.hostingersite.com (free subdomain; a custom domain can be attached in hPanel).
- Owner sign-in uses a new passcode (hint hidden); Oudo holds it. The demo data is seeded at each build and anchored to that day.
- Details and live checks: `docs/QA_REPORT.md` §8.

