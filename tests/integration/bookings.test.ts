import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DomainError } from "@/server/domain/errors";
import {
  cancelBooking,
  checkBookingSlot,
  completeBooking,
  confirmBooking,
  createBookingRequest,
  rescheduleBooking,
  startBooking,
} from "@/server/domain/bookings";
import { computeAvailability } from "@/server/domain/availability";
import { listBookings } from "@/server/queries";
import { ACTOR, at, day, db, freshDemo } from "./helpers";

const request = (overrides: Record<string, unknown> = {}) => ({
  serviceId: "demo-svc-soiree",
  dateKey: day(10),
  start: at(10, 11).toISOString(),
  locationType: "STUDIO",
  partySize: 1,
  name: "Test Customer",
  phone: "0100 555 0199",
  email: "",
  notes: "Integration test request",
  language: "en",
  ...overrides,
});

async function expectDomainError(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
    return error as DomainError;
  }
  throw new Error(`Expected DomainError ${code}`);
}

beforeEach(async () => {
  await freshDemo();
});

afterAll(async () => {
  await db.$disconnect();
});

describe("AT-01 public booking request", () => {
  it("persists a pending request that the owner workspace lists", async () => {
    const created = await createBookingRequest(db, request());
    expect(created.reference).toMatch(/^SMA-11\d\d$/);
    expect(created.publicToken.length).toBeGreaterThan(20);

    const stored = await db.booking.findUnique({ where: { id: created.id }, include: { client: true, events: true } });
    expect(stored?.status).toBe("PENDING");
    expect(stored?.client.phone).toBe("+201005550199");
    expect(stored?.events.map((e) => e.type)).toEqual(["CREATED"]);

    const { bookings } = await listBookings({ status: "PENDING" });
    expect(bookings.map((b) => b.booking.reference)).toContain(created.reference);
  });

  it("validates input on the server and rejects unknown or private services", async () => {
    const bad = await expectDomainError(createBookingRequest(db, request({ phone: "123", name: "" })), "VALIDATION");
    expect(Object.keys(bad.details?.fieldErrors as object)).toEqual(expect.arrayContaining(["phone", "name"]));
    await expectDomainError(createBookingRequest(db, request({ serviceId: "nope" })), "SERVICE_UNAVAILABLE");
    await expectDomainError(createBookingRequest(db, request({ serviceId: "demo-svc-trial", locationType: "MOBILE", zoneId: "demo-zone-maadi", address: "Somewhere 12" })), "LOCATION_NOT_OFFERED");
  });

  it("keeps a shared phone as separate client records when the name differs", async () => {
    await createBookingRequest(db, request({ phone: "0100 555 0101", name: "Salma Adel" }));
    await createBookingRequest(db, request({ phone: "0100 555 0101", name: "Nour Adel", start: at(10, 15).toISOString() }));
    const clients = await db.client.findMany({ where: { phone: "+201005550101" } });
    expect(clients.map((c) => c.fullName).sort()).toEqual(["Nour Adel", "Salma Adel"]);
  });
});

