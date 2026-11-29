import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState, Ltr, buttonClass, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getI18n } from "@/lib/i18n/server";
import { formatPhone } from "@/lib/phone";
import { cairoDateKey, formatDateKey } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { listClients } from "@/server/queries";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.clients.title };
}

export default async function ClientsPage(props: PageProps<"/app/clients">) {
  await requireOwnerPage("/app/clients");
  const { lang, t } = await getI18n();
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const clients = await listClients(q);

  return (
    <>
      <PageHeader
        title={t.clients.title}
        actions={
          <form role="search" action="/app/clients" className="flex gap-2">
            <label htmlFor="cq" className="sr-only">{t.common.search}</label>
            <input id="cq" name="q" defaultValue={q} placeholder={t.clients.searchPlaceholder} className={cn(inputClass, "sm:w-72")} />
            <button type="submit" className={buttonClass("secondary")}>{t.common.search}</button>
          </form>
        }
      />
      <Card>
        {clients.length ? (
          <ul className="divide-y divide-line">
            {clients.map(({ client: c, visits, lastVisit, nextBooking, looks }) => (
              <li key={c.id}>
                <Link href={`/app/clients/${c.id}`} className="grid gap-1 px-4 py-3 hover:bg-paper-2 sm:grid-cols-[1.4fr_1fr_1fr_1fr] sm:items-center sm:px-5">
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="font-semibold text-ink">{c.fullName}</span>
                      {visits > 1 ? <span className="rounded-full bg-plum-soft px-2 py-0.5 text-[0.7rem] font-semibold text-plum">{t.clients.returning}</span> : null}
                    </span>
                    <Ltr className="text-sm text-ink-2">{formatPhone(c.phone)}</Ltr>
                  </span>
                  <span className="text-sm text-ink-2">{t.clients.visits(visits)}{looks ? ` · ${looks} ✎` : ""}</span>
                  <span className="text-sm text-ink-2">
                    <span className="text-xs text-muted sm:hidden">{t.clients.lastVisit}: </span>
                    {lastVisit ? formatDateKey(cairoDateKey(lastVisit), lang) : t.clients.none}
                  </span>
                  <span className="text-sm text-ink-2">
                    <span className="text-xs text-muted">{t.clients.nextBooking}: </span>
                    {nextBooking ? formatDateKey(cairoDateKey(nextBooking.startsAt), lang) : t.clients.none}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>{t.clients.empty}</EmptyState>
        )}
      </Card>
    </>
  );
}
