import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { normalizePhone } from "@/lib/phone";
import { addDaysToKey, addMinutes, cairoDateKey, cairoToUtc, isValidDateKey, minutesBetween, parseHhmm } from "@/lib/time";
import {
  ACTIVE_STATUSES,
  alternativesFor,
  computeAvailability,
  getDayHours,
  getSettings,
  loadBusy,
  resolveBookingInputs,
} from "./availability";
import { DomainError, isWriteConflict } from "./errors";
import { checkAgreedPrice, checkIncomingPayment, summarizeBooking } from "./finance";
import { type Conflict, type SlotOption, evaluatePlacement, generateDaySlots, placeService } from "./scheduling";

type Tx = Prisma.TransactionClient;

export type BookingStatusValue = "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

/** Allowed lifecycle transitions. COMPLETED and CANCELLED are terminal. */
export const TRANSITIONS: Record<BookingStatusValue, BookingStatusValue[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["IN_PROGRESS", "COMPLETED", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: BookingStatusValue, to: BookingStatusValue): boolean {
  return TRANSITIONS[from].includes(to);
}

// READ COMMITTED: after taking a row lock, every read sees the latest committed bookings.
const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000, isolationLevel: "ReadCommitted" } as const;

// ───────────── Public booking request ─────────────

export const bookingRequestSchema = z
  .object({
    serviceId: z.string().min(1),
    dateKey: z.string().refine(isValidDateKey, "Invalid date"),
    start: z.iso.datetime({ offset: true }),
    locationType: z.enum(["STUDIO", "MOBILE"]),
    zoneId: z.string().min(1).optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
    readyBy: z
      .string()
      .trim()
      .optional()
      .nullable()
      .refine((v) => !v || parseHhmm(v) !== null, "Use HH:MM"),
    partySize: z.coerce.number().int().min(1).max(20).default(1),
    name: z.string().trim().min(2, "Enter a name").max(120),
    phone: z
      .string()
      .trim()
      .refine((v) => normalizePhone(v) !== null, "Enter a valid Egyptian mobile number"),
    email: z.union([z.literal(""), z.email().max(160)]).optional().nullable(),
    notes: z.string().trim().max(1000).optional().nullable(),
    language: z.enum(["en", "ar"]).default("en"),
  })
  .superRefine((v, ctx) => {
    if (v.locationType === "MOBILE") {
      if (!v.zoneId) ctx.addIssue({ code: "custom", path: ["zoneId"], message: "Choose an area" });
      if (!v.address || v.address.length < 5)
        ctx.addIssue({ code: "custom", path: ["address"], message: "Enter the venue or home address" });
    }
  });

export type BookingRequestInput = z.input<typeof bookingRequestSchema>;

export interface CreatedRequest {
  id: string;
  reference: string;
  publicToken: string;
}

async function nextReference(tx: Tx): Promise<string> {
  const settings = await tx.businessSettings.update({
    where: { id: "default" },
    data: { nextBookingNumber: { increment: 1 } },
    select: { nextBookingNumber: true },
  });
  return `SMA-${settings.nextBookingNumber - 1}`;
}

async function findOrCreateClient(
  tx: Tx,
  input: { name: string; phone: string; email?: string | null; language: "en" | "ar"; source: string },
) {
  const candidates = await tx.client.findMany({ where: { phone: input.phone } });
  const sameName = candidates.find(
    (c) => c.fullName.trim().toLocaleLowerCase() === input.name.trim().toLocaleLowerCase(),
  );
  if (sameName) return sameName;
  // A shared phone with a different name becomes a separate client record.
  return tx.client.create({
    data: {
      fullName: input.name.trim(),
      phone: input.phone,
      email: input.email || null,
      preferredLanguage: input.language,
      source: input.source,
      isDemo: false,
    },
  });
}

