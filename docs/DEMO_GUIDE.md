# MAS — Demo guide (5–7 minutes)

Every step below is exercised by the automated walkthrough (`tests/e2e/walkthrough.spec.ts`). Names, prices and venues are synthetic.

## Before the meeting (2 minutes)

```bash
docker compose up -d                 # PostgreSQL
npm run demo:reset -- --yes          # fresh synthetic data anchored to today (local only)
npm run build && npm start           # http://localhost:3000
```

- Open two browser tabs: **A** = `http://localhost:3000/` (customer), **B** = `http://localhost:3000/login` (Sheko).
- Sign in on tab B with the demo passcode **`sheko-demo`** (shown on the login page).
- Optional: a phone or a 390 px responsive view for the mobile moments; the **العربية** button switches language anywhere.

The seeded day ("baseline" = the reset date, Cairo time) contains: two appointments today, three pending requests, a confirmed bridal party of four in 4 days with a deliberate scheduling clash, a returning client (Salma Adel) with two recorded looks, and the reference finance booking (Hana Mostafa, wedding in 6 days).

## Scene 1 — Public booking (≈1 min) · tab A

1. Point out the **Next openings** page from the appointment book: real open times, tappable. Mention that prices and policies are marked as examples.
2. Click **Request a booking** → choose **Bridal makeup** → **At the studio in Maadi**.
3. Enter a **ready-by time** (e.g. 5:00 pm) — explain that it filters the times that can finish before it.
4. Pick a day roughly a week ahead in the date strip; the starred time is the **best fit for the ready-by time**.
5. The review column shows the **timing strip** (setup → makeup → ready-by) and the itemised estimate with the 25 % deposit.
6. Enter a name and an Egyptian mobile (e.g. `0100 555 0177`) → **Send booking request** → note the **reference** (`SMA-11xx`) and "Pending — awaiting Sheko's confirmation".

*Optional:* choose **At my home, hotel or venue** and an area such as New Cairo to show travel time and fee being added, or set party size to 4 to show the guest line and parallel timing.

## Scene 2 — Sheko's workspace (≈1.5 min) · tab B

1. **Today**: greeting, counts (Pending / Today / Payments), **Next up** with leave-by, balance and the client's last look; requests waiting; travel ahead; payment exceptions.
2. Click **Pending** (or *Bookings → Pending request*) and open the new request.
3. The **Slot check** says the time is free. The confirm form is prefilled: agreed price **EGP 8,000**, deposit **EGP 2,000**, InstaPay. Add a transfer reference → **Confirm**.
4. The money card now shows **Cash collected EGP 2,000 · Outstanding EGP 6,000**.
5. Open **Calendar** on that date: the booking appears in Sheko's lane with hatched setup time; click it to see the side panel (the calendar keeps its place).

*Conflict moment (30 s, optional):* open **Bookings → Pending → Nada Waleed** (SMA-1013). The slot check shows it overlaps the confirmed bridal party SMA-1012 with exact times, and offers alternatives. Click **Confirm** to show it is refused, then click an alternative (e.g. 5:00 pm) → **Confirm** succeeds.

## Scene 3 — Bridal coordination (≈1 min)

1. **Bridal → Mariam Fathy** (party of 4). Ready-by **4:00 pm** (photographer).
2. The **Checks** panel shows **1 conflict**: Mariam and Yasmin overlap on Sheko by 30 min. The timeline shows both lanes, the ready-by line and the touch-up buffer.
3. Click **Apply suggestion** ("Move Yasmin Khaled to Nour (assistant) at 3:00 pm") → **No conflicts** → **Save schedule**. Reload to show it persisted.
4. Mention that any party booking can generate a draft run-of-show (**Plan the bridal party** on the booking).

## Scene 4 — Returning client (≈45 s)

1. **Clients** → search **Salma** → **Salma Adel** (returning).
2. The latest look, **Soirée — rosy bronze**, shows the **lip shade** (Mauve Dusk 12 + Rose liner 03), base shade **240 W**, products by area and the **requested adjustments** from last time; the earlier engagement look is below. Private notes are owner-only.
3. **Edit look** → change the lip shade → **Save**; or **Save as new version** to keep history.

*Trial example:* **Hana Mostafa** has trial v1 (feedback: wing too sharp) and v2 (approved for the wedding).

## Scene 5 — Financial overview (≈1 min)

1. **Bookings → Hana Mostafa** (SMA-1015, wedding). The money card separates:
   - **Agreed** EGP 8,000 · **Cash collected** EGP 2,000 · **Outstanding** EGP 6,000
   - **Attributable expenses** EGP 1,200 · **Estimated contribution** EGP 6,800 (agreed − expenses — *not* cash).
2. **Record payment** → try **10,000** → refused (more than outstanding). Enter **3,000** → **Record** → outstanding **EGP 3,000**; the ledger shows the entry.
3. **Finances**: booked value, cash collected, outstanding and contribution by period; click an outstanding row to drill into its booking.

## Scene 6 — AI assistance (≈1 min)

1. **Assistant** (labelled **Simulated AI** — deterministic rules, nothing leaves the app).
2. Click the sample **Party of four** → **Draft reply**. The draft prices the party from configured rates (EGP 8,000 + 3 × EGP 1,200), checks the actual calendar for the date, and lists the **information used**.
3. Edit a sentence → **Copy reply** (saved to history as *Copied · Edited*).
4. Try **Not offered** (hair and hijab): the draft does not invent a price and shows the guardrail. Try an Arabic sample to show Sheko's voice in Arabic.

## Arabic, mobile and night mode (≈45 s, optional)

Switch to **العربية** on a 390 px view: the public page, booking form and workspace mirror to RTL; amounts read `8,000 ج.م`; references and phone numbers stay left-to-right; English notes (venues, look details) keep their own word order; owner buttons read **أكّد الحجز**, **سجّل دفعة**, greeting **صباح الخير يا شيكو** (or **مساء الخير** later in the day). In Arabic, the assistant's *information used* list is in Arabic too, even for an English message.

Tap the **moon** button in any header for night mode (the sun switches back); the choice is remembered on that device. Without a choice, the app follows the phone's own dark setting.

## Reset and recovery

| Situation | Action |
|---|---|
| Start fresh / "today" no longer matches | `npm run demo:reset -- --yes` (local only; wipes every row and re-seeds) |
| Refresh fixtures but keep demo-created records | `npm run db:seed` |
| Pin the calendar to a date | `DEMO_BASELINE=2026-12-01 npm run demo:reset -- --yes` |
| Signed out / session lost | `/login`, passcode `sheko-demo` |
| A time shows "no longer available" | Expected when the slot was taken or is inside the 24 h notice window; pick an offered alternative |
| Seeding reports an overlap | A demo-created confirmed booking overlaps a fixture after a baseline change — run the reset |
| Database not reachable | `docker compose up -d`, check `DATABASE_URL` in `.env` |
| Port 3000 in use | `npm start -- -p 3001` |
