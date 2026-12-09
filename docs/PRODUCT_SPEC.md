# MAS — Product specification (demo)

**Product:** Makeup Artist Management System (MAS) · **Prospect:** Sheko Make-up Artist, Maadi, Cairo · **Stage:** functional client demo · **Data:** synthetic only

## 1. Purpose

Show Sheko, with his own (provisional) brand, how one connected system can replace WhatsApp threads, a paper diary and spreadsheets for: booking requests, double-booking prevention, deposits and balances, booking income and costs, returning-client look history, bridal-party coordination and repetitive price/availability questions.

## 2. Users and access

| Role | Access in this demo |
|---|---|
| Public customer | Landing page, services/prices/areas, live bookable start times, booking request, tokenised confirmation page. Sees no other customer's data. |
| Owner (Sheko) | Everything under `/app`. Signs in with the demo passcode; the session is a random token stored hashed in the database. Every page and server action re-checks the session on the server. |
| Assistant | A **scheduling resource** ("Nour (assistant)") assignable to bridal-party participants. No login (future: OPS08/TEAM). |

## 3. Feature contract

| ID | Feature | What the demo does |
|---|---|---|
| BK-01 | Public booking requests | Service → studio/on-location (area + address) → party size and ready-by (bridal) → date strip with open-day counts → live start times grouped by morning/afternoon/evening, with the best fit for the ready-by marked → details → review (timing strip, itemised estimate, deposit) → request. Server re-validates everything and re-checks the slot; on a race it returns alternatives. Creates a **pending** booking with a reference (`SMA-11xx`) and an unguessable confirmation token. |
| BK-02 | Smart calendar & availability | Day view with parallel artist lanes, week view, agenda (mobile and desktop), contextual side panel (`?booking=`) that keeps position. Working hours, blocked periods, per-service duration/setup/pack-down, per-area travel estimates, conflict detection with reasons, nearest alternatives. |
| BK-03 | Booking lifecycle | Pending → Confirmed → In progress → Completed; Pending/Confirmed → Cancelled. Confirm (with agreed price and optional deposit), reschedule, start, complete, cancel (reason required). Full history of every change. |
| CL-01 | Client CRM & look history | Directory with name/phone search, returning-client marker, profile (skin type, notes, preferences, owner-only private notes), look records with finish/coverage/skin prep/lip shade, products & shades by area, trial feedback, requested adjustments, versions; edit or save as new version. |
| BR-01 | Bridal party management | Run-of-show per party: lanes per artist, participant blocks, ready-by line, touch-up buffer, live checks (overlap, short changeover, short slot, missed ready-by, no touch-up buffer), one-click deterministic suggestion, save (persisted, re-validated server-side). Mobile shows a chronological list. Draft plan can be generated from any party booking. |
| FIN-01 | Financial management | Quote lines (service, guests, travel), agreed price, append-only ledger (deposit, payments, refunds linked to receipts), methods and references, attributable expenses, derived cash collected / outstanding / contribution, finance overview by period with drill-down. |
| AI-01 | AI-assisted communications | **Simulated AI** (deterministic rules) drafts an editable WhatsApp-style reply grounded in the configured catalogue, policies and live availability; shows the information used, interpretations, clarifying questions and guardrails; copy to clipboard; history. No message is sent. |
| CFG-01 | Business settings | Display name & tagline (EN/AR), default visitor language, services & prices (incl. per-guest price, pricing type, durations, studio/on-location, public/active), working hours, booking rules & buffers, travel zones, team resources, deposit/cancellation/balance policies (EN/AR), blocked periods. All marked as demo defaults. |
| UX-01 | Responsive & bilingual | English and Arabic with real `lang`/`dir`, logical CSS properties, Arabic typefaces, LTR isolation for phones/amounts/references, direction isolation for typed text, day and night themes (switch in every header, or the device setting), keyboard focus, touch targets ≥ 44 px, reduced motion. Verified at 1440, 390 and 375 px. |

