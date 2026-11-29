import { describe, expect, it } from "vitest";
import { addDaysToKey, cairoDateKey, cairoOffsetMinutes, cairoParts, cairoToUtc, formatDuration, parseHhmm, startOfWeekKey, weekdayOfKey } from "@/lib/time";
import { formatMoney, parseMoneyInput, percentOf } from "@/lib/money";
import { formatPhone, normalizePhone } from "@/lib/phone";

describe("Cairo time helpers", () => {
  it("converts Cairo wall-clock to UTC in winter (UTC+2)", () => {
    const instant = cairoToUtc("2026-12-03", 14 * 60);
    expect(instant.toISOString()).toBe("2026-12-03T12:00:00.000Z");
    expect(cairoOffsetMinutes(instant)).toBe(120);
  });

  it("converts Cairo wall-clock to UTC during daylight saving (UTC+3)", () => {
    const instant = cairoToUtc("2026-07-15", 9 * 60 + 30);
    expect(instant.toISOString()).toBe("2026-07-15T06:30:00.000Z");
    expect(cairoOffsetMinutes(instant)).toBe(180);
  });

  it("round-trips parts and date keys", () => {
    const instant = cairoToUtc("2026-12-31", 23 * 60 + 45);
    const parts = cairoParts(instant);
    expect(parts.dateKey).toBe("2026-12-31");
    expect(parts.minuteOfDay).toBe(23 * 60 + 45);
    expect(cairoDateKey(new Date("2026-12-31T22:30:00Z"))).toBe("2027-01-01");
  });

  it("does calendar arithmetic on keys", () => {
    expect(addDaysToKey("2026-12-30", 3)).toBe("2027-01-02");
    expect(weekdayOfKey("2026-12-03")).toBe(4); // Thursday
    expect(startOfWeekKey("2026-12-03")).toBe("2026-11-28"); // Saturday-start week
    expect(parseHhmm("16:30")).toBe(990);
    expect(parseHhmm("25:00")).toBeNull();
    expect(formatDuration(135, "en")).toBe("2h 15m");
  });
});

describe("money in minor units", () => {
  it("formats EGP in English and Arabic with Latin digits", () => {
    expect(formatMoney(800_000, "en")).toBe("EGP 8,000");
    expect(formatMoney(800_050, "en")).toBe("EGP 8,000.50");
    expect(formatMoney(200_000, "ar")).toBe("2,000 ج.م");
  });

  it("parses user input safely", () => {
    expect(parseMoneyInput("8,000")).toBe(800_000);
    expect(parseMoneyInput("٢٠٠٠")).toBe(200_000);
    expect(parseMoneyInput("10.5")).toBe(1_050);
    expect(parseMoneyInput("-5")).toBeNull();
    expect(parseMoneyInput("0")).toBeNull();
    expect(parseMoneyInput("1.234")).toBeNull();
    expect(parseMoneyInput("abc")).toBeNull();
  });

  it("rounds deposits up to whole pounds", () => {
    expect(percentOf(800_000, 25)).toBe(200_000);
    expect(percentOf(1_162_500, 25)).toBe(290_700);
  });
});

describe("Egyptian phone normalisation", () => {
  it("accepts common local and international forms", () => {
    expect(normalizePhone("0100 123 4567")).toBe("+201001234567");
    expect(normalizePhone("+20 115 555 0101")).toBe("+201155550101");
    expect(normalizePhone("00201225550101")).toBe("+201225550101");
    expect(normalizePhone("٠١٥٥٥٥٥٠١٠١")).toBe("+201555550101");
  });

  it("rejects invalid numbers", () => {
    expect(normalizePhone("0130 123 4567")).toBeNull();
    expect(normalizePhone("12345")).toBeNull();
  });

  it("formats for display", () => {
    expect(formatPhone("+201001234567")).toBe("+20 100 123 4567");
  });
});
