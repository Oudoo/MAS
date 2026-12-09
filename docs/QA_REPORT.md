# MAS — QA report

**Revision verified:** `5a1caa2` (branch `ccr-4febb8cd-5v0sx1`) · **Date:** 29 November 2026 · **Demo baseline:** 2026-11-29 (Africa/Cairo)

## 1. Environment

| Item | Version |
|---|---|
| OS | Ubuntu 24.04 (container) |
| Node.js / npm | 22.23.5 / 10.9.9 |
| PostgreSQL | 16.15 (local cluster; `mas_demo`, `mas_test`, plus `mas_clean_check` for the clean-install check) |
| Browser | Chromium build 1243 via Playwright 1.63.0 (headless) |

## 2. Commands and results (final run on the verified revision)

| # | Command | Exit | Result |
|---|---|---|---|
| 1 | `npm run lint` | 0 | ESLint: 0 errors, 0 warnings |
| 2 | `npm run typecheck` | 0 | `next typegen` + `tsc --noEmit`: no errors |
| 3 | `npm test` | 0 | **6 files, 71 tests passed** (unit 39 · integration 32) in ≈8 s |
| 4 | `npm run build` | 0 | Next.js production build; 22 routes, all dynamic |
| 5 | `npm run screenshots` (= `test:e2e` + capture) | 0 | **17 Playwright tests passed** across 4 projects in 40.4 s; 25 screenshots written |
| 6 | `npm run verify:restart` | 0 | `PASS — SMA-1101 persisted across the restart.` |
| 7 | Fresh clone: `npm ci` → `cp .env.example .env` → `npm run setup` → `npm run build` → `verify:restart` | 0 each | `npm ci` 13 s; migrate + seed OK; build OK; `PASS — SMA-1100 persisted across the restart.` |
| 8 | `npm run db:seed` ×2, `DEMO_BASELINE=… db:seed`, `demo:reset` (no flag / `--yes`) | 0 / 2 / 0 | Idempotent counts (13 clients, 16 bookings, 15 ledger entries); re-baselining works; reset refuses without `--yes` |
| 9 | `npm audit` | 1 | 3 "high" findings — one advisory, see §6 |

Vitest files (from `vitest list`): `tests/unit/time-money-phone` 10 · `scheduling` 12 · `finance-bridal` 8 · `assistant` 9 · `tests/integration/bookings` 14 · `records` 18.

Playwright projects: `desktop-1440` (1440 × 900, 11 tests) · `mobile-390` (390 × 844 touch, 2) · `mobile-375` (375 × 812 touch, 2) · `arabic-375` (375 × 812, `lang=ar`, 2).

Skipped: none. Unexecuted: screen-reader testing, tablet viewports, Safari/Firefox engines, load testing.

## 3. Acceptance mapping

| Check | Evidence | Result |
|---|---|---|
| **AT-01** Public request persists and appears after refresh | Integration `AT-01 …` (3 tests: persisted pending booking + event, server validation, shared-phone separation); e2e Scene 1 → Scene 2 reloads the pending list and opens the new request | Pass |
| **AT-02** Confirmation respects occupied slots, durations, buffers | Integration: studio 17:00 free but 17:30 blocked by setup/pack-down; on-location 17:00 blocked by 45 min travel; blocked day reports FULL; free request confirms with deposit. Unit: research example (prior job 16:30 + 35 min travel + 10 min setup → earliest finish 18:15), half-open intervals, hours/notice/blocks | Pass |
| **AT-03** Conflicting confirmation gives actionable feedback, creates nothing | Integration: Nada vs SMA-1012 → `SLOT_CONFLICT` with reference, times and alternatives, booking stays pending, no payment; two simultaneous confirmations → exactly one succeeds; direct write bypassing the service is rejected by the PostgreSQL exclusion constraint. E2e: conflict panel, refused confirm, alternative → confirm | Pass |
| **AT-04** Reschedule updates calendar; cancel releases capacity, keeps history | Integration: reschedule updates occupied window + history; refuses an occupied time; cancel keeps payments/history and the freed time can be booked and confirmed; state machine enforced. E2e: reschedule shows on the new day; cancel removes it from the calendar, ledger retained | Pass |
| **AT-05** Returning client's look retrieved and editable | Integration: latest look, lip shade, base shade, approved trial v2; update and new version. E2e Scene 4: search → profile → lip shade/products/adjustments → edit persists after reload | Pass |
| **AT-06** Bridal assignments, conflicts, deadlines persist | Unit: overlap, changeover, short slot, missed ready-by, suggestion. Integration: seeded clash detected, suggestion = Yasmin → Nour, saved plan has 0 errors and moves the booking envelope; missed deadline and short slot flagged; plan that would overlap another confirmed booking refused; plan drafted from a public party request has no conflicts. E2e Scene 3: apply suggestion, save, reload | Pass |
| **AT-07** Deposits, payments, refunds, balances, expenses | Unit: reference example 8,000 / 2,000 / 6,000 / 1,200 / 6,800 and rule errors. Integration: further payment → 3,000 outstanding; overpayment, second deposit, cancelled booking, negative amount rejected; refund against receipt; expense changes contribution; concurrent double payment recorded once. E2e Scene 5 | Pass |
| **AT-08** Assistant uses configured info, supports editing, no unsupported claims | Unit (parsing, party pricing, per-person groups, full day, no trial configured, ready-by filter, Arabic voice). Integration: price follows a settings change (8,000 → 8,500); availability only for explicit dates; "next week" asks which day; hair/hijab guardrail; vague message asks for details with no price; ready-by 4 pm → every offered start finishes by 4 pm; Arabic reply; edited final text stored. E2e Scene 6: grounded party quote, sources, edit, clipboard copy, history "Copied · Edited", guardrail | Pass |
| **AT-09** Server-side access boundaries | Integration: owner server actions return `UNAUTHORIZED` without or with a forged session and change nothing; succeed after sign-in; invalid amount rejected. E2e: `/app/*` redirects to login with `next`; `/api/owner/bookings` 401 without/forged cookie, 200 after sign-in; sign-out revokes; public availability JSON contains no names/references; confirmation link with a wrong token shows nothing | Pass |
| **AT-10** Desktop and mobile | E2e on 1440, 390 and 375: public request completes; owner Today with tab bar, agenda → side panel, payment by touch, bridal list view; no horizontal page overflow on 9 routes | Pass |
| **AT-11** Arabic RTL | E2e `arabic-375`: `html[lang=ar][dir=rtl]`, Arabic hero, Arabic booking request (Arabic-Indic phone digits accepted) and confirmation, references isolated LTR, owner greeting «يا شيكو», masculine buttons «أكّد» / «ألغِ الحجز», `ج.م` amounts, Arabic bridal checks, Arabic assistant draft (RTL, «حضرتك»); no overflow | Pass |
| **AT-12** Install, initialise, seed, build, run | Fresh clone with documented commands (row 7) | Pass |
| **AT-13** Persistence after restart | `verify:restart` on the demo DB and on the clean clone; integration re-reads through a second connection | Pass |

