import { z } from "zod";
import type { Db } from "@/server/db";
import { addDaysToKey, addMinutes, cairoDateKey, cairoToUtc, minutesBetween } from "@/lib/time";
import { getDayHours, getSettings, loadBusy } from "./availability";
import { type PlanParticipant, analyzePlan, participantEnd, suggestFix } from "./bridal";
import { DomainError, isOverlapViolation } from "./errors";
import { evaluatePlacement, placeService } from "./scheduling";

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;

export const planUpdateSchema = z.object({
  eventId: z.string().min(1),
  participants: z
    .array(
      z.object({
        id: z.string().min(1),
        resourceId: z.string().min(1),
        startsAt: z.iso.datetime({ offset: true }),
        durationMin: z.number().int().min(15).max(480),
        prepStatus: z.enum(["NOT_STARTED", "IN_PROGRESS", "READY"]),
      }),
    )
    .min(1),
});

export type PlanUpdateInput = z.input<typeof planUpdateSchema>;

export async function loadBridalPlan(db: Db, eventId: string) {
  const event = await db.bridalEvent.findUnique({
    where: { id: eventId },
    include: {
      booking: { include: { client: true, service: true, travelZone: true, resource: true } },
      participants: { include: { service: true, resource: true }, orderBy: [{ startsAt: "asc" }, { sortOrder: "asc" }] },
    },
  });
  if (!event) return null;
  const resources = await db.resource.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
  const planParticipants: PlanParticipant[] = event.participants.map((p) => ({
    id: p.id,
    name: p.name,
    resourceId: p.resourceId,
    start: p.startsAt,
    durationMin: p.durationMin,
    requiredMin: p.service.durationMin,
  }));
  const rules = { readyBy: event.readyBy, changeoverMin: event.changeoverMin, finalBufferMin: event.finalBufferMin };
  const analysis = analyzePlan(planParticipants, rules);
  const dayKey = cairoDateKey(event.readyBy);
  const hours = await getDayHours(db, dayKey);
  const earliest = hours.isOpen ? cairoToUtc(dayKey, hours.openMin) : addMinutes(event.readyBy, -8 * 60);
  const suggestion = suggestFix(planParticipants, rules, resources.map((r) => r.id), earliest);
  return { event, resources, analysis, suggestion, earliest };
}

export type BridalPlan = NonNullable<Awaited<ReturnType<typeof loadBridalPlan>>>;

export async function saveBridalPlan(db: Db, raw: unknown, actor: string, now: Date = new Date()) {
  const input = planUpdateSchema.parse(raw);
  try {
    return await db.$transaction(async (tx) => {
      const event = await tx.bridalEvent.findUnique({
        where: { id: input.eventId },
        include: { participants: { include: { service: true } }, booking: true },
      });
      if (!event) throw new DomainError("NOT_FOUND", "Bridal event not found.");
      const booking = event.booking;
      if (booking.status === "CANCELLED" || booking.status === "COMPLETED") {
        throw new DomainError("INVALID_TRANSITION", "The schedule of a closed booking cannot change.");
      }
      const known = new Map(event.participants.map((p) => [p.id, p]));
      const resourceIds = new Set(
        (await tx.resource.findMany({ where: { isActive: true }, select: { id: true } })).map((r) => r.id),
      );
      const eventDay = cairoDateKey(event.readyBy);
      for (const update of input.participants) {
        if (!known.has(update.id)) throw new DomainError("VALIDATION", "A participant does not belong to this event.");
        if (!resourceIds.has(update.resourceId)) throw new DomainError("VALIDATION", "Assign an active artist or assistant.");
        if (cairoDateKey(new Date(update.startsAt)) !== eventDay) {
          throw new DomainError("VALIDATION", "Preparation must happen on the event day.");
        }
      }

      if (booking.status === "CONFIRMED" || booking.status === "IN_PROGRESS") {
        await tx.$queryRaw`SELECT "id" FROM "Resource" WHERE "id" = ${booking.resourceId} FOR UPDATE`;
      }

      for (const update of input.participants) {
        await tx.participant.update({
          where: { id: update.id },
          data: {
            resourceId: update.resourceId,
            startsAt: new Date(update.startsAt),
            durationMin: update.durationMin,
            prepStatus: update.prepStatus,
          },
        });
      }

      // Keep the booking's occupied window in step with the run-of-show envelope.
      const all = await tx.participant.findMany({ where: { eventId: event.id } });
      const start = new Date(Math.min(...all.map((p) => p.startsAt.getTime())));
      const end = new Date(Math.max(...all.map((p) => participantEnd({ start: p.startsAt, durationMin: p.durationMin }).getTime())));
      const serviceMin = minutesBetween(start, end);
      const placement = placeService(start, {
        travelMin: booking.travelMin,
        prepMin: booking.prepMin,
        cleanupMin: booking.cleanupMin,
        serviceMin,
      });

      if (booking.status === "CONFIRMED" || booking.status === "IN_PROGRESS") {
        const dateKey = cairoDateKey(start);
        const busy = await loadBusy(tx, {
          resourceId: booking.resourceId,
          from: cairoToUtc(addDaysToKey(dateKey, -1), 0),
          to: cairoToUtc(addDaysToKey(dateKey, 2), 0),
          excludeBookingId: booking.id,
        });
        const conflicts = evaluatePlacement(placement, {
          hours: await getDayHours(tx, dateKey),
          busy,
          now: new Date(0),
          minNoticeMin: 0,
          enforceNotice: false,
        }).filter((c) => c.code === "OVERLAP_BOOKING" || c.code === "BLOCKED");
        if (conflicts.length > 0) {
          throw new DomainError(
            "SLOT_CONFLICT",
            "This schedule would overlap another confirmed booking for the lead artist.",
            { conflicts },
          );
        }
      }

      await tx.booking.update({
        where: { id: booking.id },
        data: {
          startsAt: placement.serviceStart,
          endsAt: placement.serviceEnd,
          blockStartsAt: placement.blockStart,
          blockEndsAt: placement.blockEnd,
          serviceMin,
          readyBy: event.readyBy,
          version: { increment: 1 },
        },
      });
      await tx.bookingEvent.create({
        data: {
          bookingId: booking.id,
          type: "SCHEDULE",
          message: "Bridal run-of-show updated.",
          dataJson: JSON.stringify({ start: start.toISOString(), end: end.toISOString(), savedAt: now.toISOString() }),
          actor,
        },
      });
      return { bookingId: booking.id };
    }, TX_OPTIONS);
  } catch (error) {
    if (isOverlapViolation(error)) {
      throw new DomainError("SLOT_CONFLICT", "This schedule would overlap another confirmed booking.", { conflicts: [] });
    }
    throw error;
  }
}

