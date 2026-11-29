import type { Metadata } from "next";
import { PublicShell } from "@/components/public-shell";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, isValidDateKey } from "@/lib/time";
import { db } from "@/server/db";
import { getSettings } from "@/server/domain/availability";
import { BookingWizard } from "./booking-wizard";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.book.title };
}

export default async function BookPage(props: PageProps<"/book">) {
  const { lang, t } = await getI18n();
  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const [settings, services, zones] = await Promise.all([
    getSettings(db),
    db.service.findMany({ where: { isActive: true, isPublic: true }, orderBy: { sortOrder: "asc" } }),
    db.travelZone.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const serviceId = one(sp.service);
  const date = one(sp.date);
  const location = one(sp.location);
  const start = one(sp.start);

  return (
    <PublicShell lang={lang} t={t} showCta={false}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <p className="eyebrow">{t.public.heroEyebrow}</p>
        <h1 className="font-display mt-2 text-4xl text-ink sm:text-5xl">{t.book.title}</h1>
        <p className="mt-2 max-w-2xl text-ink-2">{t.book.intro}</p>
        <div className="mt-8">
          <BookingWizard
            services={services.map((s) => ({
              id: s.id,
              nameEn: s.nameEn,
              nameAr: s.nameAr,
              durationMin: s.durationMin,
              priceMinor: s.priceMinor,
              priceType: s.priceType,
              guestPriceMinor: s.guestPriceMinor,
              allowsStudio: s.allowsStudio,
              allowsMobile: s.allowsMobile,
              supportsParty: s.supportsParty,
              requiresReadyBy: s.requiresReadyBy,
            }))}
            zones={zones.map((z) => ({ id: z.id, nameEn: z.nameEn, nameAr: z.nameAr, travelMin: z.travelMin, feeMinor: z.feeMinor, requiresQuote: z.requiresQuote }))}
            todayKey={cairoDateKey(new Date())}
            maxPartySize={settings.maxPartySize}
            initial={{
              serviceId: services.some((s) => s.id === serviceId) ? serviceId : undefined,
              dateKey: date && isValidDateKey(date) ? date : undefined,
              location: location === "MOBILE" ? "MOBILE" : location === "STUDIO" ? "STUDIO" : undefined,
              start: start && !Number.isNaN(Date.parse(start)) ? new Date(start).toISOString() : undefined,
            }}
          />
        </div>
      </div>
    </PublicShell>
  );
}
