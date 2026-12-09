import { describe, expect, it } from "vitest";
import { detectIntents, detectLanguage, detectServiceCategory, extractDate, extractPartySize, extractTime, matchZone, normalizeText } from "@/server/assistant/parse";
import { SimulatedReplyProvider } from "@/server/assistant/simulated";
import type { GroundingContext } from "@/server/assistant/types";

const TODAY = "2026-11-29"; // Sunday

describe("inquiry parsing", () => {
  it("detects language and normalises Arabic", () => {
    expect(detectLanguage("Are you free?")).toBe("en");
    expect(detectLanguage("حضرتك متاح؟")).toBe("ar");
    expect(normalizeText("العروسة ٤ بنات")).toBe("العروسه 4 بنات");
  });

  it("reads relative and explicit dates, flagging ambiguity", () => {
    expect(extractDate("Are you available next Thursday?", TODAY).dateKey).toBe("2026-12-03");
    expect(extractDate("الخميس الجاي", TODAY).dateKey).toBe("2026-12-03");
    expect(extractDate("tomorrow evening", TODAY).dateKey).toBe("2026-11-30");
    expect(extractDate("بعد بكرة", TODAY).dateKey).toBe("2026-12-01");
    expect(extractDate("on 12 December", TODAY).dateKey).toBe("2026-12-12");
    expect(extractDate("January 5th", TODAY).dateKey).toBe("2027-01-05");
    const numeric = extractDate("is 5/12 free?", TODAY);
    expect(numeric.dateKey).toBe("2026-12-05");
    expect(numeric.ambiguous).toBe("NUMERIC_ORDER");
    expect(extractDate("sometime next week", TODAY).ambiguous).toBe("WEEK_ONLY");
    expect(extractDate("how much is it", TODAY).dateKey).toBeUndefined();
  });

  it("keeps the client's own words for a date and records how it was read", () => {
    expect(extractDate("Are you available next Thursday?", TODAY)).toMatchObject({ matched: "next thursday", reading: "NEXT_WEEKDAY" });
    expect(extractDate("حضرتك متاح يوم الخميس الجاي؟", TODAY)).toMatchObject({ matched: "الخميس الجاي", reading: "NEXT_WEEKDAY" });
    expect(extractDate("بكرة", TODAY).matched).toBe("بكره");
    expect(extractDate("is 5/12 free?", TODAY)).toMatchObject({ matched: "5/12", reading: "DAY_MONTH" });
    expect(extractPartySize("me and 3 bridesmaids")).toEqual({ size: 4, guests: 3 });
    expect(extractPartySize("a bridal party of four")).toEqual({ size: 4 });
  });

  it("extracts party sizes, services, zones and times", () => {
    expect(extractPartySize("Can you handle a bridal party of four?").size).toBe(4);
    expect(extractPartySize("me and 3 bridesmaids").size).toBe(4);
    expect(extractPartySize("احنا ٤ بنات").size).toBe(4);
    expect(extractPartySize("4 بنات معايا").size).toBe(5);
    expect(detectServiceCategory("bridal trial please")).toBe("TRIAL");
    expect(detectServiceCategory("سعر مكياج العروسة")).toBe("BRIDAL");
    expect(matchZone("can you come to New Cairo?", [{ slug: "new-cairo", nameEn: "New Cairo", nameAr: "" }])?.slug).toBe("new-cairo");
    expect(extractTime("ready by 7").ambiguous).toBe(true);
    expect(extractTime("ready by 7 pm")).toMatchObject({ ambiguous: false, minuteOfDay: 19 * 60, readyBy: true });
    expect(extractTime("at 10 am").minuteOfDay).toBe(600);
    expect(extractTime("جاهزة الساعة ٤ العصر").minuteOfDay).toBe(16 * 60);
    expect(detectIntents("What deposit do I need?")).toContain("DEPOSIT");
    expect(detectIntents("do you do hair?")).toContain("UNSUPPORTED");
  });
});

function fakeContext(open: boolean): GroundingContext {
  return {
    now: new Date("2026-11-29T08:00:00Z"),
    todayKey: TODAY,
    business: {
      nameEn: "Sheko",
      nameAr: "شيكو",
      areaEn: "Maadi",
      areaAr: "المعادي",
      depositPercent: 25,
      depositPolicyEn: "",
      depositPolicyAr: "",
      cancellationPolicyEn: "Cancel 14 days ahead for a refund.",
      cancellationPolicyAr: "الإلغاء قبلها بـ١٤ يوم.",
      balancePolicyEn: "Balance due on the day.",
      balancePolicyAr: "الباقي يوم المناسبة.",
      maxPartySize: 6,
      minNoticeHours: 24,
      isDemo: true,
    },
    services: [
      { id: "b", slug: "bridal", category: "BRIDAL", nameEn: "Bridal makeup", nameAr: "مكياج عروسة", priceMinor: 800_000, priceType: "FIXED", guestPriceMinor: 120_000, durationMin: 120, guestDurationMin: 45, allowsStudio: true, allowsMobile: true, supportsParty: true },
      { id: "s", slug: "soiree", category: "SOIREE", nameEn: "Soirée makeup", nameAr: "مكياج سواريه", priceMinor: 250_000, priceType: "FIXED", guestPriceMinor: null, durationMin: 60, guestDurationMin: null, allowsStudio: true, allowsMobile: true, supportsParty: false },
    ],
    zones: [],
    team: { leadName: "Sheko", leadNameAr: "شيكو", assistantCount: 1 },
    availability: async (dateKey) => ({
      dateKey,
      status: open ? "OPEN" : "FULL",
      starts: open ? [new Date("2026-12-03T08:00:00Z"), new Date("2026-12-03T12:00:00Z")] : [],
    }),
    nextOpenDays: async () => ["2026-12-04", "2026-12-05"],
  };
}

