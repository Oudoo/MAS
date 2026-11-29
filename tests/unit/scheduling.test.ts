import { describe, expect, it } from "vitest";
import { cairoToUtc } from "@/lib/time";
import {
  type BusyInterval,
  type DayHours,
  evaluatePlacement,
  findAlternatives,
  generateDaySlots,
  placeService,
  quoteFor,
  timingFor,
} from "@/server/domain/scheduling";

const DAY = "2026-12-10"; // Thursday
const hours: DayHours = { dateKey: DAY, isOpen: true, openMin: 8 * 60, closeMin: 22 * 60 };
const at = (h: number, m = 0) => cairoToUtc(DAY, h * 60 + m);
const now = new Date("2026-12-01T08:00:00Z");

const bookingAt = (id: string, start: Date, end: Date): BusyInterval => ({ kind: "BOOKING", id, label: id, reference: id, start, end });

describe("placement and buffers", () => {
  it("adds travel and setup before, cleanup and travel after", () => {
    const p = placeService(at(14), { travelMin: 45, prepMin: 30, serviceMin: 120, cleanupMin: 15 });
    expect(p.blockStart).toEqual(at(12, 45));
    expect(p.serviceEnd).toEqual(at(16));
    expect(p.blockEnd).toEqual(at(17));
  });

  it("matches the research ready-by example (prior job 16:30, 35 min travel, 10 min setup, 60 min service)", () => {
    const busy = [bookingAt("prior", at(8), at(16, 30))];
    const profile = { travelMin: 35, prepMin: 10, serviceMin: 60, cleanupMin: 0 };
    const slots = generateDaySlots({ hours, busy, now, minNoticeMin: 0, enforceNotice: false, profile, slotIntervalMin: 15, readyBy: at(18) });
    const fitting = slots.filter((s) => s.available && s.end <= at(18));
    expect(fitting).toHaveLength(0);
    // Without the ready-by constraint, the earliest feasible finish is 18:15 — so the client needs another option.
    const unconstrained = generateDaySlots({ hours, busy, now, minNoticeMin: 0, enforceNotice: false, profile, slotIntervalMin: 15 });
    expect(unconstrained.find((s) => s.available)?.end).toEqual(at(18, 15));
  });
});

describe("conflict detection", () => {
  const profile = { travelMin: 0, prepMin: 30, serviceMin: 120, cleanupMin: 15 };

  it("flags overlap with a confirmed booking including buffers", () => {
    const busy = [bookingAt("SMA-1", at(10), at(12))];
    const p = placeService(at(12, 15), profile); // block starts 11:45 → overlaps
    const conflicts = evaluatePlacement(p, { hours, busy, now, minNoticeMin: 0, enforceNotice: false });
    expect(conflicts.map((c) => c.code)).toEqual(["OVERLAP_BOOKING"]);
    expect(conflicts[0]?.withReference).toBe("SMA-1");
  });

  it("accepts back-to-back blocks (half-open intervals)", () => {
    const busy = [bookingAt("SMA-1", at(10), at(12))];
    const p = placeService(at(12, 30), profile); // block starts exactly 12:00
    expect(evaluatePlacement(p, { hours, busy, now, minNoticeMin: 0, enforceNotice: false })).toEqual([]);
  });

  it("reports closed days, outside hours, notice and blocked periods", () => {
    const closed = { ...hours, isOpen: false };
    const p = placeService(at(9), profile);
    expect(evaluatePlacement(p, { hours: closed, busy: [], now, minNoticeMin: 0, enforceNotice: false })[0]?.code).toBe("CLOSED_DAY");

    const early = placeService(at(8), profile); // block 07:30 before opening
    expect(evaluatePlacement(early, { hours, busy: [], now, minNoticeMin: 0, enforceNotice: false })[0]?.code).toBe("OUTSIDE_HOURS");

    const soon = evaluatePlacement(p, { hours, busy: [], now: at(0), minNoticeMin: 24 * 60, enforceNotice: true });
    expect(soon.map((c) => c.code)).toContain("TOO_SOON");

    const block: BusyInterval = { kind: "BLOCK", id: "b1", label: "Personal", start: at(9), end: at(10) };
    expect(evaluatePlacement(p, { hours, busy: [block], now, minNoticeMin: 0, enforceNotice: false })[0]?.code).toBe("BLOCKED");
  });

  it("ignores a booking's own interval when rescheduling", () => {
    const busy = [bookingAt("self", at(10), at(12))];
    const p = placeService(at(10, 30), profile);
    expect(evaluatePlacement(p, { hours, busy, now, minNoticeMin: 0, enforceNotice: false, ignoreIds: ["self"] })).toEqual([]);
  });
});