/** Creates a first draft run-of-show from a party booking (bride on the lead artist, guests on the assistant). */
export async function createBridalPlanFromBooking(db: Db, bookingId: string, actor: string) {
  const settings = await getSettings(db);
  return db.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      include: { client: true, service: true, bridalEvent: true, travelZone: true },
    });
    if (!booking) throw new DomainError("NOT_FOUND", "Booking not found.");
    if (booking.bridalEvent) return booking.bridalEvent;
    if (!booking.service.supportsParty) throw new DomainError("VALIDATION", "This service does not support a party.");
    const lead = await tx.resource.findFirst({ where: { isLead: true, isActive: true } });
    const assistant = await tx.resource.findFirst({ where: { kind: "ASSISTANT", isActive: true }, orderBy: { sortOrder: "asc" } });
    const guestService = await tx.service.findFirst({ where: { category: "GUEST", isActive: true } });
    if (!lead) throw new DomainError("NO_LEAD_RESOURCE", "No lead artist configured.");

    const readyBy = booking.readyBy ?? booking.endsAt;
    const latestEnd = addMinutes(readyBy, -settings.partyFinalBufferMin);
    const brideStart = addMinutes(latestEnd, -booking.service.durationMin);
    const guestDuration = booking.service.guestDurationMin ?? guestService?.durationMin ?? 45;
    const event = await tx.bridalEvent.create({
      data: {
        bookingId,
        title: `${booking.client.fullName} — party of ${booking.partySize}`,
        venue: booking.address ?? "Studio (Maadi)",
        readyBy,
        changeoverMin: settings.partyChangeoverMin,
        finalBufferMin: settings.partyFinalBufferMin,
      },
    });
    await tx.participant.create({
      data: {
        eventId: event.id,
        name: booking.client.fullName,
        role: "BRIDE",
        serviceId: booking.serviceId,
        durationMin: booking.service.durationMin,
        resourceId: lead.id,
        startsAt: brideStart,
        sortOrder: 0,
      },
    });
    let cursorEnd = latestEnd;
    for (let i = booking.partySize - 1; i >= 1; i--) {
      const start = addMinutes(cursorEnd, -guestDuration);
      await tx.participant.create({
        data: {
          eventId: event.id,
          name: `Guest ${i}`,
          role: "BRIDESMAID",
          serviceId: guestService?.id ?? booking.serviceId,
          durationMin: guestDuration,
          resourceId: (assistant ?? lead).id,
          startsAt: start,
          sortOrder: i,
        },
      });
      cursorEnd = addMinutes(start, -settings.partyChangeoverMin);
    }
    await tx.bookingEvent.create({
      data: { bookingId, type: "SCHEDULE", message: "Draft run-of-show created.", actor },
    });
    return event;
  }, TX_OPTIONS);
}
