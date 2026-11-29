/**
 * Deterministic scheduling rules (pure — no database access).
 *
 * A booking occupies its resource for:
 *   travel out → setup (prep) → service → cleanup → travel back
 * Travel is a configurable one-way estimate per zone (0 in the studio) and is
 * counted on both sides, which is deliberately conservative for a demo.
 */

import { addMinutes, cairoParts, cairoToUtc, MINUTE_MS } from "@/lib/time";

export interface TimeRange {
  start: Date;
  end: Date;
}

export interface TimingProfile {
  travelMin: number;
  prepMin: number;
  serviceMin: number;
  cleanupMin: number;
}

export interface Placement {
  serviceStart: Date;
  serviceEnd: Date;
  blockStart: Date;
  blockEnd: Date;
}

export type BusyKind = "BOOKING" | "BLOCK";

export interface BusyInterval extends TimeRange {
  kind: BusyKind;
  id: string;
  label: string;
  reference?: string;
}

export type ConflictCode =
  | "OVERLAP_BOOKING"
  | "BLOCKED"
  | "CLOSED_DAY"
  | "OUTSIDE_HOURS"
  | "TOO_SOON"
  | "IN_PAST"
  | "MISSES_READY_BY";

export interface Conflict {
  code: ConflictCode;
  withId?: string;
  withLabel?: string;
  withReference?: string;
  withStart?: string;
  withEnd?: string;
}

export interface DayHours {
  dateKey: string;
  isOpen: boolean;
  openMin: number;
  closeMin: number;
}

export interface SlotOption {
  start: Date;
  end: Date;
  blockStart: Date;
  blockEnd: Date;
  available: boolean;
  conflicts: Conflict[];
  recommended: boolean;
}

export function placeService(serviceStart: Date, profile: TimingProfile): Placement {
  const serviceEnd = addMinutes(serviceStart, profile.serviceMin);
  return {
    serviceStart,
    serviceEnd,
    blockStart: addMinutes(serviceStart, -(profile.prepMin + profile.travelMin)),
    blockEnd: addMinutes(serviceEnd, profile.cleanupMin + profile.travelMin),
  };
}

export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime();
}

export function openWindow(hours: DayHours): TimeRange | null {
  if (!hours.isOpen) return null;
  return { start: cairoToUtc(hours.dateKey, hours.openMin), end: cairoToUtc(hours.dateKey, hours.closeMin) };
}

export interface EvaluateOptions {
  hours: DayHours;
  busy: BusyInterval[];
  now: Date;
  /** Public requests respect the minimum notice; the owner may book sooner. */
  minNoticeMin: number;
  enforceNotice: boolean;
  readyBy?: Date | null;
  ignoreIds?: string[];
}

/** Returns every rule a proposed placement breaks (empty array = bookable). */
export function evaluatePlacement(placement: Placement, opts: EvaluateOptions): Conflict[] {
  const conflicts: Conflict[] = [];
  const window = openWindow(opts.hours);
  if (!window) {
    conflicts.push({ code: "CLOSED_DAY" });
  } else if (placement.blockStart < window.start || placement.blockEnd > window.end) {
    conflicts.push({ code: "OUTSIDE_HOURS" });
  }

  if (placement.serviceStart.getTime() < opts.now.getTime()) {
    conflicts.push({ code: "IN_PAST" });
  } else if (
    opts.enforceNotice &&
    placement.serviceStart.getTime() < opts.now.getTime() + opts.minNoticeMin * MINUTE_MS
  ) {
    conflicts.push({ code: "TOO_SOON" });
  }

  const block: TimeRange = { start: placement.blockStart, end: placement.blockEnd };
  const ignore = new Set(opts.ignoreIds ?? []);
  for (const busy of opts.busy) {
    if (ignore.has(busy.id)) continue;
    if (overlaps(block, busy)) {
      conflicts.push({
        code: busy.kind === "BOOKING" ? "OVERLAP_BOOKING" : "BLOCKED",
        withId: busy.id,
        withLabel: busy.label,
        withReference: busy.reference,
        withStart: busy.start.toISOString(),
        withEnd: busy.end.toISOString(),
      });
    }
  }

  if (opts.readyBy && placement.serviceEnd.getTime() > opts.readyBy.getTime()) {
    conflicts.push({ code: "MISSES_READY_BY" });
  }
  return conflicts;
}

export interface DaySlotsInput extends Omit<EvaluateOptions, "readyBy"> {
  profile: TimingProfile;
  slotIntervalMin: number;
  readyBy?: Date | null;
  /** Minutes before the ready-by time that the recommended slot should leave free for touch-ups. */
  readyByBufferMin?: number;
}

