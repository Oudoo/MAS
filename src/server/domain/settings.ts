import { z } from "zod";
import type { Db } from "@/server/db";
import { DomainError } from "./errors";

const minutesOfDay = z.number().int().min(0).max(24 * 60);

export const businessSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  displayNameAr: z.string().trim().min(2).max(80),
  taglineEn: z.string().trim().max(160),
  taglineAr: z.string().trim().max(160),
  defaultLanguage: z.enum(["en", "ar"]),
});

export const bookingRulesSchema = z.object({
  slotIntervalMin: z.number().int().refine((v) => [15, 30, 60].includes(v), "Use 15, 30 or 60"),
  minNoticeHours: z.number().int().min(0).max(24 * 14),
  bookingHorizonDays: z.number().int().min(7).max(365),
  partyChangeoverMin: z.number().int().min(0).max(60),
  partyFinalBufferMin: z.number().int().min(0).max(120),
  maxPartySize: z.number().int().min(1).max(20),
});

export const policySchema = z.object({
  depositPercent: z.number().int().min(0).max(100),
  depositPolicyEn: z.string().trim().max(600),
  depositPolicyAr: z.string().trim().max(600),
  cancellationPolicyEn: z.string().trim().max(600),
  cancellationPolicyAr: z.string().trim().max(600),
  balancePolicyEn: z.string().trim().max(600),
  balancePolicyAr: z.string().trim().max(600),
});

export const serviceSchema = z.object({
  id: z.string().min(1),
  nameEn: z.string().trim().min(2).max(80),
  nameAr: z.string().trim().min(2).max(80),
  priceMinor: z.number().int().min(0),
  priceType: z.enum(["FIXED", "FROM", "QUOTE"]),
  guestPriceMinor: z.number().int().min(0).nullable(),
  durationMin: z.number().int().min(15).max(600),
  prepMin: z.number().int().min(0).max(120),
  cleanupMin: z.number().int().min(0).max(120),
  allowsStudio: z.boolean(),
  allowsMobile: z.boolean(),
  isPublic: z.boolean(),
  isActive: z.boolean(),
});

export const zoneSchema = z.object({
  id: z.string().min(1),
  travelMin: z.number().int().min(0).max(300),
  feeMinor: z.number().int().min(0),
  requiresQuote: z.boolean(),
  isActive: z.boolean(),
});

export const hoursSchema = z
  .array(z.object({ weekday: z.number().int().min(0).max(6), isOpen: z.boolean(), openMin: minutesOfDay, closeMin: minutesOfDay }))
  .length(7)
  .refine((rows) => rows.every((r) => !r.isOpen || r.closeMin > r.openMin), "Closing time must be after opening time");

export const resourceSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(60),
  nameAr: z.string().trim().min(2).max(60),
  isActive: z.boolean(),
});

export const blockSchema = z
  .object({
    resourceId: z.string().min(1).nullable(),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    reason: z.string().trim().min(2).max(120),
    kind: z.enum(["TIME_OFF", "PERSONAL"]),
  })
  .refine((b) => new Date(b.endsAt) > new Date(b.startsAt), "The block must end after it starts");

export async function updateBusiness(db: Db, raw: unknown) {
  return db.businessSettings.update({ where: { id: "default" }, data: businessSchema.parse(raw) });
}

export async function updateBookingRules(db: Db, raw: unknown) {
  return db.businessSettings.update({ where: { id: "default" }, data: bookingRulesSchema.parse(raw) });
}

export async function updatePolicies(db: Db, raw: unknown) {
  return db.businessSettings.update({ where: { id: "default" }, data: policySchema.parse(raw) });
}

export async function updateService(db: Db, raw: unknown) {
  const { id, ...data } = serviceSchema.parse(raw);
  if (!data.allowsStudio && !data.allowsMobile) {
    throw new DomainError("VALIDATION", "A service must be offered in the studio, on location, or both.");
  }
  return db.service.update({ where: { id }, data });
}

export async function updateZone(db: Db, raw: unknown) {
  const { id, ...data } = zoneSchema.parse(raw);
  return db.travelZone.update({ where: { id }, data });
}

export async function updateHours(db: Db, raw: unknown) {
  const rows = hoursSchema.parse(raw);
  await db.$transaction(rows.map((r) => db.workingHours.update({ where: { weekday: r.weekday }, data: r })));
}

export async function updateResource(db: Db, raw: unknown) {
  const { id, ...data } = resourceSchema.parse(raw);
  const resource = await db.resource.findUnique({ where: { id } });
  if (!resource) throw new DomainError("NOT_FOUND", "Resource not found.");
  if (resource.isLead && !data.isActive) throw new DomainError("VALIDATION", "The lead artist cannot be deactivated.");
  return db.resource.update({ where: { id }, data });
}

export async function addBlock(db: Db, raw: unknown) {
  const input = blockSchema.parse(raw);
  return db.availabilityBlock.create({
    data: {
      resourceId: input.resourceId,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      reason: input.reason,
      kind: input.kind,
    },
  });
}

export async function removeBlock(db: Db, id: string) {
  await db.availabilityBlock.delete({ where: { id } });
}
