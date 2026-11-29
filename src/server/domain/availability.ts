import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/server/db";
import { addDaysToKey, cairoToUtc, diffDaysKeys, cairoDateKey, weekdayOfKey } from "@/lib/time";
import { DomainError } from "./errors";
import {
  type BusyInterval,
  type DayHours,
  type Quote,
  type SlotOption,
  type TimingBreakdown,
  findAlternatives,
  generateDaySlots,
  quoteFor,
  timingFor,
} from "./scheduling";

export type DbClient = Db | Prisma.TransactionClient;

export const ACTIVE_STATUSES = ["CONFIRMED", "IN_PROGRESS"] as const;

export async function getSettings(db: DbClient) {
  const settings = await db.businessSettings.findUnique({ where: { id: "default" } });
  if (!settings) {
    throw new DomainError("NOT_INITIALISED", "Business settings are missing. Run `npm run setup` to seed the demo.");
  }
  return settings;
}

export async function getDayHours(db: DbClient, dateKey: string): Promise<DayHours> {
  const row = await db.workingHours.findUnique({ where: { weekday: weekdayOfKey(dateKey) } });
  if (!row) return { dateKey, isOpen: false, openMin: 0, closeMin: 0 };
  return { dateKey, isOpen: row.isOpen, openMin: row.openMin, closeMin: row.closeMin };
}

export async function getLeadResource(db: DbClient) {
  const lead = await db.resource.findFirst({ where: { isLead: true, isActive: true }, orderBy: { sortOrder: "asc" } });
  if (!lead) throw new DomainError("NO_LEAD_RESOURCE", "No active lead artist is configured.");
  return lead;
}

export async function assistantAvailable(db: DbClient): Promise<boolean> {
  return (await db.resource.count({ where: { kind: "ASSISTANT", isActive: true } })) > 0;
}

/** Confirmed / in-progress bookings and blocked periods that occupy a resource in [from, to). */
export async function loadBusy(
  db: DbClient,
  opts: { resourceId: string; from: Date; to: Date; excludeBookingId?: string },
): Promise<BusyInterval[]> {
  const [bookings, blocks] = await Promise.all([
    db.booking.findMany({
      where: {
        resourceId: opts.resourceId,
        status: { in: [...ACTIVE_STATUSES] },
        blockStartsAt: { lt: opts.to },
        blockEndsAt: { gt: opts.from },
        ...(opts.excludeBookingId ? { id: { not: opts.excludeBookingId } } : {}),
      },
      select: {
        id: true,
        reference: true,
        blockStartsAt: true,
        blockEndsAt: true,
        service: { select: { nameEn: true } },
        client: { select: { fullName: true } },
      },
    }),
    db.availabilityBlock.findMany({
      where: {
        OR: [{ resourceId: opts.resourceId }, { resourceId: null }],
        startsAt: { lt: opts.to },
        endsAt: { gt: opts.from },
      },
    }),
  ]);
  return [
    ...bookings.map<BusyInterval>((b) => ({
      kind: "BOOKING",
      id: b.id,
      reference: b.reference,
      label: `${b.service.nameEn} — ${b.client.fullName}`,
      start: b.blockStartsAt,
      end: b.blockEndsAt,
    })),
    ...blocks.map<BusyInterval>((b) => ({
      kind: "BLOCK",
      id: b.id,
      label: b.reason,
      start: b.startsAt,
      end: b.endsAt,
    })),
  ];
}

export interface AvailabilityQuery {
  serviceId: string;
  dateKey: string;
  locationType: "STUDIO" | "MOBILE";
  zoneId?: string | null;
  partySize: number;
  readyBy?: Date | null;
  audience: "public" | "owner";
  resourceId?: string;
  excludeBookingId?: string;
  now: Date;
}

export interface AvailabilityResult {
  dateKey: string;
  dayStatus: "OPEN" | "FULL" | "CLOSED" | "BEYOND_HORIZON" | "PAST";
  hours: DayHours;
  slots: SlotOption[];
  timing: TimingBreakdown;
  quote: Quote;
  resourceId: string;
}

export async function resolveBookingInputs(
  db: DbClient,
  q: Pick<AvailabilityQuery, "serviceId" | "locationType" | "zoneId" | "partySize" | "audience">,
) {
  const settings = await getSettings(db);
  const service = await db.service.findUnique({ where: { id: q.serviceId } });
  if (!service || !service.isActive || (q.audience === "public" && !service.isPublic)) {
    throw new DomainError("SERVICE_UNAVAILABLE", "This service is not available for booking.");
  }
  if (q.locationType === "STUDIO" && !service.allowsStudio) {
    throw new DomainError("LOCATION_NOT_OFFERED", "This service is not offered in the studio.");
  }
  if (q.locationType === "MOBILE" && !service.allowsMobile) {
    throw new DomainError("LOCATION_NOT_OFFERED", "This service is not offered on location.");
  }
  let zone = null;
  if (q.locationType === "MOBILE") {
    if (!q.zoneId) throw new DomainError("ZONE_REQUIRED", "Choose an area for on-location service.");
    zone = await db.travelZone.findUnique({ where: { id: q.zoneId } });
    if (!zone || !zone.isActive) throw new DomainError("ZONE_UNAVAILABLE", "This area is not currently served.");
  }
  const maxParty = service.supportsParty ? settings.maxPartySize : 1;
  if (!Number.isInteger(q.partySize) || q.partySize < 1 || q.partySize > maxParty) {
    throw new DomainError("PARTY_SIZE_INVALID", `Party size must be between 1 and ${maxParty}.`, { maxParty });
  }
  const hasAssistant = await assistantAvailable(db);
  const timing = timingFor(service, {
    travelMin: zone?.travelMin ?? 0,
    partySize: q.partySize,
    assistantAvailable: hasAssistant,
  });
  const quote = quoteFor(service, {
    partySize: q.partySize,
    travelFeeMinor: zone?.feeMinor ?? 0,
    zoneRequiresQuote: zone?.requiresQuote ?? false,
    depositPercent: settings.depositPercent,
  });
  return { settings, service, zone, timing, quote };
}