export async function createBookingRequest(
  db: Db,
  raw: unknown,
  now: Date = new Date(),
): Promise<CreatedRequest> {
  const parsed = bookingRequestSchema.safeParse(raw);
  if (!parsed.success) {
    throw new DomainError("VALIDATION", "Please check the highlighted fields.", {
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    });
  }
  const input = parsed.data;
  const start = new Date(input.start);
  if (cairoDateKey(start) !== input.dateKey) {
    throw new DomainError("VALIDATION", "The selected time does not belong to the selected date.");
  }
  const readyBy = input.readyBy ? cairoToUtc(input.dateKey, parseHhmm(input.readyBy)!) : null;
  const { service } = await resolveBookingInputs(db, {
    serviceId: input.serviceId,
    locationType: input.locationType,
    zoneId: input.zoneId,
    partySize: input.partySize,
    audience: "public",
  });
  if (service.requiresReadyBy && !readyBy) {
    throw new DomainError("VALIDATION", "Enter the time you need to be ready by.", {
      fieldErrors: { readyBy: ["Required for this service"] },
    });
  }

  const availability = await computeAvailability(db, {
    serviceId: input.serviceId,
    dateKey: input.dateKey,
    locationType: input.locationType,
    zoneId: input.zoneId,
    partySize: input.partySize,
    readyBy,
    audience: "public",
    now,
  });
  const slot = availability.slots.find((s) => s.start.getTime() === start.getTime());
  if (!slot || !slot.available) {
    const alternatives = await alternativesFor(db, {
      resourceId: availability.resourceId,
      preferredStart: start,
      timing: availability.timing,
      audience: "public",
      now,
    });
    throw new DomainError("SLOT_UNAVAILABLE", "That time is no longer available.", {
      alternatives: alternatives.map(serializeSlot),
    });
  }

  const phone = normalizePhone(input.phone)!;
  const { timing, quote } = availability;
  const placement = placeService(start, timing);

  return db.$transaction(async (tx) => {
    const client = await findOrCreateClient(tx, {
      name: input.name,
      phone,
      email: input.email,
      language: input.language,
      source: "Public booking page",
    });
    const reference = await nextReference(tx);
    const publicToken = randomBytes(18).toString("base64url");
    const booking = await tx.booking.create({
      data: {
        reference,
        publicToken,
        status: "PENDING",
        clientId: client.id,
        serviceId: input.serviceId,
        resourceId: availability.resourceId,
        startsAt: placement.serviceStart,
        endsAt: placement.serviceEnd,
        blockStartsAt: placement.blockStart,
        blockEndsAt: placement.blockEnd,
        prepMin: timing.prepMin,
        cleanupMin: timing.cleanupMin,
        travelMin: timing.travelMin,
        serviceMin: timing.serviceMin,
        locationType: input.locationType,
        travelZoneId: input.locationType === "MOBILE" ? input.zoneId : null,
        address: input.locationType === "MOBILE" ? input.address : null,
        readyBy,
        partySize: input.partySize,
        notes: input.notes || null,
        source: "PUBLIC_FORM",
        servicePriceMinor: quote.servicePriceMinor,
        guestsPriceMinor: quote.guestsPriceMinor,
        travelFeeMinor: quote.travelFeeMinor,
        quotedTotalMinor: quote.totalMinor,
        depositRequiredMinor: quote.depositMinor,
        priceNeedsQuote: quote.needsQuote,
      },
    });
    await tx.bookingEvent.create({
      data: {
        bookingId: booking.id,
        type: "CREATED",
        toStatus: "PENDING",
        message: `Booking request ${reference} submitted from the public booking page.`,
        actor: "public",
        dataJson: JSON.stringify({ start: placement.serviceStart.toISOString(), partySize: input.partySize }),
      },
    });
    return { id: booking.id, reference, publicToken };
  }, TX_OPTIONS);
}

export function serializeSlot(slot: SlotOption) {
  return {
    start: slot.start.toISOString(),
    end: slot.end.toISOString(),
    blockStart: slot.blockStart.toISOString(),
    blockEnd: slot.blockEnd.toISOString(),
    available: slot.available,
    recommended: slot.recommended,
    conflicts: slot.conflicts,
  };
}

export type SerializedSlot = ReturnType<typeof serializeSlot>;

