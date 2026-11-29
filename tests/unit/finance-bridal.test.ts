import { describe, expect, it } from "vitest";
import { cairoToUtc } from "@/lib/time";
import { checkAgreedPrice, checkIncomingPayment, checkRefund, summarizeBooking } from "@/server/domain/finance";
import { type PlanParticipant, analyzePlan, suggestFix } from "@/server/domain/bridal";

describe("booking finance (FIN-01 reference example)", () => {
  const base = {
    status: "CONFIRMED" as const,
    agreedMinor: 800_000,
    depositRequiredMinor: 200_000,
    payments: [{ id: "p1", kind: "DEPOSIT" as const, amountMinor: 200_000 }],
    expenses: [{ amountMinor: 70_000 }, { amountMinor: 30_000 }, { amountMinor: 20_000 }],
  };

  it("agreed 8,000 − deposit 2,000 → outstanding 6,000; expenses 1,200 → contribution 6,800", () => {
    const f = summarizeBooking(base);
    expect(f.collectedMinor).toBe(200_000);
    expect(f.outstandingMinor).toBe(600_000);
    expect(f.expensesMinor).toBe(120_000);
    expect(f.contributionMinor).toBe(680_000);
    expect(f.state).toBe("DEPOSIT_PAID");
  });

  it("a further payment reduces the balance and changes the state", () => {
    const f = summarizeBooking({ ...base, payments: [...base.payments, { id: "p2", kind: "PAYMENT", amountMinor: 300_000 }] });
    expect(f.outstandingMinor).toBe(300_000);
    expect(f.state).toBe("PARTIALLY_PAID");
    const paid = summarizeBooking({ ...base, payments: [...base.payments, { id: "p2", kind: "PAYMENT", amountMinor: 600_000 }] });
    expect(paid.outstandingMinor).toBe(0);
    expect(paid.state).toBe("PAID");
  });

  it("refunds reduce cash collected without erasing receipts", () => {
    const f = summarizeBooking({
      ...base,
      status: "CANCELLED",
      payments: [...base.payments, { id: "r1", kind: "REFUND", amountMinor: 200_000, refundOfId: "p1" }],
      expenses: [],
    });
    expect(f.receivedMinor).toBe(200_000);
    expect(f.refundedMinor).toBe(200_000);
    expect(f.collectedMinor).toBe(0);
    expect(f.outstandingMinor).toBe(0);
    expect(f.state).toBe("REFUNDED");
  });

  it("rejects invalid amounts and inconsistent ledger moves", () => {
    const f = summarizeBooking(base);
    expect(checkIncomingPayment(f, "CONFIRMED", "PAYMENT", 0)).toBe("AMOUNT_INVALID");
    expect(checkIncomingPayment(f, "CONFIRMED", "PAYMENT", 12.5)).toBe("AMOUNT_INVALID");
    expect(checkIncomingPayment(f, "CONFIRMED", "PAYMENT", 600_001)).toBe("EXCEEDS_OUTSTANDING");
    expect(checkIncomingPayment(f, "CONFIRMED", "DEPOSIT", 100_000)).toBe("DEPOSIT_ALREADY_RECORDED");
    expect(checkIncomingPayment(f, "CANCELLED", "PAYMENT", 100)).toBe("BOOKING_CANCELLED");
    expect(checkIncomingPayment(f, "CONFIRMED", "PAYMENT", 600_000)).toBeNull();
    expect(checkRefund(f, base.payments, 200_001, null)).toBe("EXCEEDS_REFUNDABLE");
    expect(checkRefund(f, base.payments, 50_000, "missing")).toBe("REFUND_TARGET_INVALID");
    expect(checkRefund(f, base.payments, 50_000, "p1")).toBeNull();
    expect(checkAgreedPrice(f, 150_000)).toBe("PRICE_BELOW_COLLECTED");
  });
});

describe("bridal run-of-show (BR-01 demo scenario)", () => {
  const DAY = "2026-12-12";
  const at = (h: number, m = 0) => cairoToUtc(DAY, h * 60 + m);
  const rules = { readyBy: at(16), changeoverMin: 10, finalBufferMin: 15 };
  const participants: PlanParticipant[] = [
    { id: "bride", name: "Bride", resourceId: "sheko", start: at(13, 30), durationMin: 120, requiredMin: 120 },
    { id: "mother", name: "Mother", resourceId: "nour", start: at(12), durationMin: 60, requiredMin: 60 },
    { id: "bm1", name: "Bridesmaid 1", resourceId: "nour", start: at(13, 10), durationMin: 45, requiredMin: 45 },
    { id: "bm2", name: "Bridesmaid 2", resourceId: "sheko", start: at(15), durationMin: 45, requiredMin: 45 },
  ];

  it("detects the seeded clash on the lead artist", () => {
    const a = analyzePlan(participants, rules);
    const overlap = a.issues.find((i) => i.code === "RESOURCE_OVERLAP");
    expect(overlap?.participantIds.sort()).toEqual(["bm2", "bride"]);
    expect(a.participantState.bm2).toBe("error");
    expect(a.participantState.mother).toBe("ok");
  });

  it("resolves by reassigning the bridesmaid to the assistant", () => {
    const fixed = participants.map((p) => (p.id === "bm2" ? { ...p, resourceId: "nour" } : p));
    const a = analyzePlan(fixed, rules);
    expect(a.errorCount).toBe(0);
    expect(a.envelope?.start).toEqual(at(12));
    expect(a.envelope?.end).toEqual(at(15, 45));
  });

  it("flags short changeovers, short slots and missed deadlines", () => {
    const tight = participants.map((p) => (p.id === "bm1" ? { ...p, start: at(13, 5) } : p.id === "bm2" ? { ...p, resourceId: "nour", start: at(13, 55) } : p));
    const codes = analyzePlan(tight, rules).issues.map((i) => i.code);
    expect(codes).toContain("CHANGEOVER_SHORT");

    const short = participants.map((p) => (p.id === "bride" ? { ...p, durationMin: 90 } : p));
    expect(analyzePlan(short, rules).issues.some((i) => i.code === "DURATION_SHORT" && i.minutes === 30)).toBe(true);

    const late = participants.map((p) => (p.id === "bride" ? { ...p, start: at(14, 30) } : p));
    const lateIssues = analyzePlan(late, rules).issues;
    expect(lateIssues.find((i) => i.code === "MISSES_READY_BY")?.minutes).toBe(30);
  });

  it("suggests a deterministic fix that removes the clash", () => {
    const suggestion = suggestFix(participants, rules, ["sheko", "nour"], at(8));
    expect(suggestion).not.toBeNull();
    expect(suggestion?.participantId).toBe("bm2");
    expect(suggestion?.remainingErrors).toBe(0);
    const applied = participants.map((p) =>
      p.id === suggestion!.participantId ? { ...p, resourceId: suggestion!.resourceId, start: suggestion!.start } : p,
    );
    expect(analyzePlan(applied, rules).errorCount).toBe(0);
  });
});