## 4. Business rules (deterministic)

### Time and money
- Instants are stored as `DATETIME(3)` in UTC; all calendar decisions use Africa/Cairo wall time (DST-aware).
- Money is integer piastres. Displayed as `EGP 8,000` (EN) / `8,000 ج.م` (AR) with Latin digits for legibility next to phone numbers and references.

### Occupied interval
```
travel out → setup → service → pack-down → travel back
```
- Setup and pack-down come from the service; travel is the one-way estimate of the chosen area (0 in the studio) and is counted on both sides (conservative studio↔venue model).
- Intervals are half-open: a booking ending at 18:15 and one starting at 18:15 do not conflict.

### Party timing
- Bride on the lead artist; guests on the assistant **in parallel** when an assistant is active → service window = max(bride duration, guests × guest duration). Without an assistant, guests follow sequentially.
- Example: party of 4 = max(120, 3 × 45) = **135 min**.

### Bookable start (public)
A start is offered only if the whole occupied interval lies inside working hours, overlaps no confirmed/in-progress booking and no blocked period of the lead artist, is at least the minimum notice (24 h) away, is within the booking horizon (120 days), and — when a ready-by time is given — the service ends by it. The recommended start is the latest one that leaves the touch-up buffer (15 min) before the ready-by time.

### Capacity and concurrency
- **Pending requests do not reserve capacity.** Only Confirmed and In-progress bookings occupy time; two customers may request the same slot, only one can be confirmed.
- Confirming, rescheduling and saving a bridal schedule each run in one READ COMMITTED transaction that locks the artist's resource row (`SELECT … FOR UPDATE`), re-checks conflicts, then writes. MySQL/MariaDB have no exclusion constraint, so this lock is the guarantee: concurrent confirmations queue, and the later one sees the earlier and is refused. Tests race two and four simultaneous confirmations of one slot and fail if the lock is removed. The demo seed checks its own fixtures for overlaps.
- The owner may confirm inside the minimum notice period; past times, overlaps, blocks and outside-hours placements are refused with reasons and nearest alternatives. A missed ready-by is reported but does not block.
- Cancellation releases capacity immediately (only Confirmed and In-progress bookings occupy time); payments and history remain.

### Lifecycle
| From | Allowed to |
|---|---|
| Pending | Confirmed, Cancelled |
| Confirmed | In progress, Completed, Cancelled (and reschedule) |
| In progress | Completed |
| Completed / Cancelled | — (terminal) |