// ───────────── Slot checks (owner) ─────────────

/**
 * Serialises every change to a resource's occupied time. MySQL has no exclusion
 * constraint, so this lock plus the overlap check that follows it, in the same
 * transaction, is what prevents double booking.
 */
async function lockResource(tx: Tx, resourceId: string) {
  await tx.$queryRaw`SELECT id FROM Resource WHERE id = ${resourceId} FOR UPDATE`;
  await tx.resource.update({ where: { id: resourceId }, data: { scheduleRev: { increment: 1 } } });
}

async function lockBooking(tx: Tx, bookingId: string) {
  await tx.$queryRaw`SELECT id FROM Booking WHERE id = ${bookingId} FOR UPDATE`;
  const booking = await tx.booking.findUnique({ where: { id: bookingId }, include: { bridalEvent: true } });
  if (!booking) throw new DomainError("NOT_FOUND", "Booking not found.");
  return booking;
}

async function conflictsFor(
  db: Db | Tx,
  opts: {
    resourceId: string;
    serviceStart: Date;
    serviceEnd: Date;
    blockStart: Date;
    blockEnd: Date;
    excludeBookingId: string;
    readyBy?: Date | null;
    now: Date;
  },
): Promise<Conflict[]> {
  const dateKey = cairoDateKey(opts.serviceStart);
  const hours = await getDayHours(db, dateKey);
  const busy = await loadBusy(db, {
    resourceId: opts.resourceId,
    from: cairoToUtc(addDaysToKey(dateKey, -1), 0),
    to: cairoToUtc(addDaysToKey(dateKey, 2), 0),
    excludeBookingId: opts.excludeBookingId,
  });
  return evaluatePlacement(
    { serviceStart: opts.serviceStart, serviceEnd: opts.serviceEnd, blockStart: opts.blockStart, blockEnd: opts.blockEnd },
    { hours, busy, now: opts.now, minNoticeMin: 0, enforceNotice: false, readyBy: opts.readyBy ?? null },
  );
}

/** Hard conflicts block confirmation; a missed ready-by is reported but does not block. */
function hardConflicts(conflicts: Conflict[]): Conflict[] {
  return conflicts.filter((c) => c.code !== "MISSES_READY_BY");
}

export interface SlotCheck {
  conflicts: Conflict[];
  blocking: boolean;
  alternatives: SerializedSlot[];
}

export async function checkBookingSlot(db: Db, bookingId: string, now: Date = new Date()): Promise<SlotCheck> {
  const booking = await db.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new DomainError("NOT_FOUND", "Booking not found.");
  const conflicts = await conflictsFor(db, {
    resourceId: booking.resourceId,
    serviceStart: booking.startsAt,
    serviceEnd: booking.endsAt,
    blockStart: booking.blockStartsAt,
    blockEnd: booking.blockEndsAt,
    excludeBookingId: booking.id,
    readyBy: booking.readyBy,
    now: booking.status === "PENDING" ? now : new Date(0),
  });
  const blocking = hardConflicts(conflicts).length > 0;
  const alternatives = blocking ? await alternativesForBooking(db, booking, now) : [];
  return { conflicts, blocking, alternatives };
}

async function alternativesForBooking(
  db: Db,
  booking: { id: string; resourceId: string; startsAt: Date; prepMin: number; cleanupMin: number; travelMin: number; serviceMin: number },
  now: Date,
): Promise<SerializedSlot[]> {
  const slots = await alternativesFor(db, {
    resourceId: booking.resourceId,
    preferredStart: booking.startsAt,
    timing: {
      travelMin: booking.travelMin,
      prepMin: booking.prepMin,
      cleanupMin: booking.cleanupMin,
      serviceMin: booking.serviceMin,
      brideMin: booking.serviceMin,
      guestsMin: 0,
      parallelGuests: false,
    },
    excludeBookingId: booking.id,
    audience: "owner",
    now,
  });
  return slots.map(serializeSlot);
}

// ───────────── Lifecycle actions ─────────────

