import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card, EmptyState, Ref, StatusChip } from "@/components/ui";
import { cn } from "@/lib/cn";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, formatDateKey, formatTime } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { analyzePlan } from "@/server/domain/bridal";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.bridal.title };
}

export default async function BridalListPage() {
  await requireOwnerPage("/app/bridal");
  const { lang, t } = await getI18n();
  const events = await db.bridalEvent.findMany({
    include: { booking: { include: { client: true } }, participants: { include: { service: true } } },
    orderBy: { readyBy: "asc" },
  });

  return (
    <>
      <PageHeader title={t.bridal.title} description={t.bridal.intro} />
      {events.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {events.map((e) => {
            const a = analyzePlan(
              e.participants.map((p) => ({ id: p.id, name: p.name, resourceId: p.resourceId, start: p.startsAt, durationMin: p.durationMin, requiredMin: p.service.durationMin })),
              { readyBy: e.readyBy, changeoverMin: e.changeoverMin, finalBufferMin: e.finalBufferMin },
            );
            return (
              <Link key={e.id} href={`/app/bridal/${e.id}`} className="group">
                <Card className="h-full p-5 transition-shadow group-hover:shadow-[var(--shadow-pop)]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-muted">{formatDateKey(cairoDateKey(e.readyBy), lang, "long")} · <Ref value={e.booking.reference} /></p>
                      <h2 className="font-display mt-1 text-2xl text-ink group-hover:text-plum">{e.title}</h2>
                      <p className="mt-1 text-sm text-ink-2"><bdi>{e.venue}</bdi></p>
                    </div>
                    <StatusChip status={e.booking.status} t={t} />
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                    <span className="rounded-full bg-ink px-2.5 py-1 text-xs font-bold text-paper">{t.bridal.readyBy} <bdi className="tabular">{formatTime(e.readyBy, lang)}</bdi></span>
                    <span className="text-ink-2">{t.common.people(e.participants.length)}</span>
                    <span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", a.errorCount ? "bg-danger-soft text-danger" : "bg-ok-soft text-ok")}>
                      {a.errorCount ? t.bridal.conflicts(a.errorCount) : t.bridal.noConflicts}
                    </span>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <Card>
          <EmptyState>{t.bridal.empty}</EmptyState>
        </Card>
      )}
    </>
  );
}