### Money
- Ledger entries are append-only: **Deposit**, **Payment**, **Refund** (refunds optionally linked to a receipt and always need a reason).
- Cash collected = deposits + payments − refunds. Outstanding = agreed − collected (≥ 0; 0 when cancelled). Contribution = agreed − attributable expenses (cancelled: collected − expenses).
- Rejected: non-positive or fractional-piastre amounts, payments above the outstanding balance, a second deposit, payments on cancelled bookings, payments before confirmation (except the deposit), refunds above the money held (or above the linked receipt's remainder), an agreed price below money already collected. Ledger writes lock the booking row, so a double-submitted payment cannot be recorded twice.
- Default deposit: 25 % of the quoted total, rounded up to a whole pound (demo policy).
- Reference example (seeded, Hana Mostafa): agreed **8,000**, deposit **2,000**, outstanding **6,000**, expenses **1,200** (assistant 700 + lashes 300 + products 200), contribution **6,800**.

### Bridal checks
| Code | Severity | Rule |
|---|---|---|
| RESOURCE_OVERLAP | error | Two participants on the same artist overlap |
| CHANGEOVER_SHORT | error | Gap between consecutive participants on one artist < changeover (10 min) |
| DURATION_SHORT | error | Planned minutes < the service's duration |
| MISSES_READY_BY | error | Finishes after the event's ready-by |
| NO_TOUCHUP_BUFFER | warning | Finishes inside the final touch-up buffer (15 min) |

Suggestion: for the latest participant in error, try every artist and 5-minute start that finishes before the touch-up buffer; choose fewest remaining errors, then least disruption (switching artist ≈ a one-hour move). Saving updates the booking's occupied window to the plan's envelope and is refused if that would overlap another confirmed booking of the lead artist.

### Assistant grounding
- The provider receives only a server-built context: public active services and prices, travel zones, policies, team size, and functions that compute **public** availability.
- Prices are stated only for a matched configured service (or the configured featured list); availability only for an explicit date, with the times actually open; "next <weekday>" is read as the first upcoming one and shown as an interpretation.
- Missing date, service, party size, ambiguous "7" (morning/evening), week-only dates and day/month order trigger clarifying questions. Unknown services (hair, hijab, nails) are acknowledged without price or availability.
- Arabic replies speak in Sheko's masculine first person (أنا متاح، محتاج) and address the customer with «حضرتك».
- The notes beside a draft (information used, guardrails) are written in the language of Sheko's interface, whatever the reply language, and quote the client's own words for a date ("next saturday", «الخميس الجاي»).

## 5. Demo scope and boundaries

In scope: everything in §3 as a demo with persistent MySQL/MariaDB data, run locally or on Hostinger.
Out of scope (separate authorisation): deployment, live WhatsApp, payments, maps, production AI, real customer data, email/SMS.

## 6. Future roadmap

| Area | Candidates |
|---|---|
| Messaging | WhatsApp Business Platform (templates, opt-in/out, 24 h window, delivery states), reminders |
| Payments | Paymob/hosted checkout, transfer verification queue, receipts and invoices, cash close and accountant export |
| Scheduling | Live maps/travel times, job-to-job travel, expiring holds, waitlist, client self-reschedule links, external calendar busy times, chairs/rooms |
| Team | Assistant/freelancer accounts with limited briefs, skills and levels, payouts and commissions |
| Clients | Inquiry pipeline with next actions and lost reasons, consent and channel preferences, photo permissions, data requests and retention |
| AI | Production provider behind the existing `ReplyProvider` contract, pilot metrics (edit rate, errors, time saved), voice-note capture |
| Kit | Inventory, expiry, usage per job, replenishment |
| Operations | Multi-location, accounting integration, Excel import with reconciliation, exports/restore, PWA/offline day sheet, MFA and audit log for settings |

## 7. Reconciliation with the 80-feature workbook

Status: **Done** = demonstrated; **Partial** = core behaviour present, named gaps; **Backlog** = not in the demo. R = release in the workbook.

| ID | R | Status | Notes |
|---|---|---|---|
| OPS01 Studio settings & language | R1 | Done | EGP, Africa/Cairo, EN/AR settings and previews |
| OPS02 Owner access & recovery | R1 | Partial | Passcode, hashed DB sessions, sign-out invalidation. No MFA or recovery flow |
| OPS03 Change history | R1 | Partial | Booking/payment/expense/schedule history with actor and time. No settings audit |
| OPS04 Excel import preview | R1 | Backlog | |
| OPS05 Migration reconciliation | R1 | Backlog | |
| OPS06 Exports & restore | R1 | Backlog | Owner JSON listing only |
| OPS07 Retention & data requests | R1 | Backlog | |
| OPS08 Roles & restricted views | R2 | Backlog | |
| CRM01 Client record & visit history | R1 | Done | Phone/name search; shared phone keeps separate records |
| CRM02 WhatsApp inquiry capture | R1 | Partial | Source recorded on bookings; no manual inquiry form |
| CRM03 Inquiry pipeline & next action | R1 | Partial | Pending-request queue on Today/Bookings; no stages or lost reasons |
| CRM04 Public inquiry & services page | R1 | Done | |
| CRM05 Channel preferences & opt-outs | R1 | Backlog | |
| CRM06–07 | R2 | Backlog | |
| CAT01 Service menu & variants | R1 | Done | Duration, setup, pack-down, fixed/from/quote, studio/on-location, public/active |
| CAT02 Tiers, extras, bundles | R1 | Partial | Per-guest add-on only |
| CAT03 Travel & time surcharges | R1 | Done | Zone fee line; unknown/outside area → quote |
| CAT04 Policy & deposit rules | R1 | Partial | Configurable deposit % and policy texts; no per-service policies or versioning |
| CAT05 Commercial rate cards | R2 | Backlog | |
| BOOK01 Working hours & closures | R1 | Done | Owner sees the reason each start is unavailable (reschedule picker) |
| BOOK02 Simple self-booking | R1 | Done | Request + owner confirmation |
| BOOK03 Travel-aware slots | R1 | Done | Area estimates on both sides; rescheduling rechecks |
| BOOK04 Expiring holds & conflict checks | R1 | Partial | Race-safe confirmation + DB constraint; no expiring holds |
| BOOK05 Booking status & exceptions | R1 | Partial | All statuses except no-show |
| BOOK06 Reschedule/cancel by link | R1 | Backlog | Owner-side reschedule/cancel only |
| BOOK07 Mobile agenda & arrival details | R1 | Done | Agenda, leave-by, address, contact, balance |
| BOOK08–09 | R2 | Backlog | |
| CX01 Private booking page | R1 | Partial | Tokenised read-only confirmation; no expiry/revocation |
| CX02 Quote acceptance | R1 | Backlog | |
| CX03 WhatsApp handoff & reminders | R1 | Partial | Copy-ready drafts; no reminders |
| CX04 Intake & prep instructions | R1 | Partial | Free-text notes only |
| CX05–06 | R2 | Backlog | |
| LOOK01 Look card & product notes | R1 | Done | With versions |
| LOOK02 Photo & portfolio permissions | R1 | Backlog | No photos in the demo |
| LOOK03 Trial linked to event | R1 | Partial | Trial versions + approved flag; booking shows the latest approved look |
| LOOK04–05 | R2 | Backlog | |
| EVT01 Event brief & party roster | R1 | Partial | Participants, venue, ready-by; no separate payer/organiser |
| EVT02 Manual run sheet & deadlines | R1 | Done | BR-01 |
| EVT03 Day-of brief & packing list | R1 | Backlog | |
| EVT04 Parallel artist & chair scheduling | R2 | Partial | Artist lanes; no chairs |
| EVT05–07 | R2/R3 | Backlog | |
| TEAM01 Named helper on a job | R1 | Partial | Assistant as assignable resource; no limited brief |
| TEAM02–05 | R2/R3 | Backlog | |
| FIN01 Itemised estimates | R1 | Partial | Service/guests/travel lines + deposit; no discount, tax, numbering or expiry |
| FIN02 Booking ledger & deposits | R1 | Done | |
| FIN03 Cash & transfer verification | R1 | Partial | Method + reference; no pending-verification state |
| FIN04 Refunds & cancellation charges | R1 | Done | Linked to receipt, reason required, cannot exceed money held |
| FIN05 Invoice & receipt | R1 | Backlog | |
| FIN06 Expenses & direct job cost | R1 | Done | |
| FIN07 Cash close & accountant export | R1 | Backlog | Method breakdown only |
| FIN08–12 | R2/R3 | Backlog | |
| KIT01–04 | R2/R3 | Backlog | |
| INS01 Daily action queue | R1 | Done | Today |
| INS02 Bookings, collections & balances | R1 | Done | Finances with drill-down |
| INS03–04 | R2 | Backlog | |
| AI01 Inquiry drafting pilot | R1 | Partial | Entities extracted and shown; not saved as an inquiry |
| AI02 Grounded reply copilot | R2 | Done (simulated) | Brought forward as the AI-01 demo |
| AI07 AI pilot controls & quality | R1 | Partial | Provider switch, draft history with edited flag; no metrics |
| AI03–06, AI08 | R2/R3 | Backlog | |
