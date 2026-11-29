import type { Metadata } from "next";
import { PublicShell } from "@/components/public-shell";
import { TimingStrip } from "@/components/timing-strip";
import { ButtonLink, Card, Money, Notice, Ref } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { formatDateTime } from "@/lib/time";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.confirmation.title };
}

/** Shows a request only to the holder of its unguessable token. */
export default async function ConfirmationPage(props: PageProps<"/booking/confirmation">) {
  const { lang, t } = await getI18n();
  const sp = await props.searchParams;
  const ref = typeof sp.ref === "string" ? sp.ref : "";
  const token = typeof sp.t === "string" ? sp.t : "";
  const booking =
    ref && token
      ? await db.booking.findFirst({
          where: { reference: ref, publicToken: token },
          include: { service: true, travelZone: true },
        })
      : null;
  const ar = lang === "ar";

  return (
    <PublicShell lang={lang} t={t}>
      <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        {!booking ? (
          <Notice tone="warn">{t.confirmation.invalid}</Notice>
        ) : (
          <div className="rise-in">
            <p className="eyebrow">{t.confirmation.reference} · <Ref value={booking.reference} /></p>
            <h1 className="font-display mt-2 text-5xl text-ink">{t.confirmation.title}</h1>
            <p className="mt-3 text-ink-2">{t.confirmation.body}</p>
            <Card className="mt-6 p-5">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted">{t.confirmation.reference}</dt>
                  <dd className="text-lg font-semibold text-ink" data-testid="booking-reference"><Ref value={booking.reference} /></dd>
                </div>
                <div>
                  <dt className="text-muted">{t.confirmation.status}</dt>
                  <dd className="font-semibold text-warn">{booking.status === "PENDING" ? t.confirmation.statusPending : t.status[booking.status]}</dd>
                </div>
                <div>
                  <dt className="text-muted">{t.confirmation.service}</dt>
                  <dd className="font-medium text-ink">{ar ? booking.service.nameAr : booking.service.nameEn}</dd>
                </div>
                <div>
                  <dt className="text-muted">{t.confirmation.when}</dt>
                  <dd className="font-medium text-ink"><bdi>{formatDateTime(booking.startsAt, lang)}</bdi></dd>
                </div>
                <div>
                  <dt className="text-muted">{t.confirmation.where}</dt>
                  <dd className="font-medium text-ink">
                    {booking.locationType === "STUDIO" ? t.book.studioOption : booking.travelZone ? (ar ? booking.travelZone.nameAr : booking.travelZone.nameEn) : t.common.onLocation}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">{t.book.estimate}</dt>
                  <dd className="font-medium text-ink">
                    {booking.priceNeedsQuote ? t.common.priceOnRequest : <Money minor={booking.quotedTotalMinor} lang={lang} />}
                  </dd>
                </div>
              </dl>
              <div className="mt-5 border-t border-line pt-4">
                <TimingStrip
                  timing={{ travelMin: booking.travelMin, prepMin: booking.prepMin, serviceMin: booking.serviceMin, cleanupMin: booking.cleanupMin }}
                  start={booking.startsAt}
                  readyBy={booking.readyBy}
                  lang={lang}
                  t={t}
                />
              </div>
            </Card>
            <h2 className="mt-8 font-semibold text-ink">{t.confirmation.next}</h2>
            <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm text-ink-2">
              {t.confirmation.nextSteps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/book" variant="secondary">{t.confirmation.bookAnother}</ButtonLink>
              <ButtonLink href="/" variant="ghost">{t.confirmation.home}</ButtonLink>
            </div>
          </div>
        )}
      </div>
    </PublicShell>
  );
}