describe("AT-02 availability respects occupied slots, durations and buffers", () => {
  it("blocks starts whose setup or travel buffers touch a confirmed booking", async () => {
    // Salma's confirmed studio soirée on day +3: service 18:30–19:30, occupied 18:15–19:45.
    const studio = await computeAvailability(db, { serviceId: "demo-svc-soiree", dateKey: day(3), locationType: "STUDIO", partySize: 1, audience: "public", now: new Date() });
    const open = (h: number, m = 0) => studio.slots.find((s) => s.start.getTime() === at(3, h, m).getTime())?.available;
    expect(open(17, 0)).toBe(true); // occupied 16:45–18:15 — touches but does not overlap
    expect(open(17, 30)).toBe(false); // pack-down runs into Salma's setup
    expect(open(19, 0)).toBe(false);

    // The same 17:00 start on location in New Cairo adds 45 min travel each way → overlaps.
    const mobile = await computeAvailability(db, { serviceId: "demo-svc-soiree", dateKey: day(3), locationType: "MOBILE", zoneId: "demo-zone-newcairo", partySize: 1, audience: "public", now: new Date() });
    expect(mobile.slots.find((s) => s.start.getTime() === at(3, 17).getTime())?.available).toBe(false);
    expect(mobile.timing.travelMin).toBe(45);
  });

  it("refuses a public request for an occupied time and offers alternatives", async () => {
    const err = await expectDomainError(createBookingRequest(db, request({ dateKey: day(3), start: at(3, 18, 30).toISOString() })), "SLOT_UNAVAILABLE");
    const alternatives = err.details?.alternatives as Array<{ start: string }>;
    expect(alternatives.length).toBeGreaterThan(0);
  });

  it("removes blocked periods and the full-day closure", async () => {
    const dayOff = await computeAvailability(db, { serviceId: "demo-svc-soiree", dateKey: day(8), locationType: "STUDIO", partySize: 1, audience: "public", now: new Date() });
    expect(dayOff.dayStatus).toBe("FULL");
  });

  it("confirms a free pending request and records its deposit", async () => {
    await confirmBooking(db, { bookingId: "demo-bk-aya", agreedPriceMinor: 200_000, deposit: { amountMinor: 50_000, method: "INSTAPAY", reference: "IP-T-1" } }, ACTOR);
    const b = await db.booking.findUnique({ where: { id: "demo-bk-aya" }, include: { payments: true } });
    expect(b?.status).toBe("CONFIRMED");
    expect(b?.agreedPriceMinor).toBe(200_000);
    expect(b?.payments).toHaveLength(1);
    expect(b?.payments[0]).toMatchObject({ kind: "DEPOSIT", amountMinor: 50_000, method: "INSTAPAY" });
  });
});