## 4. Browser observations (from screenshots and runs)

- Desktop: Today, calendar lanes with hatched buffers and dashed pending requests, booking record with slot check and money card, bridal timeline with ready-by line and touch-up buffer, client look cards, finances and assistant all render without console errors.
- Mobile: booking wizard stacks steps with the review last; day strip scrolls to the selected day; owner tab bar stays reachable; calendar switches to the agenda.
- Arabic: mirrored layouts, Arabic typefaces and line-height, timing strip flows right-to-left, Latin client names display correctly inside Arabic text.

Issues found and fixed during verification: grid children overflowing at 390/375 px (date strip / table min-content), a self-referencing `aria-labelledby` on the money card, sticky bridal save bar overlapping rows, truncated time inputs, synchronous `setState` in wizard effects, `cancelBooking` throwing synchronously, fixture requests timestamped in the future, Friday hours contradicting fixtures, the assistant reading "احنا ٤ بنات" as 5 people and quoting the bridal-party rate for a soirée group, and the assistant offering start times after a stated ready-by time.

## 5. Screenshots

`docs/screenshots/` (captured at device scale factor 2 by `npm run screenshots`):

| File | Shows |
|---|---|
| `01-public-home-desktop.png` | Landing page with live "Next openings" |
| `02-public-booking-desktop.png` | Booking wizard with ready-by, recommended time, timing strip, estimate (full page) |
| `03-public-confirmation-desktop.png` | Request received with reference |
| `04-owner-today-desktop.png` | Owner agenda (Today) |
| `05-owner-calendar-day-desktop.png` | Day calendar with side panel |
| `06-bridal-timeline-conflict-desktop.png` / `07-…-resolved-desktop.png` | Run-of-show before and after resolving the clash |
| `08-client-profile-look-desktop.png` | Returning client's look history |
| `09-finance-booking-summary-desktop.png` | Booking money card (8,000 / 2,000 / 6,000 / 1,200 / 6,800) |
| `10-finances-overview-desktop.png` | Finances overview |
| `11-ai-response-composer-desktop.png` | Assistant draft with sources |
| `12-conflict-alternatives-desktop.png` | Conflict feedback with alternatives |
| `13/14-public-*-mobile-{390,375}.png`, `15-owner-today-mobile-*`, `16-bridal-mobile-*` | Mobile public and owner screens |
| `17-arabic-public-home-mobile.png` … `21-arabic-assistant-mobile.png` | Arabic mobile interface |

## 6. Known issues and limitations

- **Dependency advisory:** `npm audit` reports GHSA-7589-6fvf-x4pw (ReDoS in `effect` ≤ 3.22, "high") through `prisma` → `@prisma/config` (Prisma 7.10.1). It sits in Prisma's configuration loader used by the CLI; the only automatic fix is a breaking downgrade to Prisma 6.12. Not addressed; re-check on the next Prisma release.
- **vitest 5.1.2** is four days old at pinning time: 5.1.0 triggers an npm 10 peer-resolution crash (`Cannot read properties of null (reading 'edgesOut')`) because a peer range resolves to 5.1.2.
- Accessibility verified through semantics, keyboard-reachable controls, focus styles, measured contrast and automated flows; **no screen-reader session** was performed.
- Only Chromium was exercised; Safari/WebKit and Firefox are unverified. Tablet widths were not tested.
- Arabic copy is draft Egyptian Arabic written for the demo and needs native review, particularly the assistant phrasing.
- Fixture client names are Latin-script; synthetic.
- See `docs/PEL_STATE.md` §7 for functional limitations (single owner account, pending requests do not hold capacity, studio↔venue travel model, no add/remove participant UI, no rate limiting, etc.).

