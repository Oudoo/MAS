import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { locationText } from "@/components/booking-bits";
import { Icon } from "@/components/icons";
import { TimingStrip } from "@/components/timing-strip";
import { Card, CardHeader, Notice, Phone, Ref, StatusChip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, formatDateKey, formatDateTime, formatTime } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { checkBookingSlot } from "@/server/domain/bookings";
import { getBookingDetail } from "@/server/queries";
import { BookingActions, FinancePanel, NotesForm } from "./booking-client";

export async function generateMetadata(props: PageProps<"/app/bookings/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const b = await db.booking.findUnique({ where: { id }, select: { reference: true } });
  return { title: b?.reference ?? "Booking" };
}

export default async function BookingPage(props: PageProps<"/app/bookings/[id]">) {
  const { id } = await props.params;
  await requireOwnerPage(`/app/bookings/${id}`);
  const { lang, t } = await getI18n();
  const sp = await props.searchParams;
  const detail = await getBookingDetail(id);
  if (!detail) notFound();
  const { booking: b, finance, look } = detail;
  const ar = lang === "ar";
  const from = typeof sp.from === "string" && sp.from.startsWith("/app") ? sp.from : "/app/bookings";
  const active = b.status === "PENDING" || b.status === "CONFIRMED";
  const slot = active ? await checkBookingSlot(db, b.id) : null;
  const blocking = slot?.blocking ? slot.conflicts.filter((c) => c.code !== "MISSES_READY_BY") : [];

  return (
    <>
      <Link href={from} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-plum">
        <Icon name="arrow" width={16} height={16} className="rotate-180 rtl:rotate-0" />
        {from.startsWith("/app/calendar") ? t.nav.calendar : t.booking.back}
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow flex items-center gap-2">
            {t.booking.reference} <Ref value={b.reference} />
          </p>
          <h1 className="font-display mt-1 text-[2.2rem] leading-tight text-ink sm:text-5xl">{b.client.fullName}</h1>
          <p className="mt-1 text-ink-2">
            {ar ? b.service.nameAr : b.service.nameEn} · {formatDateKey(cairoDateKey(b.startsAt), lang, "long")} · <bdi className="tabular">{formatTime(b.startsAt, lang)}</bdi>
          </p>
        </div>
        <StatusChip status={b.status} t={t} className="text-sm" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <div className="flex flex-col gap-5">
          <Card aria-labelledby="summary-title">
            <CardHeader id="summary-title" title={t.booking.timing} hint={t.timing.estimate} />
            <div className="p-4 sm:p-5">
              <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <Item term={t.booking.when} value={<bdi>{formatDateTime(b.startsAt, lang)}–{formatTime(b.endsAt, lang)}</bdi>} />
                <Item term={t.booking.location} value={<>{locationText(b, lang, t)}{b.address ? <> — <bdi>{b.address}</bdi></> : null}</>} />
                {b.partySize > 1 ? <Item term={t.booking.party} value={t.common.people(b.partySize)} /> : null}
                {b.readyBy ? <Item term={t.booking.readyBy} value={<bdi className="tabular">{formatTime(b.readyBy, lang)}</bdi>} /> : null}
                <Item term={t.booking.source} value={t.sources[b.source]} />
                <Item term={t.booking.client} value={<Phone e164={b.client.phone} />} />
              </dl>
              <TimingStrip
                className="mt-5"
                timing={{ travelMin: b.travelMin, prepMin: b.prepMin, serviceMin: b.serviceMin, cleanupMin: b.cleanupMin }}
                start={b.startsAt}
                readyBy={b.readyBy}
                lang={lang}
                t={t}
              />
              {b.notes ? (
                <div className="mt-4 rounded-lg bg-paper-2 p-3 text-sm">
                  <p className="text-xs font-semibold text-muted">{t.booking.customerNotes}</p>
                  <p className="mt-0.5 text-ink"><bdi>{b.notes}</bdi></p>
                </div>
              ) : null}
            </div>
          </Card>

          <Card aria-labelledby="actions-title">
            <CardHeader
              id="actions-title"
              title={t.booking.actions}
              action={
                slot ? (
                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", slot.blocking ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok")} data-testid="slot-check">
                    <Icon name={slot.blocking ? "alert" : "check"} width={14} height={14} />
                    {t.booking.slotCheck}: {slot.blocking ? t.conflicts[blocking[0]!.code] : t.booking.slotFree}
                  </span>
                ) : undefined
              }
            />
            <div className="p-4 sm:p-5">
              {active ? (
                <BookingActions
                  booking={{
                    id: b.id,
                    status: b.status,
                    startsAt: b.startsAt.toISOString(),
                    quotedTotalMinor: b.quotedTotalMinor,
                    agreedPriceMinor: b.agreedPriceMinor,
                    depositRequiredMinor: b.depositRequiredMinor,
                    depositPaidMinor: finance.depositPaidMinor,
                    supportsParty: b.service.supportsParty,
                    partySize: b.partySize,
                    bridalEventId: b.bridalEvent?.id ?? null,
                  }}
                  conflicts={blocking}
                  alternatives={slot?.alternatives ?? []}
                />
              ) : b.status === "IN_PROGRESS" ? (
                <BookingActions
                  booking={{
                    id: b.id,
                    status: b.status,
                    startsAt: b.startsAt.toISOString(),
                    quotedTotalMinor: b.quotedTotalMinor,
                    agreedPriceMinor: b.agreedPriceMinor,
                    depositRequiredMinor: b.depositRequiredMinor,
                    depositPaidMinor: finance.depositPaidMinor,
                    supportsParty: b.service.supportsParty,
                    partySize: b.partySize,
                    bridalEventId: b.bridalEvent?.id ?? null,
                  }}
                  conflicts={[]}
                  alternatives={[]}
                />
              ) : (
                <Notice tone="info">
                  {t.booking.terminal}
                  {b.cancelReason ? <span className="mt-1 block font-semibold">{b.cancelReason}</span> : null}
                </Notice>
              )}
              {b.bridalEvent && !active ? (
                <Link href={`/app/bridal/${b.bridalEvent.id}`} className="mt-3 inline-block text-sm font-semibold text-plum hover:underline">
                  {t.booking.openParty} →
                </Link>
              ) : null}
            </div>
          </Card>

          <Card aria-labelledby="history-title">
            <CardHeader id="history-title" title={t.booking.history} />
            <ol className="relative space-y-0 p-4 sm:p-5">
              {b.events.map((e) => (
                <li key={e.id} className="relative border-s border-line-strong ps-5 pb-4 last:pb-0">
                  <span className="absolute -start-[5px] top-1.5 size-2.5 rounded-full bg-brass" aria-hidden />
                  <p className="text-sm font-semibold text-ink">{t.booking.events[e.type] ?? e.type}</p>
                  <p className="text-xs text-muted">
                    <bdi>{formatDateTime(e.createdAt, lang)}</bdi> · {e.actor === "public" ? t.booking.byPublic : t.booking.byOwner}
                  </p>
                  {e.type === "RESCHEDULED" && e.dataJson ? (
                    <p className="text-xs text-ink-2">
                      {(() => {
                        const d = JSON.parse(e.dataJson) as { from: string; to: string };
                        return (
                          <bdi>
                            {formatDateTime(new Date(d.from), lang)} → {formatDateTime(new Date(d.to), lang)}
                          </bdi>
                        );
                      })()}
                    </p>
                  ) : e.type === "CANCELLED" || e.type === "EXPENSE" || e.type === "REFUND" ? (
                    <p className="text-xs text-ink-2"><bdi>{e.message}</bdi></p>
                  ) : null}
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card aria-labelledby="money-title" id="money" className="scroll-mt-6">
            <CardHeader id="money-title" title={t.finance.bookingTitle} />
            <div className="p-4 sm:p-5">
              <FinancePanel
                bookingId={b.id}
                status={b.status}
                finance={finance}
                quote={{
                  servicePriceMinor: b.servicePriceMinor,
                  guestsPriceMinor: b.guestsPriceMinor,
                  travelFeeMinor: b.travelFeeMinor,
                  quotedTotalMinor: b.quotedTotalMinor,
                  partySize: b.partySize,
                  needsQuote: b.priceNeedsQuote,
                }}
                payments={b.payments.map((p) => ({ id: p.id, kind: p.kind, amountMinor: p.amountMinor, method: p.method, reference: p.reference, note: p.note, receivedAt: p.receivedAt.toISOString(), refundOfId: p.refundOfId }))}
                expenses={b.expenses.map((x) => ({ id: x.id, category: x.category, amountMinor: x.amountMinor, description: x.description, incurredAt: x.incurredAt.toISOString() }))}
              />
            </div>
          </Card>

          <Card aria-labelledby="look-title">
            <CardHeader id="look-title" title={t.booking.lastLook} action={<Link href={`/app/clients/${b.clientId}`} className="text-sm font-semibold text-plum hover:underline">{t.booking.openClient}</Link>} />
            <div className="p-4 text-sm sm:p-5">
              {look ? (
                <>
                  <p className="font-semibold text-ink"><bdi>{look.title}</bdi></p>
                  <p className="text-xs text-muted">{formatDateKey(cairoDateKey(look.lookDate), lang)} · {t.looks.version(look.version)}</p>
                  {look.lipShade ? (
                    <p className="mt-2"><span className="text-xs font-semibold text-muted">{t.looks.lipShade}: </span><bdi>{look.lipShade}</bdi></p>
                  ) : null}
                  <ul className="mt-2 space-y-0.5 text-ink-2">
                    {look.products.slice(0, 5).map((p) => (
                      <li key={p.id}>
                        <span className="text-xs font-semibold text-muted">{t.lookAreas[p.area as keyof typeof t.lookAreas] ?? p.area}</span> · <bdi>{p.product}</bdi>
                        {p.shade ? <> — <span className="font-medium text-ink"><bdi>{p.shade}</bdi></span></> : null}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-muted">{t.booking.noLook}</p>
              )}
            </div>
          </Card>

          <Card aria-labelledby="notes-title">
            <CardHeader id="notes-title" title={t.booking.internalNotes} hint={t.booking.internalNotesHint} />
            <div className="p-4 sm:p-5">
              <NotesForm bookingId={b.id} initial={b.internalNotes ?? ""} />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

function Item({ term, value }: { term: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold text-muted">{term}</dt>
      <dd className="mt-0.5 text-ink">{value}</dd>
    </div>
  );
}
