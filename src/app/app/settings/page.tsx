import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardHeader, DemoBadge, EmptyState } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, formatDateKey, formatTime } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { getSettings } from "@/server/domain/availability";
import { BlockForm, BusinessForm, HoursForm, PoliciesForm, RemoveBlockButton, ResourceEditor, RulesForm, ServiceEditor, ZoneEditor } from "./settings-forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.settings.title };
}

export default async function SettingsPage() {
  await requireOwnerPage("/app/settings");
  const { lang, t } = await getI18n();
  const now = new Date();
  const [s, services, zones, resources, hours, blocks] = await Promise.all([
    getSettings(db),
    db.service.findMany({ orderBy: { sortOrder: "asc" } }),
    db.travelZone.findMany({ orderBy: { sortOrder: "asc" } }),
    db.resource.findMany({ orderBy: { sortOrder: "asc" } }),
    db.workingHours.findMany({ orderBy: { weekday: "asc" } }),
    db.availabilityBlock.findMany({ where: { endsAt: { gt: now } }, include: { resource: true }, orderBy: { startsAt: "asc" } }),
  ]);
  const ar = lang === "ar";
  const sections = [
    ["business", t.settings.business],
    ["services", t.settings.services],
    ["hours", t.settings.hours],
    ["rules", t.settings.rules],
    ["zones", t.settings.zones],
    ["team", t.settings.resources],
    ["policies", t.settings.policies],
    ["blocks", t.settings.blocks],
  ] as const;

  return (
    <>
      <PageHeader title={t.settings.title} description={<span className="flex flex-wrap items-center gap-2"><DemoBadge label={t.common.demo} />{t.settings.intro}</span>} />
      <nav aria-label={t.settings.title} className="no-scrollbar -mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1">
        {sections.map(([id, label]) => (
          <a key={id} href={`#${id}`} className="inline-flex min-h-9 shrink-0 items-center rounded-full border border-line-strong bg-card px-3 text-sm font-semibold text-ink-2 hover:border-plum hover:text-plum">
            {label}
          </a>
        ))}
      </nav>

      <div className="flex flex-col gap-5">
        <Card id="business" aria-labelledby="business-title" className="scroll-mt-6">
          <CardHeader id="business-title" title={t.settings.business} hint={`${t.settings.timezone}: Africa/Cairo · ${t.settings.currency}: EGP`} />
          <div className="p-4 sm:p-5">
            <BusinessForm initial={{ displayName: s.displayName, displayNameAr: s.displayNameAr, taglineEn: s.taglineEn, taglineAr: s.taglineAr, defaultLanguage: s.defaultLanguage === "ar" ? "ar" : "en" }} />
          </div>
        </Card>

        <Card id="services" aria-labelledby="services-title" className="scroll-mt-6">
          <CardHeader id="services-title" title={t.settings.services} />
          {services.map((svc) => (
            <ServiceEditor
              key={svc.id}
              row={{
                id: svc.id,
                nameEn: svc.nameEn,
                nameAr: svc.nameAr,
                priceMinor: svc.priceMinor,
                priceType: svc.priceType,
                guestPriceMinor: svc.guestPriceMinor,
                durationMin: svc.durationMin,
                prepMin: svc.prepMin,
                cleanupMin: svc.cleanupMin,
                allowsStudio: svc.allowsStudio,
                allowsMobile: svc.allowsMobile,
                isPublic: svc.isPublic,
                isActive: svc.isActive,
                supportsParty: svc.supportsParty,
              }}
            />
          ))}
        </Card>

        <div className="grid gap-5 xl:grid-cols-2">
          <Card id="hours" aria-labelledby="hours-title" className="scroll-mt-6">
            <CardHeader id="hours-title" title={t.settings.hours} />
            <HoursForm initial={hours.map((h) => ({ weekday: h.weekday, isOpen: h.isOpen, openMin: h.openMin, closeMin: h.closeMin }))} />
          </Card>
          <Card id="rules" aria-labelledby="rules-title" className="scroll-mt-6">
            <CardHeader id="rules-title" title={t.settings.rules} />
            <div className="p-4 sm:p-5">
              <RulesForm initial={{ slotIntervalMin: s.slotIntervalMin, minNoticeHours: s.minNoticeHours, bookingHorizonDays: s.bookingHorizonDays, partyChangeoverMin: s.partyChangeoverMin, partyFinalBufferMin: s.partyFinalBufferMin, maxPartySize: s.maxPartySize }} />
            </div>
          </Card>
        </div>

        <Card id="zones" aria-labelledby="zones-title" className="scroll-mt-6">
          <CardHeader id="zones-title" title={t.settings.zones} hint={t.settings.zonesIntro} />
          <div className="divide-y divide-line">
            {zones.map((z) => (
              <ZoneEditor key={z.id} label={ar ? z.nameAr : z.nameEn} row={{ id: z.id, travelMin: z.travelMin, feeMinor: z.feeMinor, requiresQuote: z.requiresQuote, isActive: z.isActive }} />
            ))}
          </div>
        </Card>

        <Card id="team" aria-labelledby="team-title" className="scroll-mt-6">
          <CardHeader id="team-title" title={t.settings.resources} />
          <div className="divide-y divide-line">
            {resources.map((r) => (
              <ResourceEditor key={r.id} row={{ id: r.id, name: r.name, nameAr: r.nameAr, kind: r.kind, isActive: r.isActive, isLead: r.isLead }} />
            ))}
          </div>
        </Card>

        <Card id="policies" aria-labelledby="policies-title" className="scroll-mt-6">
          <CardHeader id="policies-title" title={t.settings.policies} />
          <div className="p-4 sm:p-5">
            <PoliciesForm initial={{ depositPercent: s.depositPercent, depositPolicyEn: s.depositPolicyEn, depositPolicyAr: s.depositPolicyAr, cancellationPolicyEn: s.cancellationPolicyEn, cancellationPolicyAr: s.cancellationPolicyAr, balancePolicyEn: s.balancePolicyEn, balancePolicyAr: s.balancePolicyAr }} />
          </div>
        </Card>

        <Card id="blocks" aria-labelledby="blocks-title" className="scroll-mt-6">
          <CardHeader id="blocks-title" title={t.settings.blocks} hint={t.settings.blocksIntro} />
          {blocks.length ? (
            <ul className="divide-y divide-line">
              {blocks.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm sm:px-5">
                  <span>
                    <span className="font-semibold text-ink"><bdi>{b.reason}</bdi></span>
                    <span className="block text-xs text-muted">
                      {formatDateKey(cairoDateKey(b.startsAt), lang)} · <bdi className="tabular">{formatTime(b.startsAt, lang)}–{formatTime(b.endsAt, lang)}</bdi> · {b.resource ? (ar ? b.resource.nameAr : b.resource.name) : t.settings.everyone} · {t.settings.blockKinds[b.kind]}
                    </span>
                  </span>
                  <RemoveBlockButton id={b.id} label={b.reason} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>{t.settings.noBlocks}</EmptyState>
          )}
          <BlockForm resources={resources.map((r) => ({ id: r.id, label: ar ? r.nameAr : r.name }))} todayKey={cairoDateKey(now)} />
        </Card>
      </div>
    </>
  );
}
