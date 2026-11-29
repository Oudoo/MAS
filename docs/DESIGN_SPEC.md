# MAS — Design specification

Approach: PDX Interface Design. Category: **Tool** (public site + working experience connected through the booking request and the owner sign-in).

## 1. Direction

**Concept A (implemented): appointment-book-first workspace with a connected public booking experience.**
Concept B (Kanban/event boards first) was set aside: Sheko's daily decisions are about time — who is next, when to leave, whether a slot is truly free — and a board hides time.

**Visual idea, as a drawable instruction:** *the appointment book doubles as the booking control.* A page of Sheko's book (warm paper, faint ruled lines, a brass margin rule) carries real open times that a visitor taps; the same ruled page frames the time picker and the sign-in card.

**Second recurring device: the timing strip.** Every appointment is drawn to scale as travel → setup → makeup → pack-down → travel, with a ready-by marker. It appears in the booking review, the confirmation, Today's "Next up", the booking record and the calendar side panel, and as hatched buffers on calendar blocks. It makes the invisible part of an appointment (travel and setup) visible to both customer and artist.

**Brand behaviour:** when a customer picks a start time, the strip draws in segment by segment (420 ms, staggered). Static and reduced-motion users see the finished strip immediately (`prefers-reduced-motion` collapses all animation).

## 2. Identity (provisional, to be confirmed)

| Token | Value | Use |
|---|---|---|
| Warm paper | `#FAF7F2` | Page background |
| Card | `#FFFDFA` | Surfaces |
| Primary ink | `#241E20` | Text, ready-by marker |
| Deep plum | `#69384A` | Primary actions, confirmed state, selected items |
| Muted brass | `#AF845E` (text variant `#7A5735`) | Ruled margin, eyebrows, travel hatch, accents |
| Status | ok `#2E6A4E`, warn `#8A5A12`, danger `#A3342F`, info `#2B5A70` | Completed, pending, conflicts/balances, in progress |

Measured WCAG contrast (on paper `#FAF7F2` unless noted): muted text 5.62:1 · secondary ink 9.32:1 · plum 8.68:1 · white on plum 9.27:1 · brass-ink 6.06:1 · danger 6.36:1 · warn on its tint 5.24:1 · ok on its tint 5.51:1 · muted on paper-2 5.20:1. Raw brass (3.13:1) is used only for rules, hatching and large display numerals (≥ 24 px, where 3:1 applies).

**Night mode.** The same tokens are redefined on a warm near-black: paper `#141012`, card `#1B1619`, field `#231D20`, ink `#F3ECE4`, muted `#AB9FA3`, plum `#E3AEC2`, brass `#C9A27C`, status ok `#8BD1AB` · warn `#E9BB6B` · danger `#F29A92` · info `#95C9E0`, each with a dark tint. It applies when `<html data-theme="dark">` is set by the moon/sun switch in every header (stored in the `theme` cookie and read on the server, so there is no flash), or when no choice is stored and the device prefers dark. Component rules: text on a solid token fill uses `text-paper`; inputs use `bg-field` with `border-field-line`; calendar, bridal and timing-strip service blocks use the `event`, `event-done` and `event-live` fills with `text-on-event`. Measured: every text pair ≥ 4.5:1 in both themes; ivory on the event fills ≥ 9.29:1; field borders ≥ 3:1.

Typography (self-hosted, no network at build time):
- English display: **Instrument Serif** (italic for the "Sheko" wordmark); UI: **DM Sans** (variable).
- Arabic display: **Noto Naskh Arabic**; UI: **IBM Plex Sans Arabic**; line-height 1.7, no letter-spacing.
- Wordmark: "*Sheko*" in italic serif + "MAKE-UP ARTIST" in tracked small caps, until approved identity assets arrive. No photography, testimonials, awards or portfolio items are used or invented.

## 3. Public experience

Routes: `/` → `/book` → `/booking/confirmation?ref=…&t=…`.

Landing page order follows the visitor's decisions: **what** (hero line, tagline) → **when** (live "Next openings" book page — real start times link straight into `/book` with service, date and time preselected) → **services & prices** (editorial list, "Example price" badge, duration, studio/on-location chips) → **where** (areas table with travel time and fee) → **how booking works** (three steps) → **policies (examples)**.

Booking journey: one page, five numbered steps; later steps unlock as earlier ones are complete. A sticky review column on desktop (stacked at the end on phones) shows the selection, the timing strip, the itemised estimate and deposit, the "this is a request" note and the submit button. Days show open-time counts; closed/full days are disabled. Times are grouped Morning / Afternoon / Evening on a ruled page; the best fit for a ready-by time is starred. If the slot is taken between choosing and submitting, the error offers the nearest alternatives as buttons.

## 4. Owner workspace

