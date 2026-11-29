import Link from "next/link";
import { PublicShell } from "@/components/public-shell";
import { ButtonLink, DemoBadge, Money } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, formatDateKey, formatDuration, formatTime } from "@/lib/time";
import { db } from "@/server/db";
import { computeAvailability, getSettings, summarizeRange } from "@/server/domain/availability";

export const dynamic = "force-dynamic";

async function nextOpenings(serviceId: string) {
  const now = new Date();
  const days = await summarizeRange(db, {
    serviceId,
    fromKey: cairoDateKey(now),
    days: 14,
    locationType: "STUDIO",
    partySize: 1,
    audience: "public",
    now,
  });
  const open = days.filter((d) => d.status === "OPEN").slice(0, 3);
  return Promise.all(
    open.map(async (d) => {
      const day = await computeAvailability(db, {
        serviceId,
        dateKey: d.dateKey,
        locationType: "STUDIO",
        partySize: 1,
        audience: "public",
        now,
      });
      const starts = day.slots.filter((s) => s.available);
      const picks = [starts[0], starts[Math.floor(starts.length / 2)], starts[starts.length - 1]].filter(
        (s, i, arr): s is NonNullable<typeof s> => Boolean(s) && arr.findIndex((x) => x?.start.getTime() === s!.start.getTime()) === i,
      );
      return { dateKey: d.dateKey, count: d.openCount, picks };
    }),
  );
}

