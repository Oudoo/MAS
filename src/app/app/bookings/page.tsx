import type { Metadata } from "next";
import Link from "next/link";
import { BookingLine } from "@/components/booking-bits";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState, Money, PaymentStateText, buttonClass, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getI18n } from "@/lib/i18n/server";
import { formatDate } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { listBookings } from "@/server/queries";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.bookings.title };
}

const FILTERS = ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "ALL"] as const;

export default async function BookingsPage(props: PageProps<"/app/bookings">) {
  await requireOwnerPage("/app/bookings");
  const { lang, t } = await getI18n();
  const sp = await props.searchParams;
  const status = typeof sp.status === "string" && FILTERS.includes(sp.status as (typeof FILTERS)[number]) ? sp.status : "ALL";
  const q = typeof sp.q === "string" ? sp.q : "";
  const { bookings, counts } = await listBookings({ status: status === "ALL" ? undefined : status, q });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const listHref = `/app/bookings?${new URLSearchParams({ ...(status !== "ALL" ? { status } : {}), ...(q ? { q } : {}) })}`;

  return (
    <>
      <PageHeader title={t.bookings.title} />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <nav aria-label={t.bookings.colStatus} className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
          {FILTERS.map((f) => {
            const n = f === "ALL" ? total : counts[f] ?? 0;
            const active = status === f;
            const href = `/app/bookings?${new URLSearchParams({ ...(f !== "ALL" ? { status: f } : {}), ...(q ? { q } : {}) })}`;
            return (
              <Link
                key={f}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold",
                  active ? "border-plum bg-plum text-paper" : "border-line-strong bg-card text-ink-2 hover:border-plum",
                )}
              >
                {f === "ALL" ? t.bookings.filterAll : t.status[f]}
                <span className={cn("tabular text-xs", active ? "text-paper/80" : "text-muted")}>{n}</span>
              </Link>
            );
          })}
        </nav>
        <form role="search" className="flex gap-2" action="/app/bookings">
          {status !== "ALL" ? <input type="hidden" name="status" value={status} /> : null}
          <label htmlFor="q" className="sr-only">{t.common.search}</label>
          <input id="q" name="q" defaultValue={q} placeholder={t.bookings.searchPlaceholder} className={cn(inputClass, "md:w-72")} />
          <button type="submit" className={buttonClass("secondary")}>{t.common.search}</button>
        </form>
      </div>

      <Card>
        {bookings.length ? (
          <ul className="divide-y divide-line">
            {bookings.map(({ booking: b, finance }) => (
              <li key={b.id}>
                <BookingLine
                  b={b}
                  lang={lang}
                  t={t}
                  showDate
                  href={`/app/bookings/${b.id}?from=${encodeURIComponent(listHref)}`}
                  trailing={
                    <span className="flex flex-col items-end gap-0.5">
                      {b.status === "PENDING" ? (
                        <span className="text-xs text-muted">{t.bookings.received(formatDate(b.createdAt, lang))}</span>
                      ) : (
                        <>
                          <Money minor={finance.outstandingMinor} lang={lang} className="text-sm font-semibold text-ink" />
                          <PaymentStateText state={b.status === "CANCELLED" && finance.collectedMinor === 0 && finance.refundedMinor === 0 ? "UNPAID" : finance.state} t={t} />
                        </>
                      )}
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>{t.bookings.empty}</EmptyState>
        )}
      </Card>
    </>
  );
}