describe("simulated reply provider", () => {
  const provider = new SimulatedReplyProvider();

  it("prices a bridal party from configured rates", async () => {
    const d = await provider.generate("Can you handle a bridal party of four?", "auto", fakeContext(true));
    expect(d.text).toContain("EGP 8,000 + 3 × EGP 1,200 = EGP 11,600");
    expect(d.clarifications.join(" ")).toMatch(/wedding date/);
  });

  it("prices a group for a per-person service without the bridal-party rate", async () => {
    const d = await provider.generate("ممكن تيجي التجمع؟ احنا ٤ بنات عايزين مكياج سواريه", "auto", fakeContext(true));
    expect(d.text).toContain("10,000 ج.م");
    expect(d.text).not.toContain("1,200");
  });

  it("only offers starts that finish before a stated ready-by time", async () => {
    const seen: Array<number | undefined> = [];
    const ctx = fakeContext(true);
    const base = ctx.availability;
    ctx.availability = async (d, s, p, r) => {
      seen.push(r);
      return base(d, s, p, r);
    };
    const d = await provider.generate("Can you handle a bridal party of four? We need to be ready by 4 pm next Saturday.", "auto", ctx);
    expect(seen).toEqual([16 * 60]);
    expect(d.text).toContain("To be ready by 4:00 pm");
  });

  it("offers alternatives when the day is full instead of claiming availability", async () => {
    const d = await provider.generate("Are you available next Thursday?", "auto", fakeContext(false));
    expect(d.text).toMatch(/fully booked/);
    expect(d.text).not.toMatch(/I'm available/);
  });

  it("does not quote a trial when no trial service is configured", async () => {
    const d = await provider.generate("Can I book a trial?", "auto", fakeContext(true));
    expect(d.text).not.toMatch(/trial is EGP/);
    expect(d.guardrails.join(" ")).toMatch(/No trial service/);
  });

  it("writes Arabic replies in Sheko's masculine first person", async () => {
    const d = await provider.generate("حضرتك متاح يوم الخميس الجاي؟", "auto", fakeContext(true));
    expect(d.language).toBe("ar");
    expect(d.text).toContain("أنا متاح");
    expect(d.text).toContain("حضرتك");
  });

  it("writes the notes for Sheko in the interface language, whatever the reply language", async () => {
    // Arabic message, English interface (the default): reply in Arabic, notes in English.
    const arabicReply = await provider.generate("حضرتك متاح يوم الخميس الجاي؟ وسعر مكياج العروسة كام؟", "auto", fakeContext(true));
    expect(arabicReply.language).toBe("ar");
    expect(arabicReply.sources.map((s) => s.label)).toContain("Services › Bridal makeup");

    // English messages, Arabic interface: reply in English, notes in Arabic.
    const notes = { noteLanguage: "ar" } as const;
    const availability = await provider.generate("Are you free next Thursday for bridal makeup?", "auto", fakeContext(true), notes);
    const price = await provider.generate("How much is bridal makeup?", "auto", fakeContext(true), notes);
    const trial = await provider.generate("Can I book a trial?", "auto", fakeContext(true), notes);
    const full = await provider.generate("Are you available next Thursday?", "auto", fakeContext(false), notes);
    expect(availability.language).toBe("en");
    expect(availability.text).toContain("I'm available");
    expect(availability.sources.some((s) => s.label.startsWith("التقويم ·"))).toBe(true);
    expect(availability.sources.find((s) => s.kind === "interpretation")?.detail).toContain("أكّد مع العميلة");
    expect(price.sources.map((s) => s.label)).toContain("الخدمات › مكياج عروسة");
    expect(trial.guardrails.join(" ")).toContain("مفيش خدمة بروفة");
    expect(full.sources.find((s) => s.kind === "availability")?.detail).toContain("اليوم محجوز بالكامل");
    // Nothing English is left in the notes apart from the client's own quoted words.
    for (const d of [availability, price, trial, full]) {
      for (const text of [...d.sources.flatMap((s) => [s.label, s.detail]), ...d.guardrails]) {
        expect(text.replace(/«[^»]*»/g, "")).not.toMatch(/[A-Za-z]{2,}/);
      }
    }
  });
});