export default async function HomePage() {
  const { lang, t } = await getI18n();
  const [settings, services, zones] = await Promise.all([
    getSettings(db),
    db.service.findMany({ where: { isActive: true, isPublic: true }, orderBy: { sortOrder: "asc" } }),
    db.travelZone.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const showcase = services.find((s) => s.slug === "soiree") ?? services[0];
  const openings = showcase ? await nextOpenings(showcase.id) : [];
  const ar = lang === "ar";

  return (
    <PublicShell lang={lang} t={t}>
      {/* Hero: the appointment book is the booking control */}
      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-10 pb-14 sm:px-6 md:grid-cols-[1.1fr_0.9fr] md:items-end md:pt-16">
        <div className="rise-in">
          <p className="eyebrow">{t.public.heroEyebrow}</p>
          <h1 className="font-display mt-4 text-[2.6rem] leading-[1.02] text-ink sm:text-6xl lg:text-[4.4rem]">
            {t.public.heroTitle}
          </h1>
          <p className="mt-5 max-w-xl text-lg text-ink-2">{ar ? settings.taglineAr : settings.taglineEn}</p>
          <p className="mt-3 max-w-xl text-[0.95rem] text-muted">{t.public.heroBody}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <ButtonLink href="/book" size="lg">
              {t.public.heroCta}
            </ButtonLink>
            <ButtonLink href="#services" variant="secondary" size="lg">
              {t.public.heroSecondary}
            </ButtonLink>
          </div>
        </div>

        <aside aria-labelledby="openings-title" className="book-page relative overflow-hidden rounded-[18px] border border-line shadow-[var(--shadow-pop)]">
          <div className="flex items-baseline justify-between gap-3 border-b border-brass/40 bg-card/80 px-5 py-3 ps-14">
            <h2 id="openings-title" className="font-display text-2xl text-ink">
              {t.public.nextOpenings}
            </h2>
            <DemoBadge label={t.common.demo} />
          </div>
          <p className="px-5 pt-2 ps-14 text-xs text-muted">{t.public.nextOpeningsHint}</p>
          {openings.length === 0 ? (
            <p className="px-5 py-8 ps-14 text-sm text-muted">{t.public.noOpenings}</p>
          ) : (
            <ol className="pb-3">
              {openings.map((day) => (
                <li key={day.dateKey} className="px-5 pt-3 ps-14">
                  <p className="text-sm font-semibold text-ink">{formatDateKey(day.dateKey, lang, "long")}</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {day.picks.map((slot) => (
                      <Link
                        key={slot.start.toISOString()}
                        href={`/book?service=${showcase!.id}&date=${day.dateKey}&location=STUDIO&start=${encodeURIComponent(slot.start.toISOString())}`}
                        className="tabular rounded-full border border-plum/30 bg-field px-3 py-1.5 text-sm font-semibold text-plum transition-colors hover:bg-plum hover:text-paper"
                      >
                        {formatTime(slot.start, lang)}
                      </Link>
                    ))}
                    <Link
                      href={`/book?service=${showcase!.id}&date=${day.dateKey}&location=STUDIO`}
                      className="px-2 py-1.5 text-sm font-medium text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-plum"
                    >
                      {t.public.seeAllTimes} · {t.book.daysOpen(day.count)}
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </section>

      {/* Services */}
      <section id="services" aria-labelledby="services-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink/80 pb-3">
          <h2 id="services-title" className="font-display text-4xl text-ink sm:text-5xl">
            {t.public.servicesTitle}
          </h2>
          <p className="flex items-center gap-2 text-sm text-muted">
            <DemoBadge label={t.common.examplePrice} />
            {t.public.servicesIntro}
          </p>
        </div>
        <ul className="divide-y divide-line">
          {services.map((s) => (
            <li key={s.id} className="grid gap-3 py-5 sm:grid-cols-[1.2fr_1fr_auto] sm:items-center">
              <div>
                <h3 className="font-display text-2xl text-ink">{ar ? s.nameAr : s.nameEn}</h3>
                <p className="mt-1 max-w-md text-sm text-ink-2">{ar ? s.descriptionAr : s.descriptionEn}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
                <span>
                  {t.public.duration}: <bdi className="tabular">{formatDuration(s.durationMin, lang)}</bdi>
                </span>
                <span aria-hidden className="text-line-strong">·</span>
                {s.allowsStudio ? <span className="rounded-full bg-paper-2 px-2 py-0.5 text-xs font-semibold">{t.common.studio}</span> : null}
                {s.allowsMobile ? <span className="rounded-full bg-paper-2 px-2 py-0.5 text-xs font-semibold">{t.common.onLocation}</span> : null}
              </div>
              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <p className="text-end">
                  {s.priceType === "QUOTE" ? (
                    <span className="text-sm font-semibold text-ink-2">{t.common.priceOnRequest}</span>
                  ) : (
                    <>
                      {s.priceType === "FROM" ? <span className="text-xs text-muted">{t.common.from} </span> : null}
                      <Money minor={s.priceMinor} lang={lang} className="text-lg font-semibold text-ink" />
                    </>
                  )}
                  {s.guestPriceMinor ? (
                    <span className="block text-xs text-muted">
                      + <Money minor={s.guestPriceMinor} lang={lang} /> / {t.roles.OTHER}
                    </span>
                  ) : null}
                </p>
                <ButtonLink href={`/book?service=${s.id}`} variant="secondary" size="sm">
                  {t.public.bookThis}
                </ButtonLink>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* Where */}
      <section id="areas" aria-labelledby="areas-title" className="mx-auto grid max-w-6xl scroll-mt-24 gap-8 px-4 py-12 sm:px-6 md:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 id="areas-title" className="font-display text-4xl text-ink">
            {t.public.whereTitle}
          </h2>
          <p className="mt-3 text-ink-2">{t.public.whereBody}</p>
          <p className="mt-3 text-sm text-muted">{t.timing.estimate}</p>
        </div>
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">{t.public.whereTitle}</caption>
            <thead className="bg-paper-2 text-start text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-start font-semibold">{t.public.areaCol}</th>
                <th scope="col" className="px-4 py-2.5 text-start font-semibold">{t.public.travelCol}</th>
                <th scope="col" className="px-4 py-2.5 text-end font-semibold">{t.public.feeCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              <tr>
                <th scope="row" className="px-4 py-2.5 text-start font-semibold text-ink">{ar ? settings.studioAreaAr : settings.studioAreaEn} · {t.common.studio}</th>
                <td className="px-4 py-2.5 text-ink-2">—</td>
                <td className="px-4 py-2.5 text-end"><Money minor={0} lang={lang} /></td>
              </tr>
              {zones.map((z) => (
                <tr key={z.id}>
                  <th scope="row" className="px-4 py-2.5 text-start font-medium text-ink">{ar ? z.nameAr : z.nameEn}</th>
                  <td className="px-4 py-2.5 text-ink-2">{z.requiresQuote ? "—" : <bdi className="tabular">≈ {formatDuration(z.travelMin, lang)}</bdi>}</td>
                  <td className="px-4 py-2.5 text-end">{z.requiresQuote ? <span className="text-muted">{t.public.quoteRequired}</span> : <Money minor={z.feeMinor} lang={lang} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* How */}
      <section id="how" aria-labelledby="how-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-12 sm:px-6">
        <h2 id="how-title" className="font-display text-4xl text-ink">
          {t.public.howTitle}
        </h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {t.public.howSteps.map((step, i) => (
            <li key={step.title} className="rounded-[var(--radius-card)] border border-line bg-card p-5">
              <span className="font-display text-4xl text-brass" aria-hidden>
                {i + 1}
              </span>
              <h3 className="mt-2 font-semibold text-ink">{step.title}</h3>
              <p className="mt-1 text-sm text-ink-2">{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 rounded-[var(--radius-card)] border border-dashed border-brass/60 bg-brass-soft/60 p-5">
          <h3 className="flex items-center gap-2 font-semibold text-ink">
            {t.public.policiesTitle} <DemoBadge label={t.common.demo} />
          </h3>
          <dl className="mt-3 grid gap-4 text-sm md:grid-cols-3">
            {[
              [t.public.deposit, ar ? settings.depositPolicyAr : settings.depositPolicyEn],
              [t.public.cancellation, ar ? settings.cancellationPolicyAr : settings.cancellationPolicyEn],
              [t.public.balance, ar ? settings.balancePolicyAr : settings.balancePolicyEn],
            ].map(([term, desc]) => (
              <div key={term}>
                <dt className="font-semibold text-ink">{term}</dt>
                <dd className={cn("mt-1 text-ink-2")}>{desc}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="mt-10 flex justify-center">
          <ButtonLink href="/book" size="lg">
            {t.public.heroCta}
          </ButtonLink>
        </div>
      </section>
    </PublicShell>
  );
}