export interface ConfirmInput {
  bookingId: string;
  agreedPriceMinor?: number | null;
  deposit?: { amountMinor: number; method: "CASH" | "INSTAPAY" | "BANK_TRANSFER" | "WALLET" | "CARD"; reference?: string | null } | null;
}

export async function confirmBooking(db: Db, input: ConfirmInput, actor: string, now: Date = new Date()) {
  try {
    return await db.$transaction(async (tx) => {
      const current = await tx.booking.findUnique({ where: { id: input.bookingId } });
      if (!current) throw new DomainError("NOT_FOUND", "Booking not found.");
      await lockResource(tx, current.resourceId);
      const booking = await lockBooking(tx, input.bookingId);
      if (booking.status !== "PENDING") {
        throw new DomainError("INVALID_TRANSITION", `Only pending requests can be confirmed (this one is ${booking.status}).`);
      }
      const conflicts = await conflictsFor(tx, {
        resourceId: booking.resourceId,
        serviceStart: booking.startsAt,
        serviceEnd: booking.endsAt,
        blockStart: booking.blockStartsAt,
        blockEnd: booking.blockEndsAt,
        excludeBookingId: booking.id,
        readyBy: booking.readyBy,
        now,
      });
      const blocking = hardConflicts(conflicts);
      if (blocking.length > 0) {
        throw new DomainError("SLOT_CONFLICT", "This time is no longer free.", { conflicts: blocking });
      }

      const agreed = input.agreedPriceMinor ?? booking.agreedPriceMinor ?? booking.quotedTotalMinor;
      if (!Number.isSafeInteger(agreed) || agreed <= 0) {
        throw new DomainError("PRICE_REQUIRED", "Agree a price before confirming this booking.");
      }
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: { status: "CONFIRMED", confirmedAt: now, agreedPriceMinor: agreed, version: { increment: 1 } },
      });
      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          type: "CONFIRMED",
          fromStatus: "PENDING",
          toStatus: "CONFIRMED",
          message: `Confirmed at the agreed price.`,
          dataJson: JSON.stringify({ agreedPriceMinor: agreed }),
          actor,
        },
      });

      if (input.deposit && input.deposit.amountMinor > 0) {
        const payments = await tx.payment.findMany({ where: { bookingId: booking.id } });
        const finance = summarizeBooking({
          status: "CONFIRMED",
          agreedMinor: agreed,
          depositRequiredMinor: booking.depositRequiredMinor,
          payments,
          expenses: [],
        });
        const rule = checkIncomingPayment(finance, "CONFIRMED", "DEPOSIT", input.deposit.amountMinor);
        if (rule) throw new DomainError(rule, "The deposit amount is not valid for this booking.");
        await tx.payment.create({
          data: {
            bookingId: booking.id,
            kind: "DEPOSIT",
            amountMinor: input.deposit.amountMinor,
            method: input.deposit.method,
            reference: input.deposit.reference || null,
            receivedAt: now,
            createdBy: actor,
          },
        });
        await tx.bookingEvent.create({
          data: {
            bookingId: booking.id,
            type: "PAYMENT",
            message: `Deposit recorded.`,
            dataJson: JSON.stringify({ kind: "DEPOSIT", amountMinor: input.deposit.amountMinor, method: input.deposit.method }),
            actor,
          },
        });
      }
      return updated;
    }, TX_OPTIONS);
  } catch (error) {
    if (error instanceof DomainError && error.code === "SLOT_CONFLICT") {
      const booking = await db.booking.findUnique({ where: { id: input.bookingId } });
      const alternatives = booking ? await alternativesForBooking(db, booking, now) : [];
      throw new DomainError(error.code, error.message, { ...error.details, alternatives });
    }
    if (isWriteConflict(error)) {
      throw new DomainError("SLOT_CONFLICT", "The calendar changed at the same moment. Please try again.", { conflicts: [], alternatives: [] });
    }
    throw error;
  }
}