export async function computeAvailability(db: DbClient, q: AvailabilityQuery): Promise<AvailabilityResult> {
  const { settings, timing, quote } = await resolveBookingInputs(db, q);
  const resourceId = q.resourceId ?? (await getLeadResource(db)).id;
  const hours = await getDayHours(db, q.dateKey);
  const todayKey = cairoDateKey(q.now);
  const base = { dateKey: q.dateKey, hours, timing, quote, resourceId };

  if (diffDaysKeys(todayKey, q.dateKey) < 0) return { ...base, dayStatus: "PAST", slots: [] };
  if (q.audience === "public" && diffDaysKeys(todayKey, q.dateKey) > settings.bookingHorizonDays) {
    return { ...base, dayStatus: "BEYOND_HORIZON", slots: [] };
  }
  if (!hours.isOpen) return { ...base, dayStatus: "CLOSED", slots: [] };

  const busy = await loadBusy(db, {
    resourceId,
    from: cairoToUtc(q.dateKey, 0),
    to: cairoToUtc(addDaysToKey(q.dateKey, 1), 0),
    excludeBookingId: q.excludeBookingId,
  });
  const slots = generateDaySlots({
    hours,
    busy,
    now: q.now,
    minNoticeMin: settings.minNoticeHours * 60,
    enforceNotice: q.audience === "public",
    profile: timing,
    slotIntervalMin: settings.slotIntervalMin,
    readyBy: q.readyBy ?? null,
    readyByBufferMin: settings.partyFinalBufferMin,
  });
  const anyOpen = slots.some((s) => s.available);
  return { ...base, dayStatus: anyOpen ? "OPEN" : "FULL", slots };
}

export interface DaySummary {
  dateKey: string;
  status: AvailabilityResult["dayStatus"];
  openCount: number;
}

/** Per-day summary used by the public date strip (one busy query for the whole range). */
export async function summarizeRange(
  db: DbClient,
  q: Omit<AvailabilityQuery, "dateKey" | "readyBy"> & { fromKey: string; days: number },
): Promise<DaySummary[]> {
  const { settings, timing } = await resolveBookingInputs(db, q);
  const resourceId = q.resourceId ?? (await getLeadResource(db)).id;
  const todayKey = cairoDateKey(q.now);
  const busy = await loadBusy(db, {
    resourceId,
    from: cairoToUtc(q.fromKey, 0),
    to: cairoToUtc(addDaysToKey(q.fromKey, q.days), 0),
  });
  const hoursRows = await db.workingHours.findMany();
  const result: DaySummary[] = [];
  for (let i = 0; i < q.days; i++) {
    const dateKey = addDaysToKey(q.fromKey, i);
    const row = hoursRows.find((h) => h.weekday === weekdayOfKey(dateKey));
    const hours: DayHours = row
      ? { dateKey, isOpen: row.isOpen, openMin: row.openMin, closeMin: row.closeMin }
      : { dateKey, isOpen: false, openMin: 0, closeMin: 0 };
    if (diffDaysKeys(todayKey, dateKey) < 0) {
      result.push({ dateKey, status: "PAST", openCount: 0 });
      continue;
    }
    if (q.audience === "public" && diffDaysKeys(todayKey, dateKey) > settings.bookingHorizonDays) {
      result.push({ dateKey, status: "BEYOND_HORIZON", openCount: 0 });
      continue;
    }
    if (!hours.isOpen) {
      result.push({ dateKey, status: "CLOSED", openCount: 0 });
      continue;
    }
    const slots = generateDaySlots({
      hours,
      busy,
      now: q.now,
      minNoticeMin: settings.minNoticeHours * 60,
      enforceNotice: q.audience === "public",
      profile: timing,
      slotIntervalMin: settings.slotIntervalMin,
    });
    const openCount = slots.filter((s) => s.available).length;
    result.push({ dateKey, status: openCount > 0 ? "OPEN" : "FULL", openCount });
  }
  return result;
}

/** Nearest open alternatives for a timing profile on the requested day and the following days. */
export async function alternativesFor(
  db: DbClient,
  opts: {
    resourceId: string;
    preferredStart: Date;
    timing: TimingBreakdown;
    readyBy?: Date | null;
    excludeBookingId?: string;
    audience: "public" | "owner";
    now: Date;
    days?: number;
    limit?: number;
  },
): Promise<SlotOption[]> {
  const settings = await getSettings(db);
  const startKey = cairoDateKey(opts.preferredStart);
  const days = opts.days ?? 7;
  const busy = await loadBusy(db, {
    resourceId: opts.resourceId,
    from: cairoToUtc(startKey, 0),
    to: cairoToUtc(addDaysToKey(startKey, days), 0),
    excludeBookingId: opts.excludeBookingId,
  });
  const dayList = [];
  for (let i = 0; i < days; i++) {
    const hours = await getDayHours(db, addDaysToKey(startKey, i));
    dayList.push({ hours, busy });
  }
  return findAlternatives({
    preferredStart: opts.preferredStart,
    days: dayList,
    limit: opts.limit ?? 4,
    base: {
      now: opts.now,
      minNoticeMin: settings.minNoticeHours * 60,
      enforceNotice: opts.audience === "public",
      profile: opts.timing,
      slotIntervalMin: settings.slotIntervalMin,
      // Alternatives on later days cannot honour a same-day ready-by time.
      readyBy: null,
    },
  });
}