## 7. Follow-up re-run (night mode, fixes, brochure pipeline)

Run on the follow-up commits on top of `3b3ce1b` (branch `ccr-4febb8cd-5v0sx1`, draft PR into `main`), same environment.

| # | Command | Exit | Result |
|---|---|---|---|
| 1 | `npm run lint` | 0 | 0 errors, 0 warnings (now including `scripts/brochure/`) |
| 2 | `npm run typecheck` | 0 | No errors |
| 3 | `npm test` | 0 | **6 files, 73 tests passed** (unit 41 · integration 32); `assistant` now 11 |
| 4 | `npm run build` | 0 | Production build OK |
| 5 | `npx playwright test` | 0 | **19 passed** in 22.3 s: `desktop-1440` 13 (adds `theme.spec.ts` ×2), `mobile-390` 2, `mobile-375` 2, `arabic-375` 2 |
| 6 | `npm audit` | 1 | Unchanged: the same 3 "high" findings (`effect` via Prisma); the new dev dependencies add none |
| 7 | `npm run brochure:capture` + `npm run brochure:build` | 0 | 20 screenshots; 10-page A4 PDF, 4.0 MB; fonts embedded (Roboto, Cairo, Instrument Serif); tagged; 10 bookmarks; contents links to pages 3–10; `tel:` link |

Not re-run: `verify:restart` and the clean-clone install (persistence and setup are untouched by these changes).

Issues found while capturing the brochure, all fixed and covered by tests:

- **Phone overflow from the timing strip.** With a ready-by time, the centred "Ready by" label pushed the booking page 16 px past a 390 px screen, in English and Arabic. The label now extends back over the strip near either end. The overflow check compared `scrollWidth` with `window.innerWidth`, which grows with overflowing content under mobile emulation, so the suite could not see it; it now compares with the device width, and the 390 px and Arabic flows book bridal with a ready-by time.
- **English assistant notes in the Arabic workspace.** "Information used" and guardrails were always English. They now follow the interface language (unit test + Arabic e2e assertion).
- **Reordered English notes inside Arabic pages** (e.g. ".available from 11:30 am", a venue's dash moving to the front). Typed text is isolated with `<bdi>`.

Night mode was checked visually in both languages on desktop and phone (the brochure's night-mode screenshots) and by `theme.spec.ts`: the switch applies instantly, survives reloads and sign-in, and the device preference applies when no choice is stored.

## 8. MySQL / MariaDB port and Hostinger deployment (9 December 2026)

Database moved from PostgreSQL to MySQL/MariaDB so the demo runs on Hostinger's Business web hosting (decision D22). Local runs on MariaDB 10.11.14:

| # | Command | Exit | Result |
|---|---|---|---|
| 1 | `npm run lint` | 0 | 0 problems |
| 2 | `npm run typecheck` | 0 | No errors |
| 3 | `npm test` | 0 | **6 files, 74 tests passed**; migration applied to `mas_test` on MariaDB |
| 4 | `npm run test:e2e` | 0 | **19 passed** (production build served against MariaDB) |
| 5 | Race tests with the resource lock removed (experiment, reverted) | 1 | Both race tests fail (two confirmations of one slot succeed), proving the lock is what prevents double booking |
| 6 | `next build --webpack` | 0 | 22 s locally; used on Hostinger after Turbopack's build stalled there |

The PostgreSQL exclusion-constraint test is replaced by a burst test (four simultaneous confirmations of one slot → exactly one confirmed) and a CHECK-constraint test.

Deployment to Hostinger (Business plan, eagleeyeco.ae account) on a free subdomain, https://gifted-darkred-grouse-45.hostingersite.com:

- Hostinger Node.js web app, Node 22, `build:hostinger` (migrate → seed → `next build --webpack`); database `u861666134_shekomas` created by Hostinger's website-database setup, which writes `DATABASE_URL` into the app environment.
- The first build (Turbopack) stalled at "Creating an optimized production build" until Hostinger timed it out; the webpack build completed in 38 s and was published.
- Live check (Playwright): `/`, `/book`, `/login` 200; `/app/*` redirects to login when signed out; sign-in with the owner passcode; Today, Calendar, Bookings, client record, bridal plan, Finances, Settings all 200; assistant draft generated; Arabic + night mode render; no page errors or 5xx.
- Environment: `DEMO_OWNER_PASSCODE` (not the local `sheko-demo`; held by Oudo), `HIDE_DEMO_PASSCODE=true`, `COOKIE_SECURE=true`, `ASSISTANT_PROVIDER=simulated`, plus the database variables.