export async function rescheduleBooking(
  db: Db,
  input: { bookingId: string; newStart: Date; readyBy?: Date | null },
  actor: string,
  now: Date = new Date(),
) {
  try {
    return await db.$transaction(async (tx) => {
      const current = await tx.booking.findUnique({ where: { id: input.bookingId } });
      if (!current) throw new DomainError("NOT_FOUND", "Booking not found.");
      await lockResource(tx, current.resourceId);
      const booking = await lockBooking(tx, input.bookingId);
      if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") {
        throw new DomainError("INVALID_TRANSITION", "Only pending or confirmed bookings can be rescheduled.");
      }
      const placement = placeService(input.newStart, {
        travelMin: booking.travelMin,
        prepMin: booking.prepMin,
        cleanupMin: booking.cleanupMin,
        serviceMin: booking.serviceMin,
      });
      const deltaMin = minutesBetween(booking.startsAt, input.newStart);
      const readyBy =
        input.readyBy !== undefined ? input.readyBy : booking.readyBy ? addMinutes(booking.readyBy, deltaMin) : null;
      const conflicts = await conflictsFor(tx, {
        resourceId: booking.resourceId,
        serviceStart: placement.serviceStart,
        serviceEnd: placement.serviceEnd,
        blockStart: placement.blockStart,
        blockEnd: placement.blockEnd,
        excludeBookingId: booking.id,
        readyBy,
        now,
      });
      const blocking = hardConflicts(conflicts);
      if (blocking.length > 0) {
        throw new DomainError("SLOT_CONFLICT", "The new time is not free.", { conflicts: blocking });
      }
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          startsAt: placement.serviceStart,
          endsAt: placement.serviceEnd,
          blockStartsAt: placement.blockStart,
          blockEndsAt: placement.blockEnd,
          readyBy,
          version: { increment: 1 },
        },
      });
      if (booking.bridalEvent && deltaMin !== 0) {
        const participants = await tx.participant.findMany({ where: { eventId: booking.bridalEvent.id } });
        for (const p of participants) {
          await tx.participant.update({ where: { id: p.id }, data: { startsAt: addMinutes(p.startsAt, deltaMin) } });
        }
        await tx.bridalEvent.update({
          where: { id: booking.bridalEvent.id },
          data: { readyBy: addMinutes(booking.bridalEvent.readyBy, deltaMin) },
        });
      }
      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          type: "RESCHEDULED",
          message: `Rescheduled.`,
          dataJson: JSON.stringify({ from: booking.startsAt.toISOString(), to: placement.serviceStart.toISOString() }),
          actor,
        },
      });
      return updated;
    }, TX_OPTIONS);
  } catch (error) {
    if (error instanceof DomainError && error.code === "SLOT_CONFLICT") {
      const booking = await db.booking.findUnique({ where: { id: input.bookingId } });
      const alternatives = booking
        ? await alternativesForBooking(db, { ...booking, startsAt: input.newStart }, now)
        : [];
      throw new DomainError(error.code, error.message, { ...error.details, alternatives });
    }
    if (isWriteConflict(error)) {
      throw new DomainError("SLOT_CONFLICT", "The calendar changed at the same moment. Please try again.", { conflicts: [], alternatives: [] });
    }
    throw error;
  }
}

async function transition(
  db: Db,
  bookingId: string,
  to: BookingStatusValue,
  actor: string,
  now: Date,
  extra: { reason?: string } = {},
) {
  return db.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const from = booking.status as BookingStatusValue;
    if (!canTransition(from, to)) {
      throw new DomainError("INVALID_TRANSITION", `A ${from.toLowerCase()} booking cannot move to ${to.toLowerCase()}.`);
    }
    const data: Prisma.BookingUpdateInput = { status: to, version: { increment: 1 } };
    if (to === "IN_PROGRESS") data.startedAt = now;
    if (to === "COMPLETED") data.completedAt = now;
    if (to === "CANCELLED") {
      data.cancelledAt = now;
      data.cancelReason = extra.reason ?? null;
    }
    const updated = await tx.booking.update({ where: { id: bookingId }, data });
    await tx.bookingEvent.create({
      data: {
        bookingId,
        type: to === "IN_PROGRESS" ? "STARTED" : to,
        fromStatus: from,
        toStatus: to,
        message: to === "CANCELLED" ? `Cancelled: ${extra.reason ?? "no reason given"}` : `Status changed to ${to}.`,
        dataJson: extra.reason ? JSON.stringify({ reason: extra.reason }) : null,
        actor,
      },
    });
    return updated;
  }, TX_OPTIONS);
}

