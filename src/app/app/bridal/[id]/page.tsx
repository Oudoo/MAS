import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { DemoBadge, Money, Ref, StatusChip } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { cairoDateKey, formatDateKey, formatTime } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { loadBridalPlan } from "@/server/domain/bridal-service";
import { financeOf } from "@/server/queries";
import { BridalBookingLink, BridalPlanner } from "./bridal-planner";

export async function generateMetadata(props: PageProps<"/app/bridal/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const e = await db.bridalEvent.findUnique({ where: { id }, select: { title: true } });
  return { title: e?.title ?? "Bridal party" };
}

export default async function BridalEventPage(props: PageProps<"/app/bridal/[id]">) {
  const { id } = await props.params;
  await requireOwnerPage(`/app/bridal/${id}`);
  const { lang, t } = await getI18n();
  const plan = await loadBridalPlan(db, id);
  if (!plan) notFound();
  const { event, resources, earliest } = plan;
  const b = event.booking;
  const money = await db.booking.findUnique({ where: { id: b.id }, include: { payments: true, expenses: true } });
  const finance = money ? financeOf(money) : null;
  const locked = b.status === "CANCELLED" || b.status === "COMPLETED";

  return (
    <>
      <Link href="/app/bridal" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-plum">
        <Icon name="arrow" width={16} height={16} className="rotate-180 rtl:rotate-0" />
        {t.bridal.title}
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow flex flex-wrap items-center gap-2">
            {formatDateKey(cairoDateKey(event.readyBy), lang, "long")} · {t.common.people(event.participants.length)} · <Ref value={b.reference} />
          </p>
          <h1 className="font-display mt-1 text-[2.2rem] leading-tight text-ink sm:text-5xl">{event.title}</h1>
          <p className="mt-1 text-sm text-ink-2">{t.bridal.venue}: <bdi>{event.venue}</bdi></p>
          {event.notes ? <p className="mt-1 text-sm text-muted"><bdi>{event.notes}</bdi></p> : null}
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="rounded-xl border border-ink bg-ink px-4 py-2 text-paper">
            <p className="text-xs opacity-80">{t.bridal.readyBy}</p>
            <p className="font-display tabular text-3xl leading-none" data-testid="ready-by"><bdi>{formatTime(event.readyBy, lang)}</bdi></p>
          </div>
          <div className="flex items-center gap-2">
            <StatusChip status={b.status} t={t} />
            <DemoBadge label={t.common.demo} />
          </div>
          {finance ? (
            <p className="text-xs text-ink-2">
              {t.finance.outstanding}: <Money minor={finance.outstandingMinor} lang={lang} className="font-semibold text-ink" />
            </p>
          ) : null}
          <BridalBookingLink href={`/app/bookings/${b.id}`} label={t.bridal.openBooking} />
        </div>
      </div>

      <BridalPlanner
        eventId={event.id}
        readyBy={event.readyBy.toISOString()}
        changeoverMin={event.changeoverMin}
        finalBufferMin={event.finalBufferMin}
        earliest={earliest.toISOString()}
        locked={locked}
        resources={resources.map((r) => ({ id: r.id, name: r.name, nameAr: r.nameAr, colorToken: r.colorToken }))}
        participants={event.participants.map((p) => ({
          id: p.id,
          name: p.name,
          role: p.role,
          serviceName: lang === "ar" ? p.service.nameAr : p.service.nameEn,
          requiredMin: p.service.durationMin,
          durationMin: p.durationMin,
          resourceId: p.resourceId,
          startsAt: p.startsAt.toISOString(),
          prepStatus: p.prepStatus,
          notes: p.notes,
        }))}
      />
    </>
  );
}