describe("AT-03 conflicting confirmation", () => {
  it("returns actionable feedback and creates nothing", async () => {
    const slot = await checkBookingSlot(db, "demo-bk-nada");
    expect(slot.blocking).toBe(true);

    const err = await expectDomainError(
      confirmBooking(db, { bookingId: "demo-bk-nada", agreedPriceMinor: 250_000, deposit: { amountMinor: 62_500, method: "CASH" } }, ACTOR),
      "SLOT_CONFLICT",
    );
    const conflicts = err.details?.conflicts as Array<{ code: string; withReference?: string }>;
    expect(conflicts[0]).toMatchObject({ code: "OVERLAP_BOOKING", withReference: "SMA-1012" });
    const alternatives = err.details?.alternatives as Array<{ start: string }>;
    expect(alternatives.length).toBeGreaterThan(0);

    const nada = await db.booking.findUnique({ where: { id: "demo-bk-nada" }, include: { payments: true } });
    expect(nada?.status).toBe("PENDING");
    expect(nada?.payments).toHaveLength(0);

    // Owner picks the first alternative, then confirmation succeeds.
    await rescheduleBooking(db, { bookingId: "demo-bk-nada", newStart: new Date(alternatives[0]!.start) }, ACTOR);
    await confirmBooking(db, { bookingId: "demo-bk-nada", agreedPriceMinor: 250_000 }, ACTOR);
    expect((await db.booking.findUnique({ where: { id: "demo-bk-nada" } }))?.status).toBe("CONFIRMED");
  });

  it("lets only one of two simultaneous confirmations for the same slot succeed", async () => {
    // Two pending requests for the same free time (pending requests do not reserve capacity).
    const a = await createBookingRequest(db, request({ name: "Racer One", phone: "01005550201" }));
    const b = await createBookingRequest(db, request({ name: "Racer Two", phone: "01005550202" }));
    const results = await Promise.allSettled([
      confirmBooking(db, { bookingId: a.id, agreedPriceMinor: 250_000 }, ACTOR),
      confirmBooking(db, { bookingId: b.id, agreedPriceMinor: 250_000 }, ACTOR),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect((rejected.reason as DomainError).code).toBe("SLOT_CONFLICT");
    const confirmed = await db.booking.count({ where: { id: { in: [a.id, b.id] }, status: "CONFIRMED" } });
    expect(confirmed).toBe(1);
  });

  it("serialises a burst of simultaneous confirmations on one artist (MySQL row lock)", async () => {
    const ids = [];
    for (let i = 0; i < 4; i++) {
      ids.push((await createBookingRequest(db, request({ name: `Burst ${i}`, phone: `0100555031${i}` }))).id);
    }
    const results = await Promise.allSettled(ids.map((id) => confirmBooking(db, { bookingId: id, agreedPriceMinor: 250_000 }, ACTOR)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected") as PromiseRejectedResult[]) {
      expect((r.reason as DomainError).code).toBe("SLOT_CONFLICT");
    }
    expect(await db.booking.count({ where: { id: { in: ids }, status: "CONFIRMED" } })).toBe(1);
  });

  it("keeps the database check that the occupied time contains the service", async () => {
    const created = await createBookingRequest(db, request({ dateKey: day(4), start: at(4, 9, 30).toISOString() }));
    // Bypass the service layer: a service ending after its occupied block is refused by the CHECK constraint.
    await expect(db.booking.update({ where: { id: created.id }, data: { endsAt: at(4, 23, 0) } })).rejects.toThrow();
  });
});

describe("AT-04 reschedule and cancellation", () => {
  it("moves a confirmed booking and records the change", async () => {
    await rescheduleBooking(db, { bookingId: "demo-bk-salma-next", newStart: at(3, 15, 0) }, ACTOR);
    const b = await db.booking.findUnique({ where: { id: "demo-bk-salma-next" }, include: { events: true } });
    expect(b?.startsAt).toEqual(at(3, 15, 0));
    expect(b?.blockStartsAt).toEqual(at(3, 14, 45));
    expect(b?.events.some((e) => e.type === "RESCHEDULED")).toBe(true);
  });

  it("refuses to move onto an occupied time", async () => {
    await expectDomainError(rescheduleBooking(db, { bookingId: "demo-bk-salma-next", newStart: at(4, 13, 0) }, ACTOR), "SLOT_CONFLICT");
  });

  it("releases capacity on cancellation while preserving history and payments", async () => {
    await cancelBooking(db, "demo-bk-salma-next", "Client travelling", ACTOR);
    const b = await db.booking.findUnique({ where: { id: "demo-bk-salma-next" }, include: { payments: true, events: true } });
    expect(b?.status).toBe("CANCELLED");
    expect(b?.cancelReason).toBe("Client travelling");
    expect(b?.payments).toHaveLength(1);
    expect(b?.events.map((e) => e.type)).toContain("CANCELLED");

    const free = await computeAvailability(db, { serviceId: "demo-svc-soiree", dateKey: day(3), locationType: "STUDIO", partySize: 1, audience: "public", now: new Date() });
    expect(free.slots.find((s) => s.start.getTime() === at(3, 18, 30).getTime())?.available).toBe(true);
    const taken = await createBookingRequest(db, request({ dateKey: day(3), start: at(3, 18, 30).toISOString() }));
    await confirmBooking(db, { bookingId: taken.id, agreedPriceMinor: 250_000 }, ACTOR);
  });

  it("enforces the lifecycle state machine", async () => {
    await expectDomainError(completeBooking(db, "demo-bk-aya", ACTOR), "INVALID_TRANSITION");
    await expectDomainError(confirmBooking(db, { bookingId: "demo-bk-salma-eng" }, ACTOR), "INVALID_TRANSITION");
    await startBooking(db, "demo-bk-yara", ACTOR);
    await completeBooking(db, "demo-bk-yara", ACTOR);
    await expectDomainError(cancelBooking(db, "demo-bk-yara", "too late", ACTOR), "INVALID_TRANSITION");
    await expectDomainError(cancelBooking(db, "demo-bk-aya", "", ACTOR), "REASON_REQUIRED");
  });
});
