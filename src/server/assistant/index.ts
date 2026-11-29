import type { Db } from "@/server/db";
import { addDaysToKey, cairoDateKey, cairoToUtc } from "@/lib/time";
import { computeAvailability, getSettings, summarizeRange } from "@/server/domain/availability";
import { DomainError } from "@/server/domain/errors";
import { SimulatedReplyProvider } from "./simulated";
import type { GroundingContext, ReplyDraft, ReplyLanguage, ReplyProvider } from "./types";

export function getReplyProvider(): ReplyProvider {
  const configured = process.env.ASSISTANT_PROVIDER ?? "simulated";
  if (configured !== "simulated") {
    // Only the simulated provider is authorised for this demo. A hosted model
    // would implement ReplyProvider and receive the same GroundingContext.
    throw new DomainError("PROVIDER_UNAVAILABLE", `Assistant provider "${configured}" is not enabled in this build.`);
  }
  return new SimulatedReplyProvider();
}

export async function buildGroundingContext(db: Db, now: Date = new Date()): Promise<GroundingContext> {
  const [settings, services, zones, resources] = await Promise.all([
    getSettings(db),
    db.service.findMany({ where: { isActive: true, isPublic: true }, orderBy: { sortOrder: "asc" } }),
    db.travelZone.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
    db.resource.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const lead = resources.find((r) => r.isLead);
  const todayKey = cairoDateKey(now);

  return {
    now,
    todayKey,
    business: {
      nameEn: settings.displayName,
      nameAr: settings.displayNameAr,
      areaEn: settings.studioAreaEn,
      areaAr: settings.studioAreaAr,
      depositPercent: settings.depositPercent,
      depositPolicyEn: settings.depositPolicyEn,
      depositPolicyAr: settings.depositPolicyAr,
      cancellationPolicyEn: settings.cancellationPolicyEn,
      cancellationPolicyAr: settings.cancellationPolicyAr,
      balancePolicyEn: settings.balancePolicyEn,
      balancePolicyAr: settings.balancePolicyAr,
      maxPartySize: settings.maxPartySize,
      minNoticeHours: settings.minNoticeHours,
      isDemo: settings.isDemo,
    },
    services: services.map((s) => ({
      id: s.id,
      slug: s.slug,
      category: s.category,
      nameEn: s.nameEn,
      nameAr: s.nameAr,
      priceMinor: s.priceMinor,
      priceType: s.priceType,
      guestPriceMinor: s.guestPriceMinor,
      durationMin: s.durationMin,
      guestDurationMin: s.guestDurationMin,
      allowsStudio: s.allowsStudio,
      allowsMobile: s.allowsMobile,
      supportsParty: s.supportsParty,
    })),
    zones: zones.map((z) => ({
      id: z.id,
      slug: z.slug,
      nameEn: z.nameEn,
      nameAr: z.nameAr,
      travelMin: z.travelMin,
      feeMinor: z.feeMinor,
      requiresQuote: z.requiresQuote,
    })),
    team: {
      leadName: lead?.name ?? settings.displayName,
      leadNameAr: lead?.nameAr ?? settings.displayNameAr,
      assistantCount: resources.filter((r) => r.kind === "ASSISTANT").length,
    },
    availability: async (dateKey, serviceId, partySize, readyByMin) => {
      const service = services.find((s) => s.id === serviceId);
      const result = await computeAvailability(db, {
        serviceId,
        dateKey,
        locationType: service?.allowsStudio ? "STUDIO" : "MOBILE",
        zoneId: service?.allowsStudio ? null : zones[0]?.id,
        partySize,
        readyBy: readyByMin !== undefined ? cairoToUtc(dateKey, readyByMin) : null,
        audience: "public",
        now,
      });
      return { dateKey, status: result.dayStatus, starts: result.slots.filter((s) => s.available).map((s) => s.start) };
    },
    nextOpenDays: async (fromKey, serviceId, count) => {
      const service = services.find((s) => s.id === serviceId);
      const days = await summarizeRange(db, {
        serviceId,
        fromKey: addDaysToKey(fromKey, 1),
        days: 21,
        locationType: service?.allowsStudio ? "STUDIO" : "MOBILE",
        zoneId: service?.allowsStudio ? null : zones[0]?.id,
        partySize: 1,
        audience: "public",
        now,
      });
      return days.filter((d) => d.status === "OPEN").slice(0, count).map((d) => d.dateKey);
    },
  };
}

export async function draftReply(
  db: Db,
  input: { inquiry: string; language: "auto" | ReplyLanguage; noteLanguage?: ReplyLanguage },
  now: Date = new Date(),
): Promise<{ id: string; draft: ReplyDraft }> {
  const inquiry = input.inquiry.trim();
  if (inquiry.length < 3) throw new DomainError("VALIDATION", "Paste or type the customer's message first.");
  if (inquiry.length > 2000) throw new DomainError("VALIDATION", "The message is too long (2,000 characters max).");
  const provider = getReplyProvider();
  const context = await buildGroundingContext(db, now);
  const draft = await provider.generate(inquiry, input.language, context, { noteLanguage: input.noteLanguage });
  const saved = await db.communicationDraft.create({
    data: {
      inquiry,
      language: draft.language,
      provider: draft.provider,
      intentsJson: JSON.stringify({ intents: draft.intents, entities: draft.entities, clarifications: draft.clarifications, guardrails: draft.guardrails }),
      sourcesJson: JSON.stringify(draft.sources),
      generatedText: draft.text,
      finalText: draft.text,
    },
  });
  return { id: saved.id, draft };
}

export async function saveFinalText(db: Db, draftId: string, finalText: string, status: "EDITED" | "COPIED") {
  const existing = await db.communicationDraft.findUnique({ where: { id: draftId } });
  if (!existing) throw new DomainError("NOT_FOUND", "Draft not found.");
  const text = finalText.trim();
  if (!text) throw new DomainError("VALIDATION", "The reply is empty.");
  return db.communicationDraft.update({ where: { id: draftId }, data: { finalText: text, status } });
}
