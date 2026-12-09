import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, CardHeader, DemoBadge, EmptyState, Money, PaymentStateText, Ref } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, formatDateKey } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { type FinancePeriod, getFinanceOverview } from "@/server/queries";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.finance.title };
}

const PERIODS: FinancePeriod[] = ["month", "next30", "last30", "all"];

export default async function FinancesPage(props: PageProps<"/app/finances">) {
  await requireOwnerPage("/app/finances");
  const { lang, t } = await getI18n();
  const sp = await props.searchParams;
  const period: FinancePeriod = PERIODS.includes(sp.period as FinancePeriod) ? (sp.period as FinancePeriod) : "month";
  const data = await getFinanceOverview(period);
  const methodTotal = data.byMethod.reduce((a, [, v]) => a + Math.max(0, v), 0) || 1;

  const figures = [
    { key: "booked", label: t.finance.booked, hint: t.finance.bookedHint, value: data.bookedValue, tone: "text-ink" },
    { key: "cash", label: t.finance.cashIn, hint: t.finance.cashInHint, value: data.cashIn, tone: "text-ok" },
    { key: "outstanding", label: t.finance.outstandingAll, hint: t.finance.outstandingAllHint, value: data.outstanding, tone: "text-danger", href: "#balances" },
    { key: "contribution", label: t.finance.contributionAll, hint: t.finance.contributionAllHint, value: data.contribution, tone: "text-plum" },
  ];

  return (
    <>
      <PageHeader
        title={t.finance.title}
        description={t.finance.overviewIntro}
        actions={
          <nav aria-label={t.finance.period} className="no-scrollbar flex gap-1 overflow-x-auto rounded-full border border-line-strong bg-card p-0.5">
            {PERIODS.map((p) => (
              <Link
                key={p}
                href={`/app/finances?period=${p}`}
                aria-current={period === p ? "page" : undefined}
                className={cn("min-h-9 shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold", period === p ? "bg-plum text-paper" : "text-ink-2 hover:text-plum")}
              >
                {t.finance.periods[p]}
              </Link>
            ))}
          </nav>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {figures.map((f) => {
          const body = (
            <Card className="h-full p-4" data-testid={`overview-${f.key}`}>
              <p className="text-sm font-semibold text-ink-2">{f.label}</p>
              <p className={cn("font-display mt-1 text-[2rem] leading-none", f.tone)}>
                <Money minor={f.value} lang={lang} />
              </p>
              <p className="mt-2 text-xs text-muted">{f.hint}</p>
            </Card>
          );
          return f.href ? (
            <a key={f.key} href={f.href} className="rounded-[var(--radius-card)] hover:shadow-[var(--shadow-pop)]">{body}</a>
          ) : (
            <div key={f.key}>{body}</div>
          );
        })}
      </div>
      <p className="mt-2 flex items-center gap-2 text-xs text-muted">
        <DemoBadge label={t.common.demoData} /> {t.finance.expenses}: <Money minor={data.expenses} lang={lang} />
      </p>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card id="balances" aria-labelledby="balances-title" className="scroll-mt-6">
          <CardHeader id="balances-title" title={t.finance.balances} />
          {data.balances.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <caption className="sr-only">{t.finance.balances}</caption>
                <thead className="bg-paper-2 text-xs text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 text-start font-semibold">{t.finance.colBooking}</th>
                    <th scope="col" className="px-4 py-2 text-start font-semibold">{t.finance.colEvent}</th>
                    <th scope="col" className="px-4 py-2 text-end font-semibold">{t.finance.agreed}</th>
                    <th scope="col" className="px-4 py-2 text-end font-semibold">{t.finance.collected}</th>
                    <th scope="col" className="px-4 py-2 text-end font-semibold">{t.finance.outstanding}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.balances.map(({ booking: b, finance: f }) => (
                    <tr key={b.id} className="hover:bg-paper-2">
                      <td className="px-4 py-2.5">
                        <Link href={`/app/bookings/${b.id}#money`} className="font-semibold text-ink hover:text-plum">{b.client.fullName}</Link>
                        <span className="block text-xs text-muted"><Ref value={b.reference} /> · <PaymentStateText state={f.state} t={t} /></span>
                      </td>
                      <td className="px-4 py-2.5 text-ink-2">{formatDateKey(cairoDateKey(b.startsAt), lang)}</td>
                      <td className="px-4 py-2.5 text-end"><Money minor={f.agreedMinor} lang={lang} /></td>
                      <td className="px-4 py-2.5 text-end text-ok"><Money minor={f.collectedMinor} lang={lang} /></td>
                      <td className="px-4 py-2.5 text-end font-semibold text-danger"><Money minor={f.outstandingMinor} lang={lang} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState>{t.finance.noBalances}</EmptyState>
          )}
        </Card>

        <div className="flex flex-col gap-5">
          <Card aria-labelledby="methods-title">
            <CardHeader id="methods-title" title={t.finance.byMethod} />
            {data.byMethod.length ? (
              <ul className="space-y-3 p-4 sm:p-5">
                {data.byMethod.map(([method, value]) => (
                  <li key={method}>
                    <div className="flex justify-between text-sm">
                      <span className="font-medium text-ink">{t.methods[method as keyof typeof t.methods]}</span>
                      <Money minor={value} lang={lang} className="font-semibold" />
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-paper-2" aria-hidden>
                      <div className="h-full rounded-full bg-plum" style={{ width: `${(Math.max(0, value) / methodTotal) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{t.finance.noPayments}</EmptyState>
            )}
          </Card>

          <Card aria-labelledby="recent-title">
            <CardHeader id="recent-title" title={t.finance.recent} />
            {data.recent.length ? (
              <ul className="divide-y divide-line text-sm">
                {data.recent.map((p) => (
                  <li key={p.id}>
                    <Link href={`/app/bookings/${p.bookingId}#money`} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-paper-2 sm:px-5">
                      <span className="min-w-0">
                        <span className="block font-medium text-ink">{p.booking.client.fullName}</span>
                        <span className="block text-xs text-muted">
                          {t.paymentKinds[p.kind]} · {t.methods[p.method]} · {formatDateKey(cairoDateKey(p.receivedAt), lang)}
                        </span>
                      </span>
                      <span className={cn("tabular font-semibold", p.kind === "REFUND" ? "text-danger" : "text-ok")}>
                        {p.kind === "REFUND" ? "− " : "+ "}
                        <Money minor={p.amountMinor} lang={lang} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>{t.finance.noPayments}</EmptyState>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