Navigation: quiet left sidebar on desktop (Today, Calendar, Bookings with pending count, Clients, Bridal, Finances, Assistant, Settings; demo baseline, public site link, language, sign out). On phones: a bottom tab bar (Today, Calendar, Bookings, Clients, More).

| Screen | Working model | Key decisions shown |
|---|---|---|
| Today | Queue + next appointment | Greeting and date; three counts (Pending, Today, Payments) that link to the filtered lists; **Next up** with time, client, phone, leave-by, balance, timing strip and last approved look (lip shade, base shade); today's appointments; requests waiting; travel & setup in the next 48 h; payments needing attention with the reason (completed with balance, confirmed without deposit, balance due within 2 days) |
| Calendar | Schedule | Day view with parallel lanes (Sheko · assistant), hatched travel/setup, dashed pending requests, grey blocked periods, closed hours shaded; week view; agenda. Selecting a block opens a side panel via `?booking=` without losing position; "Open full record" carries a return link |
| Bookings | Filtered list | Status tabs with counts, search by name/phone/reference; each row shows time, client, service, place, reference, status and balance/payment state |
| Booking record | Full page | Timing card, actions card with a live **slot check** (free / conflicting with exact reference and times + alternatives), confirm-with-deposit form, reschedule picker (every start with its reason if unavailable), start/complete/cancel; money card (agreed, collected, outstanding, expenses, contribution, quote lines, ledger, expenses, forms); last approved look; private notes; history |
| Clients / client record | Directory + record | Visits, returning marker, last/next visit; look history as cards with the lip shade highlighted, products & shades table, trial feedback and requested adjustments side by side; profile with owner-only private notes; bookings with payment state |
| Bridal | Run-of-show | Ready-by tile; **Checks** panel with conflict count, plain-language issues and a one-click suggestion; save controls next to the checks; timeline with artist lanes, ready-by line and hatched touch-up buffer; participants table (artist, start, minutes, end, status). Phones: chronological cards |
| Finances | Ledger summary | Four separately explained figures (booked value, cash collected, outstanding, contribution) by period; outstanding balances table linking to each booking's money card; collected by method; recent ledger entries |
| Assistant | Draft beside its sources | Inquiry + sample chips + reply language → editable draft labelled **Simulated AI**, information used (service, policy, availability, settings, interpretation, guardrail), questions the draft asks, guardrails applied, copy, history |
| Settings | Sectioned forms | Business, services & prices, hours, rules & buffers, travel zones, team, policies (EN/AR), blocked periods; each section saves independently with inline status |

States: loading skeleton for workspace routes, error boundary with retry, 404 page, empty states for every list, success/error notices after every action (`role=status` / `role=alert`), conflict panels, disabled controls for closed bookings.

## 5. Localisation

- `<html lang dir>` comes from the `lang` cookie (or the business default). Toggle in every header.
- Layout uses logical properties (`ms-`, `pe-`, `start-`, `text-start`, `border-s`, `insetInlineStart`), so grids, timelines and the timing strip mirror naturally; directional arrow icons are flipped in RTL; the hatched travel segments start from the inline start.
- Phone numbers, references, transfer references and time ranges are wrapped in LTR-isolated `<bdi>` elements; amounts are formatted per language (`EGP 8,000` / `8,000 ج.م`) with Latin digits; dates use `ar-EG-u-nu-latn` / `en-GB`; Arabic-Indic digits typed by users are accepted.
- Text typed by Sheko or clients (notes, venues, addresses, look fields, products and shades, block reasons, payment notes) is wrapped in `<bdi>`, so an English note keeps its word order and full stop inside an Arabic page, and the reverse.
- The assistant's notes for Sheko (information used, guardrails) follow the interface language; the draft follows the customer's language.
- Owner-facing Arabic addresses Sheko in the masculine (أكّد الحجز، سجّل دفعة، ألغِ الحجز، احفظ، صباح الخير يا شيكو). Public controls use neutral noun phrases (طلب حجز، اختيار التاريخ); the hero addresses the bride in the feminine. Assistant drafts speak as Sheko («أنا متاح») and address customers as «حضرتك».

## 6. Interaction & accessibility

- Visible plum focus ring on every interactive element; skip link; landmark and heading structure; labelled form fields with hints and `role=alert` errors; radio semantics for service, location, day and time choices; `aria-current` for navigation and selection; text alternatives for the timing strip (caption list).
- Touch targets ≥ 44 px on phones; no hover-only information; horizontal scrolling only inside the date strip, filter tabs and the balances table. The ready-by label on the timing strip extends back over the strip when its marker sits near either end, so it never pushes past a phone's edge.
- Reduced motion removes the strip and rise-in animations.
- Verified automatically at 1440 × 900, 390 × 844 and 375 × 812 (EN and AR): no horizontal page overflow, principal flows complete. Screen-reader passes have not been performed (see QA report).