/** Lists every candidate service start for one Cairo day with its availability and reasons. */
export function generateDaySlots(input: DaySlotsInput): SlotOption[] {
  const { hours, profile, slotIntervalMin } = input;
  if (!hours.isOpen) return [];
  const slots: SlotOption[] = [];
  for (let minute = hours.openMin; minute + profile.serviceMin <= hours.closeMin; minute += slotIntervalMin) {
    const placement = placeService(cairoToUtc(hours.dateKey, minute), profile);
    const conflicts = evaluatePlacement(placement, input);
    slots.push({
      start: placement.serviceStart,
      end: placement.serviceEnd,
      blockStart: placement.blockStart,
      blockEnd: placement.blockEnd,
      available: conflicts.length === 0,
      conflicts,
      recommended: false,
    });
  }

  if (input.readyBy) {
    const buffered = input.readyBy.getTime() - (input.readyByBufferMin ?? 15) * MINUTE_MS;
    const fitting = slots.filter((s) => s.available);
    const preferred =
      [...fitting].reverse().find((s) => s.end.getTime() <= buffered) ?? fitting[fitting.length - 1];
    if (preferred) preferred.recommended = true;
  }
  return slots;
}

export interface AlternativesInput {
  preferredStart: Date;
  days: Array<{ hours: DayHours; busy: BusyInterval[] }>;
  base: Omit<DaySlotsInput, "hours" | "busy">;
  limit?: number;
}

/**
 * Deterministic alternatives: the nearest open starts on the requested day,
 * then the earliest open start on each following day.
 */
export function findAlternatives(input: AlternativesInput): SlotOption[] {
  const limit = input.limit ?? 4;
  const results: SlotOption[] = [];
  const preferredKey = cairoParts(input.preferredStart).dateKey;

  for (const day of input.days) {
    const slots = generateDaySlots({ ...input.base, hours: day.hours, busy: day.busy }).filter((s) => s.available);
    if (slots.length === 0) continue;
    if (day.hours.dateKey === preferredKey) {
      const ranked = [...slots].sort(
        (a, b) =>
          Math.abs(a.start.getTime() - input.preferredStart.getTime()) -
            Math.abs(b.start.getTime() - input.preferredStart.getTime()) ||
          a.start.getTime() - b.start.getTime(),
      );
      results.push(...ranked.slice(0, 2).sort((a, b) => a.start.getTime() - b.start.getTime()));
    } else {
      const first = slots[0];
      if (first) results.push(first);
    }
    if (results.length >= limit) break;
  }
  return results.slice(0, limit);
}

// ───────────── Service timing & quotes ─────────────

export interface ServiceTimingSource {
  durationMin: number;
  prepMin: number;
  cleanupMin: number;
  supportsParty: boolean;
  guestDurationMin: number | null;
}

export interface TimingBreakdown extends TimingProfile {
  brideMin: number;
  guestsMin: number;
  parallelGuests: boolean;
}

/**
 * Party rule (documented, deterministic): the lead artist prepares the main
 * client; when an assistant is available the guests are prepared in parallel,
 * so the service window is the longer of the two lanes. Without an assistant
 * the guests follow the main client sequentially.
 */
export function timingFor(
  service: ServiceTimingSource,
  opts: { travelMin: number; partySize: number; assistantAvailable: boolean },
): TimingBreakdown {
  const guests = service.supportsParty ? Math.max(0, opts.partySize - 1) : 0;
  const guestsMin = guests * (service.guestDurationMin ?? 45);
  const parallelGuests = guests > 0 && opts.assistantAvailable;
  const serviceMin = parallelGuests
    ? Math.max(service.durationMin, guestsMin)
    : service.durationMin + guestsMin;
  return {
    travelMin: opts.travelMin,
    prepMin: service.prepMin,
    cleanupMin: service.cleanupMin,
    serviceMin,
    brideMin: service.durationMin,
    guestsMin,
    parallelGuests,
  };
}

export interface QuoteSource {
  priceMinor: number;
  priceType: "FIXED" | "FROM" | "QUOTE";
  supportsParty: boolean;
  guestPriceMinor: number | null;
}

export interface Quote {
  servicePriceMinor: number;
  guestsPriceMinor: number;
  travelFeeMinor: number;
  totalMinor: number;
  depositMinor: number;
  needsQuote: boolean;
  guests: number;
}

export function quoteFor(
  service: QuoteSource,
  opts: { partySize: number; travelFeeMinor: number; zoneRequiresQuote: boolean; depositPercent: number },
): Quote {
  const guests = service.supportsParty ? Math.max(0, opts.partySize - 1) : 0;
  const guestsPriceMinor = guests * (service.guestPriceMinor ?? 0);
  const totalMinor = service.priceMinor + guestsPriceMinor + opts.travelFeeMinor;
  const needsQuote = service.priceType === "QUOTE" || opts.zoneRequiresQuote;
  const depositMinor = needsQuote
    ? 0
    : Math.ceil((totalMinor * opts.depositPercent) / 100 / 100) * 100;
  return {
    servicePriceMinor: service.priceMinor,
    guestsPriceMinor,
    travelFeeMinor: opts.travelFeeMinor,
    totalMinor,
    depositMinor,
    needsQuote,
    guests,
  };
}
