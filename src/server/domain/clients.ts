import { z } from "zod";
import type { Db } from "@/server/db";
import { normalizePhone } from "@/lib/phone";
import { DomainError } from "./errors";

export const LOOK_AREAS = ["BASE", "CONCEALER", "POWDER", "CHEEKS", "EYES", "LASHES", "BROWS", "LIPS", "SETTING", "OTHER"] as const;

export const clientProfileSchema = z.object({
  clientId: z.string().min(1),
  fullName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .refine((v) => normalizePhone(v) !== null, "Enter a valid phone number"),
  email: z.union([z.literal(""), z.email()]).optional().nullable(),
  preferredLanguage: z.enum(["en", "ar"]),
  skinType: z.string().trim().max(80).optional().nullable(),
  skinNotes: z.string().trim().max(500).optional().nullable(),
  preferences: z.string().trim().max(1000).optional().nullable(),
  privateNotes: z.string().trim().max(2000).optional().nullable(),
});

const productSchema = z.object({
  area: z.enum(LOOK_AREAS),
  product: z.string().trim().min(1).max(120),
  shade: z.string().trim().max(80).optional().nullable(),
  note: z.string().trim().max(200).optional().nullable(),
});

export const lookSchema = z.object({
  lookId: z.string().min(1).optional().nullable(),
  clientId: z.string().min(1),
  bookingId: z.string().min(1).optional().nullable(),
  title: z.string().trim().min(2).max(120),
  occasion: z.string().trim().max(80).optional().nullable(),
  lookDate: z.iso.datetime({ offset: true }),
  isTrial: z.boolean(),
  approved: z.boolean(),
  finish: z.string().trim().max(80).optional().nullable(),
  coverage: z.string().trim().max(80).optional().nullable(),
  skinPrep: z.string().trim().max(300).optional().nullable(),
  lipShade: z.string().trim().max(120).optional().nullable(),
  trialFeedback: z.string().trim().max(1000).optional().nullable(),
  adjustments: z.string().trim().max(1000).optional().nullable(),
  privateNotes: z.string().trim().max(1000).optional().nullable(),
  products: z.array(productSchema).max(30),
});

export type LookInput = z.input<typeof lookSchema>;

export async function updateClientProfile(db: Db, raw: unknown) {
  const input = clientProfileSchema.parse(raw);
  const existing = await db.client.findUnique({ where: { id: input.clientId } });
  if (!existing) throw new DomainError("NOT_FOUND", "Client not found.");
  return db.client.update({
    where: { id: input.clientId },
    data: {
      fullName: input.fullName,
      phone: normalizePhone(input.phone)!,
      email: input.email || null,
      preferredLanguage: input.preferredLanguage,
      skinType: input.skinType || null,
      skinNotes: input.skinNotes || null,
      preferences: input.preferences || null,
      privateNotes: input.privateNotes || null,
    },
  });
}

/** Saves a look. Editing keeps the record; "save as new version" creates a new record with version + 1. */
export async function saveLook(db: Db, raw: unknown, mode: "update" | "new-version" | "create") {
  const input = lookSchema.parse(raw);
  const client = await db.client.findUnique({ where: { id: input.clientId } });
  if (!client) throw new DomainError("NOT_FOUND", "Client not found.");

  const data = {
    title: input.title,
    occasion: input.occasion || null,
    lookDate: new Date(input.lookDate),
    isTrial: input.isTrial,
    approved: input.approved,
    finish: input.finish || null,
    coverage: input.coverage || null,
    skinPrep: input.skinPrep || null,
    lipShade: input.lipShade || null,
    trialFeedback: input.trialFeedback || null,
    adjustments: input.adjustments || null,
    privateNotes: input.privateNotes || null,
    bookingId: input.bookingId || null,
  };
  const products = input.products.map((p, i) => ({
    area: p.area,
    product: p.product,
    shade: p.shade || null,
    note: p.note || null,
    sortOrder: i,
  }));

  if (mode === "update") {
    if (!input.lookId) throw new DomainError("VALIDATION", "Missing look id.");
    const look = await db.look.findUnique({ where: { id: input.lookId } });
    if (!look || look.clientId !== input.clientId) throw new DomainError("NOT_FOUND", "Look not found.");
    return db.$transaction(async (tx) => {
      await tx.lookProduct.deleteMany({ where: { lookId: look.id } });
      return tx.look.update({ where: { id: look.id }, data: { ...data, products: { create: products } } });
    });
  }

  let version = 1;
  if (mode === "new-version" && input.lookId) {
    const base = await db.look.findUnique({ where: { id: input.lookId } });
    if (!base || base.clientId !== input.clientId) throw new DomainError("NOT_FOUND", "Look not found.");
    version = base.version + 1;
  }
  return db.look.create({
    data: { ...data, clientId: input.clientId, version, products: { create: products } },
  });
}

export function searchClientsWhere(query: string) {
  const q = query.trim();
  if (!q) return {};
  const digits = q.replace(/\D/g, "");
  return {
    OR: [
      { fullName: { contains: q, mode: "insensitive" as const } },
      ...(digits.length >= 3 ? [{ phone: { contains: digits.replace(/^0/, "") } }] : []),
    ],
  };
}