export function startBooking(db: Db, bookingId: string, actor: string, now: Date = new Date()) {
  return transition(db, bookingId, "IN_PROGRESS", actor, now);
}

export function completeBooking(db: Db, bookingId: string, actor: string, now: Date = new Date()) {
  return transition(db, bookingId, "COMPLETED", actor, now);
}

export async function cancelBooking(db: Db, bookingId: string, reason: string, actor: string, now: Date = new Date()) {
  const trimmed = reason.trim();
  if (trimmed.length < 3) throw new DomainError("REASON_REQUIRED", "Give a short cancellation reason.");
  return transition(db, bookingId, "CANCELLED", actor, now, { reason: trimmed });
}

export async function setAgreedPrice(db: Db, bookingId: string, agreedMinor: number, actor: string) {
  return db.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    if (booking.status === "CANCELLED" || booking.status === "COMPLETED") {
      throw new DomainError("INVALID_TRANSITION", "The price of a closed booking cannot change.");
    }
    const [payments, expenses] = await Promise.all([
      tx.payment.findMany({ where: { bookingId } }),
      tx.expense.findMany({ where: { bookingId } }),
    ]);
    const finance = summarizeBooking({
      status: booking.status,
      agreedMinor: booking.agreedPriceMinor ?? booking.quotedTotalMinor,
      depositRequiredMinor: booking.depositRequiredMinor,
      payments,
      expenses,
    });
    const rule = checkAgreedPrice(finance, agreedMinor);
    if (rule) throw new DomainError(rule, "The agreed price cannot be lower than the money already collected.");
    const updated = await tx.booking.update({
      where: { id: bookingId },
      data: { agreedPriceMinor: agreedMinor, priceNeedsQuote: false, version: { increment: 1 } },
    });
    await tx.bookingEvent.create({
      data: {
        bookingId,
        type: "PRICE_AGREED",
        message: "Agreed price updated.",
        dataJson: JSON.stringify({ from: booking.agreedPriceMinor ?? booking.quotedTotalMinor, to: agreedMinor }),
        actor,
      },
    });
    return updated;
  }, TX_OPTIONS);
}

export async function updateInternalNotes(db: Db, bookingId: string, notes: string, actor: string) {
  const booking = await db.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new DomainError("NOT_FOUND", "Booking not found.");
  await db.booking.update({ where: { id: bookingId }, data: { internalNotes: notes.trim() || null } });
  await db.bookingEvent.create({ data: { bookingId, type: "NOTE", message: "Internal note updated.", actor } });
}

/** Re-exported for the owner UI: which statuses occupy capacity. */
export const OCCUPYING_STATUSES = ACTIVE_STATUSES;

export async function availableStartsForReschedule(db: Db, bookingId: string, dateKey: string, now: Date = new Date()) {
  const booking = await db.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new DomainError("NOT_FOUND", "Booking not found.");
  const settings = await getSettings(db);
  const hours = await getDayHours(db, dateKey);
  const busy = await loadBusy(db, {
    resourceId: booking.resourceId,
    from: cairoToUtc(dateKey, 0),
    to: cairoToUtc(addDaysToKey(dateKey, 1), 0),
    excludeBookingId: booking.id,
  });
  return generateDaySlots({
    hours,
    busy,
    now,
    minNoticeMin: 0,
    enforceNotice: false,
    slotIntervalMin: settings.slotIntervalMin,
    profile: {
      travelMin: booking.travelMin,
      prepMin: booking.prepMin,
      cleanupMin: booking.cleanupMin,
      serviceMin: booking.serviceMin,
    },
  }).map(serializeSlot);
}
