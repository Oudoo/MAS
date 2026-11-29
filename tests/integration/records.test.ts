import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createPrismaClient } from "@/server/db";
import { draftReply, saveFinalText } from "@/server/assistant";
import { confirmBooking, createBookingRequest } from "@/server/domain/bookings";
import { createBridalPlanFromBooking, loadBridalPlan, saveBridalPlan } from "@/server/domain/bridal-service";
import { saveLook } from "@/server/domain/clients";
import { DomainError } from "@/server/domain/errors";
import { addExpense, bookingFinance, recordPayment, recordRefund } from "@/server/domain/ledger";
import { getClientDetail } from "@/server/queries";
import { ACTOR, at, day, db, freshDemo } from "./helpers";

beforeEach(async () => {
  await freshDemo();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("AT-05 returning client look history", () => {
  it("retrieves the previous look with products, shades and feedback", async () => {
    const detail = await getClientDetail("demo-cl-salma");
    expect(detail?.client.privateNotes).toContain("daylight");
    const latest = detail!.client.looks[0]!;
    expect(latest.title).toBe("Soirée — rosy bronze");
    expect(latest.lipShade).toContain("Mauve Dusk 12");
    expect(latest.products.find((p) => p.area === "BASE")?.shade).toContain("240 W");

    const hana = await getClientDetail("demo-cl-hana");
    const approved = hana!.client.looks.find((l) => l.approved && l.isTrial);
    expect(approved?.version).toBe(2);
    expect(approved?.trialFeedback).toContain("Approved");
  });

  it("lets the owner edit a look and save a new version", async () => {
    const base = await db.look.findUniqueOrThrow({ where: { id: "demo-look-salma-2" }, include: { products: true } });
    const payload = {
      lookId: base.id,
      clientId: base.clientId,
      bookingId: base.bookingId,
      title: base.title,
      occasion: base.occasion,
      lookDate: base.lookDate.toISOString(),
      isTrial: false,
      approved: true,
      finish: base.finish,
      coverage: base.coverage,
      skinPrep: base.skinPrep,
      lipShade: "Mauve Dusk 14 (deeper)",
      trialFeedback: null,
      adjustments: "Deeper lip requested",
      privateNotes: null,
      products: base.products.map((p) => ({ area: p.area as "LIPS", product: p.product, shade: p.shade, note: p.note })),
    };
    await saveLook(db, payload, "update");
    expect((await db.look.findUnique({ where: { id: base.id } }))?.lipShade).toBe("Mauve Dusk 14 (deeper)");

    const v2 = await saveLook(db, { ...payload, lookDate: new Date().toISOString() }, "new-version");
    expect(v2.version).toBe(2);
    expect(await db.look.count({ where: { clientId: "demo-cl-salma" } })).toBe(3);
  });
});

describe("AT-06 bridal party scheduling", () => {
  it("detects the seeded clash, resolves it and persists the schedule", async () => {
    const before = await loadBridalPlan(db, "demo-ev-mariam");
    expect(before!.analysis.errorCount).toBe(1);
    expect(before!.analysis.issues[0]).toMatchObject({ code: "RESOURCE_OVERLAP" });
    expect(before!.suggestion).toMatchObject({ participantId: "demo-pt-yasmin", resourceId: "demo-res-nour", remainingErrors: 0 });

    const participants = before!.event.participants.map((p) => ({
      id: p.id,
      resourceId: p.id === "demo-pt-yasmin" ? "demo-res-nour" : p.resourceId,
      startsAt: p.startsAt.toISOString(),
      durationMin: p.durationMin,
      prepStatus: p.prepStatus,
    }));
    await saveBridalPlan(db, { eventId: "demo-ev-mariam", participants }, ACTOR);

    const after = await loadBridalPlan(db, "demo-ev-mariam");
    expect(after!.analysis.errorCount).toBe(0);
    expect(after!.event.participants.find((p) => p.id === "demo-pt-yasmin")?.resourceId).toBe("demo-res-nour");
    // The booking's occupied window follows the run-of-show envelope.
    expect(after!.event.booking.startsAt).toEqual(at(4, 12, 0));
    expect(after!.event.booking.endsAt).toEqual(at(4, 15, 45));
  });

  it("flags a missed ready-by deadline and short slots", async () => {
    const plan = await loadBridalPlan(db, "demo-ev-mariam");
    const participants = plan!.event.participants.map((p) => ({
      id: p.id,
      resourceId: p.id === "demo-pt-yasmin" ? "demo-res-nour" : p.resourceId,
      startsAt: (p.id === "demo-pt-bride" ? at(4, 14, 30) : p.startsAt).toISOString(),
      durationMin: p.id === "demo-pt-laila" ? 30 : p.durationMin,
      prepStatus: p.prepStatus,
    }));
    await saveBridalPlan(db, { eventId: "demo-ev-mariam", participants }, ACTOR);
    const after = await loadBridalPlan(db, "demo-ev-mariam");
    const codes = after!.analysis.issues.map((i) => i.code);
    expect(codes).toContain("MISSES_READY_BY");
    expect(codes).toContain("DURATION_SHORT");
  });

  it("drafts a conflict-free run-of-show from a public party request", async () => {
    const req = await createBookingRequest(db, {
      serviceId: "demo-svc-bridal",
      dateKey: day(15),
      start: at(15, 12, 0).toISOString(),
      locationType: "STUDIO",
      readyBy: "16:00",
      partySize: 3,
      name: "Party Bride",
      phone: "01005550501",
      language: "en",
    });
    const booking = await db.booking.findUniqueOrThrow({ where: { id: req.id } });
    expect(booking.serviceMin).toBe(120); // 2 guests × 45 min run in parallel with the bride
    expect(booking.quotedTotalMinor).toBe(800_000 + 2 * 120_000);

    const event = await createBridalPlanFromBooking(db, req.id, ACTOR);
    const plan = await loadBridalPlan(db, event.id);
    expect(plan!.event.participants).toHaveLength(3);
    expect(plan!.event.participants.filter((p) => p.resourceId === "demo-res-nour")).toHaveLength(2);
    expect(plan!.analysis.errorCount).toBe(0);
    // Idempotent: asking again returns the same plan.
    expect((await createBridalPlanFromBooking(db, req.id, ACTOR)).id).toBe(event.id);
  });

  it("refuses a schedule that would overlap another confirmed booking of the lead artist", async () => {
    const other = await createBookingRequest(db, {
      serviceId: "demo-svc-soiree",
      dateKey: day(4),
      start: at(4, 18, 0).toISOString(),
      locationType: "STUDIO",
      partySize: 1,
      name: "Evening Guest",
      phone: "01005550301",
      language: "en",
    });
    await confirmBooking(db, { bookingId: other.id, agreedPriceMinor: 250_000 }, ACTOR);
    const plan = await loadBridalPlan(db, "demo-ev-mariam");
    const participants = plan!.event.participants.map((p) => ({
      id: p.id,
      resourceId: p.resourceId,
      startsAt: (p.id === "demo-pt-yasmin" ? at(4, 17, 30) : p.startsAt).toISOString(),
      durationMin: p.durationMin,
      prepStatus: p.prepStatus,
    }));
    await expect(saveBridalPlan(db, { eventId: "demo-ev-mariam", participants }, ACTOR)).rejects.toMatchObject({ code: "SLOT_CONFLICT" });
    const unchanged = await db.participant.findUnique({ where: { id: "demo-pt-yasmin" } });
    expect(unchanged?.startsAt).toEqual(at(4, 15, 0));
  });
});

describe("AT-07 deposits, payments, refunds, balances and expenses", () => {
  it("matches the FIN-01 reference booking and updates after a further payment", async () => {
    const f = await bookingFinance(db, "demo-bk-hana-wedding");
    expect(f).toMatchObject({ agreedMinor: 800_000, collectedMinor: 200_000, outstandingMinor: 600_000, expensesMinor: 120_000, contributionMinor: 680_000 });

    await recordPayment(db, { bookingId: "demo-bk-hana-wedding", kind: "PAYMENT", amountMinor: 300_000, method: "INSTAPAY", reference: "IP-T-2" }, ACTOR);
    const after = await bookingFinance(db, "demo-bk-hana-wedding");
    expect(after.collectedMinor).toBe(500_000);
    expect(after.outstandingMinor).toBe(300_000);
    expect(after.state).toBe("PARTIALLY_PAID");
  });

  it("rejects overpayment, a second deposit and payments on cancelled bookings", async () => {
    await expect(recordPayment(db, { bookingId: "demo-bk-hana-wedding", kind: "PAYMENT", amountMinor: 600_001, method: "CASH" }, ACTOR)).rejects.toMatchObject({ code: "EXCEEDS_OUTSTANDING" });
    await expect(recordPayment(db, { bookingId: "demo-bk-hana-wedding", kind: "DEPOSIT", amountMinor: 1_000, method: "CASH" }, ACTOR)).rejects.toMatchObject({ code: "DEPOSIT_ALREADY_RECORDED" });
    await expect(recordPayment(db, { bookingId: "demo-bk-malak", kind: "PAYMENT", amountMinor: 1_000, method: "CASH" }, ACTOR)).rejects.toMatchObject({ code: "BOOKING_CANCELLED" });
    await expect(recordPayment(db, { bookingId: "demo-bk-hana-wedding", kind: "PAYMENT", amountMinor: -5, method: "CASH" }, ACTOR)).rejects.toThrow();
  });

  it("records refunds against receipts without erasing them", async () => {
    await recordRefund(db, { bookingId: "demo-bk-dina", amountMinor: 20_000, method: "INSTAPAY", refundOfId: "demo-pay-08", reason: "Partial goodwill refund" }, ACTOR);
    const f = await bookingFinance(db, "demo-bk-dina");
    expect(f.receivedMinor).toBe(62_500);
    expect(f.refundedMinor).toBe(20_000);
    expect(f.collectedMinor).toBe(42_500);
    expect(f.outstandingMinor).toBe(207_500);
    await expect(recordRefund(db, { bookingId: "demo-bk-dina", amountMinor: 50_000, method: "INSTAPAY", refundOfId: "demo-pay-08", reason: "Too much" }, ACTOR)).rejects.toMatchObject({ code: "EXCEEDS_REFUNDABLE" });
    expect(await db.payment.count({ where: { bookingId: "demo-bk-dina" } })).toBe(2);
  });

  it("derives contribution from attributable expenses", async () => {
    await addExpense(db, { bookingId: "demo-bk-hana-wedding", category: "TRAVEL", amountMinor: 15_000, description: "Ride" }, ACTOR);
    const f = await bookingFinance(db, "demo-bk-hana-wedding");
    expect(f.expensesMinor).toBe(135_000);
    expect(f.contributionMinor).toBe(665_000);
  });

  it("never double-collects when the same balance is recorded twice at once", async () => {
    const results = await Promise.allSettled([
      recordPayment(db, { bookingId: "demo-bk-rana", kind: "PAYMENT", amountMinor: 382_500, method: "CASH" }, ACTOR),
      recordPayment(db, { bookingId: "demo-bk-rana", kind: "PAYMENT", amountMinor: 382_500, method: "CASH" }, ACTOR),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const f = await bookingFinance(db, "demo-bk-rana");
    expect(f.outstandingMinor).toBe(0);
    expect(f.collectedMinor).toBe(510_000);
  });
});

describe("AT-08 communication assistant", () => {
  it("answers price questions only from configured prices", async () => {
    const { draft } = await draftReply(db, { inquiry: "Hello, how much is bridal makeup?", language: "auto" });
    expect(draft.simulated).toBe(true);
    expect(draft.text).toContain("EGP 8,000");
    expect(draft.sources.some((s) => s.kind === "service" && s.label.includes("Bridal makeup"))).toBe(true);

    await db.service.update({ where: { id: "demo-svc-bridal" }, data: { priceMinor: 850_000 } });
    const updated = await draftReply(db, { inquiry: "How much is bridal makeup?", language: "auto" });
    expect(updated.draft.text).toContain("EGP 8,500");
    expect(updated.draft.text).not.toContain("EGP 8,000");
  });

  it("checks real availability for a stated day and never claims it without a date", async () => {
    const { draft } = await draftReply(db, { inquiry: "Hi! Are you available next Thursday?", language: "auto" });
    expect(draft.entities.dateKey).toBeDefined();
    expect(draft.sources.some((s) => s.kind === "availability")).toBe(true);

    const vague = await draftReply(db, { inquiry: "Are you available next week?", language: "auto" });
    expect(vague.draft.sources.some((s) => s.kind === "availability")).toBe(false);
    expect(vague.draft.clarifications.join(" ")).toMatch(/which day next week/);
  });

  it("never offers a start that would miss the customer's ready-by time", async () => {
    const { draft } = await draftReply(db, { inquiry: "Can you handle a bridal party of four? We need to be ready by 4 pm next Saturday.", language: "auto" });
    expect(draft.text).toMatch(/To be ready by 4:00\s?pm/);
    const offered = [...draft.text.matchAll(/(\d{1,2}):(\d{2})\s?(am|pm)/gi)]
      .filter((m) => draft.text.indexOf(m[0]) > draft.text.indexOf("these start times work"))
      .slice(0, 3)
      .map((m) => (Number(m[1]) % 12) * 60 + Number(m[2]) + (m[3]!.toLowerCase() === "pm" ? 720 : 0));
    expect(offered.length).toBeGreaterThan(0);
    // Party of four on the lead artist takes 135 min, so every start must be at or before 1:45 pm.
    for (const start of offered) expect(start + 135).toBeLessThanOrEqual(16 * 60);
    expect(draft.sources.find((s) => s.kind === "availability")?.detail).toContain("finishing by 4:00");
  });

  it("refuses to invent unsupported services and asks for missing details", async () => {
    const { draft } = await draftReply(db, { inquiry: "Do you also do hair styling and hijab?", language: "auto" });
    expect(draft.guardrails.length).toBeGreaterThan(0);
    expect(draft.text).not.toMatch(/hair styling is EGP/i);

    const vague = await draftReply(db, { inquiry: "hello there", language: "auto" });
    expect(vague.draft.intents).toContain("GENERAL");
    expect(vague.draft.clarifications.length).toBeGreaterThan(0);
    expect(vague.draft.text).not.toContain("EGP");
  });

  it("replies in Arabic in Sheko's voice and stores the edited final text", async () => {
    const { id, draft } = await draftReply(db, { inquiry: "مساء الخير، حضرتك متاح يوم الخميس الجاي؟ وسعر مكياج العروسة كام؟", language: "auto" });
    expect(draft.language).toBe("ar");
    expect(draft.text).toContain("8,000 ج.م");
    expect(draft.text).toMatch(/متاح|محجوز|مش بستقبل/);
    await saveFinalText(db, id, `${draft.text}\nإضافة من شيكو`, "COPIED");
    const stored = await db.communicationDraft.findUnique({ where: { id } });
    expect(stored?.status).toBe("COPIED");
    expect(stored?.finalText).toContain("إضافة من شيكو");
    expect(stored?.generatedText).toBe(draft.text);
  });
});

describe("AT-09 server-side access boundary", () => {
  const cookieStore = new Map<string, string>();
  beforeAll(() => {
    vi.doMock("next/headers", () => ({
      cookies: async () => ({
        get: (name: string) => (cookieStore.has(name) ? { name, value: cookieStore.get(name) } : undefined),
        set: (name: string, value: string) => cookieStore.set(name, value),
      }),
      headers: async () => new Headers(),
    }));
    vi.doMock("next/cache", () => ({ revalidatePath: () => undefined, refresh: () => undefined }));
  });

  it("rejects owner actions without a valid session and accepts them with one", async () => {
    const actions = await import("@/server/actions/owner");
    const denied = await actions.confirmBookingAction({ bookingId: "demo-bk-aya", agreedPrice: "2000", recordDeposit: false });
    expect(denied).toMatchObject({ ok: false, code: "UNAUTHORIZED" });
    expect((await db.booking.findUnique({ where: { id: "demo-bk-aya" } }))?.status).toBe("PENDING");

    cookieStore.set("mas_session", "forged-token");
    expect(await actions.recordPaymentAction({ bookingId: "demo-bk-hana-wedding", kind: "PAYMENT", amount: "100", method: "CASH" })).toMatchObject({ ok: false, code: "UNAUTHORIZED" });

    const session = await import("@/server/auth/session");
    expect(await session.signInWithPasscode("wrong")).toBe(false);
    expect(await session.signInWithPasscode("test-passcode")).toBe(true);
    const ok = await actions.confirmBookingAction({ bookingId: "demo-bk-aya", agreedPrice: "2,000", recordDeposit: true, depositAmount: "500", depositMethod: "CASH" });
    expect(ok).toMatchObject({ ok: true });
    expect((await db.booking.findUnique({ where: { id: "demo-bk-aya" } }))?.status).toBe("CONFIRMED");

    const invalidAmount = await actions.recordPaymentAction({ bookingId: "demo-bk-hana-wedding", kind: "PAYMENT", amount: "-10", method: "CASH" });
    expect(invalidAmount).toMatchObject({ ok: false, code: "AMOUNT_INVALID" });
  });
});

describe("AT-13 persistence", () => {
  it("keeps committed data across a fresh database connection", async () => {
    const created = await createBookingRequest(db, {
      serviceId: "demo-svc-soiree",
      dateKey: day(11),
      start: at(11, 12, 0).toISOString(),
      locationType: "STUDIO",
      partySize: 1,
      name: "Persistence Check",
      phone: "01005550401",
      language: "en",
    });
    const second = createPrismaClient(process.env.DATABASE_URL);
    try {
      const reloaded = await second.booking.findUnique({ where: { id: created.id } });
      expect(reloaded?.reference).toBe(created.reference);
    } finally {
      await second.$disconnect();
    }
    expect(DomainError).toBeDefined();
  });
});
