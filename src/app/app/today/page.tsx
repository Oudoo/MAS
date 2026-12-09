import type { Metadata } from "next";
import Link from "next/link";
import { BalanceTag, BookingLine, leaveBy, locationText } from "@/components/booking-bits";
import { Icon } from "@/components/icons";
import { TimingStrip } from "@/components/timing-strip";
import { ButtonLink, Card, CardHeader, EmptyState, Money, Phone, Ref, StatusChip } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, formatDateKey, formatTime } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { financeOf, getTodayData } from "@/server/queries";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.nav.today };
}

export default async function TodayPage() {
  await requireOwnerPage("/app/today");
  const { lang, t } = await getI18n();
  const data = await getTodayData();
  const ar = lang === "ar";
  const next = data.nextUp;
  const nextFinance = next ? financeOf(next) : null;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{formatDateKey(data.todayKey, lang, "long")}</p>
          <h1 className="font-display mt-1 text-[2.3rem] leading-tight text-ink sm:text-5xl">{t.today.greeting(data.period)}</h1>
        </div>
        <nav aria-label={t.nav.today} className="flex flex-wrap gap-2">
          {[
            { href: "/app/bookings?status=PENDING", label: t.today.counts.pending, n: data.pending.length, tone: "bg-warn text-paper" },
            { href: `/app/calendar?view=day&date=${data.todayKey}`, label: t.today.counts.today, n: data.today.length, tone: "bg-plum text-paper" },
            { href: "/app/finances#balances", label: t.today.counts.attention, n: data.attention.length, tone: "bg-danger text-paper" },
          ].map((c) => (
            <Link key={c.href} href={c.href} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-card px-3.5 text-sm font-semibold text-ink hover:border-plum">
              <span className={`tabular grid min-w-6 place-items-center rounded-full px-1.5 text-xs ${c.tone}`}>{c.n}</span>
              {c.label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <div className="flex flex-col gap-5">
          {/* Next up */}
          <Card aria-labelledby="next-up" className="overflow-hidden">
            <CardHeader id="next-up" title={t.today.nextUp} />
            {next && nextFinance ? (
              <div className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-display text-4xl leading-none text-ink tabular"><bdi>{formatTime(next.startsAt, lang)}</bdi></p>
                    <p className="mt-2 text-lg font-semibold text-ink">{next.client.fullName}</p>
                    <p className="text-sm text-ink-2">{ar ? next.service.nameAr : next.service.nameEn} · {locationText(next, lang, t)}</p>
                    <p className="mt-1 text-sm"><Phone e164={next.client.phone} /></p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 text-sm">
                    <StatusChip status={next.status} t={t} />
                    <Ref value={next.reference} className="text-muted" />
                    {next.locationType === "MOBILE" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brass-soft px-2.5 py-1 text-xs font-bold text-brass-ink">
                        <Icon name="travel" width={14} height={14} /> {t.today.leaveAt(formatTime(leaveBy(next), lang))}
                      </span>
                    ) : null}
                    <span className="text-xs text-ink-2">
                      {t.today.balance}: <Money minor={nextFinance.outstandingMinor} lang={lang} className="font-semibold text-ink" />
                    </span>
                  </div>
                </div>
                {next.address ? <p className="mt-3 rounded-lg bg-paper-2 px-3 py-2 text-sm text-ink-2"><bdi>{next.address}</bdi></p> : null}
                <TimingStrip
                  className="mt-4"
                  timing={{ travelMin: next.travelMin, prepMin: next.prepMin, serviceMin: next.serviceMin, cleanupMin: next.cleanupMin }}
                  start={next.startsAt}
                  readyBy={next.readyBy}
                  lang={lang}
                  t={t}
                />
                {data.nextLook ? (
                  <div className="mt-4 rounded-lg border border-plum/20 bg-plum-soft/50 p-3 text-sm">
                    <p className="text-xs font-semibold text-plum">{t.today.look} · <bdi>{data.nextLook.title}</bdi></p>
                    {data.nextLook.lipShade ? (
                      <p className="mt-1 font-medium text-ink">
                        <span className="text-xs font-semibold text-muted">{t.looks.lipShade}: </span>
                        <bdi>{data.nextLook.lipShade}</bdi>
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs text-ink-2">
                      <bdi>{data.nextLook.products.filter((p) => p.area === "BASE").map((p) => `${p.product} — ${p.shade ?? ""}`).join(" · ")}</bdi>
                    </p>
                  </div>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-2">
                  <ButtonLink href={`/app/bookings/${next.id}`} size="sm">{t.today.openBooking}</ButtonLink>
                  <ButtonLink href={`/app/clients/${next.clientId}`} variant="secondary" size="sm">{t.booking.openClient}</ButtonLink>
                </div>
              </div>
            ) : (
              <EmptyState>{data.today.length ? t.today.dayDone : t.today.noAppointments}</EmptyState>
            )}
          </Card>

          {/* Today's appointments */}
          <Card aria-labelledby="today-list">
            <CardHeader id="today-list" title={t.today.appointments} action={<Link href={`/app/calendar?view=day&date=${data.todayKey}`} className="text-sm font-semibold text-plum hover:underline">{t.nav.calendar}</Link>} />
            {data.today.length ? (
              <ul className="divide-y divide-line">
                {data.today.map((b) => (
                  <li key={b.id}>
                    <BookingLine b={b} lang={lang} t={t} href={`/app/bookings/${b.id}`} trailing={<BalanceTag minor={financeOf(b).outstandingMinor} lang={lang} t={t} />} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{t.today.noAppointments}</EmptyState>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          {/* Pending requests */}
          <Card aria-labelledby="pending-title" className="border-warn/30">
            <CardHeader
              id="pending-title"
              title={t.today.pending}
              hint={data.pending.length ? t.today.pendingCount(data.pending.length) : undefined}
              action={<Link href="/app/bookings?status=PENDING" className="text-sm font-semibold text-plum hover:underline">{t.common.viewAll}</Link>}
            />
            {data.pending.length ? (
              <ul className="divide-y divide-line">
                {data.pending.slice(0, 5).map((b) => (
                  <li key={b.id}>
                    <BookingLine b={b} lang={lang} t={t} href={`/app/bookings/${b.id}`} showDate trailing={<span className="text-xs font-bold text-plum">{t.today.review} →</span>} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{t.today.noPending}</EmptyState>
            )}
          </Card>

          {/* Travel */}
          <Card aria-labelledby="travel-title">
            <CardHeader id="travel-title" title={t.today.travel} hint={t.today.travelHint} />
            {data.upcomingMobile.length ? (
              <ul className="divide-y divide-line">
                {data.upcomingMobile.map((b) => (
                  <li key={b.id}>
                    <Link href={`/app/bookings/${b.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper-2 sm:px-5">
                      <span className="grid size-9 place-items-center rounded-full bg-brass-soft text-brass-ink"><Icon name="travel" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-ink">{t.today.leaveAt(formatTime(leaveBy(b), lang))}</span>
                        <span className="block truncate text-xs text-ink-2">
                          {formatDateKey(cairoDateKey(b.startsAt), lang)} · {b.client.fullName} · {locationText(b, lang, t)} · <bdi className="tabular">≈ {t.common.minutes(b.travelMin)}</bdi>
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{t.today.noTravel}</EmptyState>
            )}
          </Card>

          {/* Money needing attention */}
          <Card aria-labelledby="money-title" className="border-danger/25">
            <CardHeader id="money-title" title={t.today.money} hint={data.attention.length ? t.today.moneyCount(data.attention.length) : undefined} action={<Link href="/app/finances#balances" className="text-sm font-semibold text-plum hover:underline">{t.nav.finances}</Link>} />
            {data.attention.length ? (
              <ul className="divide-y divide-line">
                {data.attention.map(({ booking: b, finance, reason }) => (
                  <li key={b.id}>
                    <Link href={`/app/bookings/${b.id}#money`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-paper-2 sm:px-5">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">{b.client.fullName}</span>
                        <span className="block text-xs text-danger">{t.today.reasons[reason]}</span>
                        <span className="block text-xs text-muted">{formatDateKey(cairoDateKey(b.startsAt), lang)} · <Ref value={b.reference} /></span>
                      </span>
                      <Money minor={finance.outstandingMinor} lang={lang} className="text-sm font-semibold text-ink" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{t.today.noMoney}</EmptyState>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