describe("slot generation and alternatives", () => {
  const profile = { travelMin: 0, prepMin: 15, serviceMin: 60, cleanupMin: 15 };

  it("removes every start whose occupied block touches a booking", () => {
    const busy = [bookingAt("SMA-2", at(12), at(14))];
    const slots = generateDaySlots({ hours, busy, now, minNoticeMin: 0, enforceNotice: false, profile, slotIntervalMin: 30 });
    const open = slots.filter((s) => s.available).map((s) => s.start.toISOString());
    expect(open).toContain(at(10, 30).toISOString()); // block 10:15–11:45
    expect(open).not.toContain(at(11).toISOString()); // block ends 12:15 → overlaps
    expect(open).not.toContain(at(13).toISOString());
    expect(open).toContain(at(14, 30).toISOString()); // block starts 14:15
  });

  it("marks the latest start that leaves a touch-up buffer before the ready-by as recommended", () => {
    const slots = generateDaySlots({ hours, busy: [], now, minNoticeMin: 0, enforceNotice: false, profile, slotIntervalMin: 30, readyBy: at(17), readyByBufferMin: 15 });
    const rec = slots.find((s) => s.recommended);
    expect(rec?.start).toEqual(at(15, 30));
    expect(slots.filter((s) => s.available).every((s) => s.end <= at(17))).toBe(true);
  });

  it("offers the nearest same-day alternatives, then the next days", () => {
    const busy = [bookingAt("SMA-3", at(8), at(18))];
    const nextDay: DayHours = { ...hours, dateKey: "2026-12-11" };
    const alts = findAlternatives({
      preferredStart: at(16),
      days: [
        { hours, busy },
        { hours: nextDay, busy: [] },
      ],
      base: { now, minNoticeMin: 0, enforceNotice: false, profile, slotIntervalMin: 30 },
      limit: 3,
    });
    expect(alts[0]?.start).toEqual(at(18, 30));
    expect(alts.length).toBe(3);
    expect(alts[2]?.start).toEqual(cairoToUtc("2026-12-11", 8 * 60 + 30));
  });
});

describe("party timing and quotes", () => {
  const bridal = { durationMin: 120, prepMin: 30, cleanupMin: 15, supportsParty: true, guestDurationMin: 45 };

  it("runs guests in parallel when an assistant is available", () => {
    expect(timingFor(bridal, { travelMin: 0, partySize: 4, assistantAvailable: true }).serviceMin).toBe(135);
    expect(timingFor(bridal, { travelMin: 0, partySize: 2, assistantAvailable: true }).serviceMin).toBe(120);
    expect(timingFor(bridal, { travelMin: 0, partySize: 4, assistantAvailable: false }).serviceMin).toBe(255);
  });

  it("builds a transparent quote with deposit", () => {
    const q = quoteFor(
      { priceMinor: 800_000, priceType: "FIXED", supportsParty: true, guestPriceMinor: 120_000 },
      { partySize: 4, travelFeeMinor: 60_000, zoneRequiresQuote: false, depositPercent: 25 },
    );
    expect(q.totalMinor).toBe(800_000 + 3 * 120_000 + 60_000);
    expect(q.depositMinor).toBe(305_000);
    expect(q.needsQuote).toBe(false);
  });

  it("asks for a manual quote outside served zones", () => {
    const q = quoteFor(
      { priceMinor: 250_000, priceType: "FIXED", supportsParty: false, guestPriceMinor: null },
      { partySize: 1, travelFeeMinor: 0, zoneRequiresQuote: true, depositPercent: 25 },
    );
    expect(q.needsQuote).toBe(true);
    expect(q.depositMinor).toBe(0);
  });
});
