<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# MAS — notes for coding agents

Makeup Artist Management System demo for Sheko Make-up Artist (Maadi, Cairo). All data is synthetic.

- Stack: Next.js 16 (App Router, Turbopack) · React 19 · TypeScript strict · Tailwind CSS 4 · Prisma 7 + MySQL/MariaDB (`@prisma/adapter-mariadb`; Hostinger provides MariaDB).
- Business rules live in `src/server/domain/*` (pure rules in `scheduling.ts`, `finance.ts`, `bridal.ts`; DB services beside them). Pages and server actions stay thin.
- Every owner page calls `requireOwnerPage()`; every server action goes through `run()` in `src/server/actions/owner.ts`, which calls `requireOwner()`. `src/proxy.ts` is only an optimistic redirect.
- Money is integer minor units (piastres). Instants are `DATETIME(3)` in UTC; calendar logic uses `src/lib/time.ts` (Africa/Cairo).
- The CHECK constraints are hand-written SQL in the init migration; keep them when changing the schema. MySQL has no exclusion constraint: double booking is prevented by locking the resource row (`lockResource`) and re-checking overlaps in the same READ COMMITTED transaction. Any new write that creates or moves occupied time must do the same (the race tests in `tests/integration/bookings.test.ts` fail without it).
- Copy lives in `src/lib/i18n/en.ts` and `ar.ts` (typed against English). Owner-facing Arabic uses masculine forms for Sheko.
- Tests: `npm test` (unit + integration on the `*_test` database), `npm run test:e2e` (Playwright). The suites refuse to run against a database not named `*_test`. Do not use `prisma migrate reset`; use `migrate deploy` + `npm run demo:reset -- --yes` (local only).
- Keep `docs/` in step with behaviour changes.
