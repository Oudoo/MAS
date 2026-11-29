import type { Metadata } from "next";
import Link from "next/link";
import { locationText } from "@/components/booking-bits";
import { Icon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { TimingStrip } from "@/components/timing-strip";
import { ButtonLink, Card, EmptyState, Money, Phone, Ref, StatusChip } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n/server";
import {
  addDaysToKey,
  cairoDateKey,
  cairoParts,
  formatDateKey,
  formatDayNumber,
  formatMinuteOfDay,
  formatTime,
  isValidDateKey,
  startOfWeekKey,
  weekdayOfKey,
  type Lang,
} from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { financeOf, getCalendarData } from "@/server/queries";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.calendar.title };
}

type View = "day" | "week" | "agenda";
type CalData = Awaited<ReturnType<typeof getCalendarData>>;
type CalBooking = CalData["bookings"][number];

const PX_PER_MIN = 1.05;

function minuteOf(d: Date) {
  return cairoParts(d).minuteOfDay;
}

/** Assigns side-by-side columns to overlapping items so nothing hides another. */
function layoutColumns<T extends { start: number; end: number }>(items: T[]): Array<T & { col: number; cols: number }> {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Array<T & { col: number; cols: number }> = [];
  let cluster: Array<T & { col: number; cols: number }> = [];
  let clusterEnd = -1;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    cluster.forEach((c) => (c.cols = cols));
    out.push(...cluster);
    cluster = [];
  };
  for (const item of sorted) {
    if (item.start >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((c) => c.end > item.start).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...item, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  if (cluster.length) flush();
  return out;
}

function hrefWith(base: { view: View; date: string }, extra: Record<string, string | undefined>) {
  const p = new URLSearchParams({ view: base.view, date: base.date });
  for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
  return `/app/calendar?${p}`;
}

export default async function CalendarPage(props: PageProps<"/app/calendar">) {
  await requireOwnerPage("/app/calendar");
  const { lang, t } = await getI18n();
  const sp = await props.searchParams;
  const todayKey = cairoDateKey(new Date());
  const view: View = sp.view === "week" || sp.view === "agenda" ? sp.view : "day";
  const date = typeof sp.date === "string" && isValidDateKey(sp.date) ? sp.date : todayKey;
  const selectedId = typeof sp.booking === "string" ? sp.booking : undefined;

  const fromKey = view === "week" ? startOfWeekKey(date) : date;
  const span = view === "day" ? 1 : view === "week" ? 7 : 14;
  const data = await getCalendarData(fromKey, span);
  // The agenda on small screens always covers the next two weeks from the chosen date.
  const agendaData = view === "agenda" ? data : await getCalendarData(date, 14);

  const step = view === "week" ? 7 : view === "agenda" ? 14 : 1;
  const prev = addDaysToKey(date, -step);
  const next = addDaysToKey(date, step);
  const base = { view, date };
  const rangeLabel =
    view === "day"
      ? formatDateKey(date, lang, "long")
      : `${formatDateKey(fromKey, lang)} – ${formatDateKey(addDaysToKey(fromKey, span - 1), lang)}`;

  const selected = selectedId
    ? await db.booking.findUnique({
        where: { id: selectedId },
        include: { client: true, service: true, travelZone: true, payments: true, expenses: true, bridalEvent: { select: { id: true } } },
      })
    : null;

  const openMin = Math.min(...data.hours.filter((h) => h.isOpen).map((h) => h.openMin), 9 * 60);
  const closeMin = Math.max(...data.hours.filter((h) => h.isOpen).map((h) => h.closeMin), 21 * 60);
  const gridStart = Math.floor(openMin / 60) * 60;
  const gridEnd = Math.ceil(closeMin / 60) * 60;

  return (
    <>
      <PageHeader
        title={t.calendar.title}
        eyebrow={rangeLabel}
        actions={
          <>
            <nav aria-label={t.calendar.title} className="flex rounded-full border border-line-strong bg-card p-0.5">
              {(["day", "week", "agenda"] as View[]).map((v) => (
                <Link
                  key={v}
                  href={`/app/calendar?view=${v}&date=${date}`}
                  aria-current={view === v ? "page" : undefined}
                  className={cn("min-h-9 rounded-full px-3.5 py-1.5 text-sm font-semibold", view === v ? "bg-plum text-paper" : "text-ink-2 hover:text-plum")}
                >
                  {t.calendar[v]}
                </Link>
              ))}
            </nav>
            <div className="flex items-center gap-1">
              <Link href={hrefWith({ view, date: prev }, {})} className="grid size-10 place-items-center rounded-full border border-line-strong bg-card hover:border-plum" aria-label={t.common.previous}>
                <Icon name="arrow" className="rotate-180 rtl:rotate-0" />
              </Link>
              <Link href={`/app/calendar?view=${view}&date=${todayKey}`} className="min-h-10 rounded-full border border-line-strong bg-card px-3.5 py-2 text-sm font-semibold hover:border-plum">
                {t.calendar.jumpToday}
              </Link>
              <Link href={hrefWith({ view, date: next }, {})} className="grid size-10 place-items-center rounded-full border border-line-strong bg-card hover:border-plum" aria-label={t.common.next}>
                <Icon name="arrow" className="rtl:rotate-180" />
              </Link>
            </div>
          </>
        }
      />

      <Legend t={t} />

      <div className={cn("mt-4 grid gap-5", selected && "lg:grid-cols-[1fr_22rem]")}>
        <div className="min-w-0">
          {view !== "agenda" ? (
            <div className="hidden lg:block">
              {view === "day" ? (
                <DayGrid data={data} dateKey={date} lang={lang} t={t} gridStart={gridStart} gridEnd={gridEnd} base={base} selectedId={selectedId} />
              ) : (
                <WeekGrid data={data} fromKey={fromKey} lang={lang} t={t} gridStart={gridStart} gridEnd={gridEnd} base={base} selectedId={selectedId} todayKey={todayKey} />
              )}
            </div>
          ) : null}
          <div className={cn(view !== "agenda" && "lg:hidden")}>
            <Agenda data={agendaData} fromKey={view === "agenda" ? fromKey : date} days={14} lang={lang} t={t} base={base} selectedId={selectedId} />
          </div>
        </div>

        {selected ? (
          <aside aria-labelledby="panel-title" className="lg:sticky lg:top-6 lg:self-start">
            <Card className="rise-in overflow-hidden">
              <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
                <div>
                  <p className="text-xs text-muted">{t.calendar.details} · <Ref value={selected.reference} /></p>
                  <h2 id="panel-title" className="text-lg font-semibold text-ink">{selected.client.fullName}</h2>
                </div>
                <Link href={hrefWith(base, {})} scroll={false} className="grid size-9 place-items-center rounded-full text-muted hover:bg-paper-2" aria-label={t.common.close}>
                  ✕
                </Link>
              </div>
              <div className="space-y-3 p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip status={selected.status} t={t} />
                  {selected.bridalEvent ? <span className="rounded-full bg-brass-soft px-2 py-0.5 text-xs font-semibold text-brass-ink">{t.calendar.party}</span> : null}
                </div>
                <p className="text-ink">
                  {lang === "ar" ? selected.service.nameAr : selected.service.nameEn}
                  {selected.partySize > 1 ? ` · ${t.common.people(selected.partySize)}` : ""}
                </p>
                <p className="text-ink-2">
                  {formatDateKey(cairoDateKey(selected.startsAt), lang, "long")} · <bdi className="tabular">{formatTime(selected.startsAt, lang)}–{formatTime(selected.endsAt, lang)}</bdi>
                </p>
                <p className="text-ink-2">{locationText(selected, lang, t)}{selected.address ? <> — <bdi>{selected.address}</bdi></> : null}</p>
                <p><Phone e164={selected.client.phone} /></p>
                <TimingStrip
                  timing={{ travelMin: selected.travelMin, prepMin: selected.prepMin, serviceMin: selected.serviceMin, cleanupMin: selected.cleanupMin }}
                  start={selected.startsAt}
                  readyBy={selected.readyBy}
                  lang={lang}
                  t={t}
                />
                <p className="flex justify-between border-t border-line pt-3">
                  <span className="text-muted">{t.finance.outstanding}</span>
                  <Money minor={financeOf(selected).outstandingMinor} lang={lang} className="font-semibold" />
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <ButtonLink href={`/app/bookings/${selected.id}?from=${encodeURIComponent(hrefWith(base, { booking: selected.id }))}`} size="sm">
                    {t.calendar.openFull}
                  </ButtonLink>
                  {selected.bridalEvent ? (
                    <ButtonLink href={`/app/bridal/${selected.bridalEvent.id}`} variant="secondary" size="sm">
                      {t.booking.openParty}
                    </ButtonLink>
                  ) : null}
                </div>
              </div>
            </Card>
          </aside>
        ) : null}
      </div>
    </>
  );
}

function Legend({ t }: { t: Dictionary }) {
  return (
    <ul aria-label={t.calendar.legend} className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      <li className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm bg-event ring-1 ring-event-edge/40 ring-inset" />{t.status.CONFIRMED}</li>
      <li className="flex items-center gap-1.5"><span className="hatch h-3 w-5 rounded-sm bg-brass-soft" />{t.calendar.legendBuffer}</li>
      <li className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm border-2 border-dashed border-warn bg-warn-soft" />{t.calendar.legendPending}</li>
      <li className="flex items-center gap-1.5"><span className="hatch-grey h-3 w-5 rounded-sm bg-paper-2" />{t.calendar.legendBlocked}</li>
    </ul>
  );
}

function HourRail({ gridStart, gridEnd, lang }: { gridStart: number; gridEnd: number; lang: Lang }) {
  const hours = [];
  for (let m = gridStart; m <= gridEnd; m += 60) hours.push(m);
  return (
    <div className="relative w-14 shrink-0" style={{ height: (gridEnd - gridStart) * PX_PER_MIN }} aria-hidden>
      {hours.map((m) => (
        <span key={m} className="tabular absolute end-2 -translate-y-1/2 text-[0.68rem] text-muted" style={{ top: (m - gridStart) * PX_PER_MIN }}>
          {formatMinuteOfDay(m, lang)}
        </span>
      ))}
    </div>
  );
}

function GridLines({ gridStart, gridEnd }: { gridStart: number; gridEnd: number }) {
  const lines = [];
  for (let m = gridStart; m <= gridEnd; m += 30) lines.push(m);
  return (
    <>
      {lines.map((m) => (
        <div key={m} aria-hidden className={cn("absolute inset-x-0 border-t", m % 60 === 0 ? "border-line" : "border-line/50 border-dashed")} style={{ top: (m - gridStart) * PX_PER_MIN }} />
      ))}
    </>
  );
}

function BookingBlock({
  b,
  lang,
  t,
  gridStart,
  href,
  selected,
  col,
  cols,
  compact,
}: {
  b: CalBooking;
  lang: Lang;
  t: Dictionary;
  gridStart: number;
  href: string;
  selected: boolean;
  col: number;
  cols: number;
  compact?: boolean;
}) {
  const blockTop = (minuteOf(b.blockStartsAt) - gridStart) * PX_PER_MIN;
  const blockHeight = Math.max(18, (b.blockEndsAt.getTime() - b.blockStartsAt.getTime()) / 60_000 * PX_PER_MIN);
  const before = (b.startsAt.getTime() - b.blockStartsAt.getTime()) / 60_000 * PX_PER_MIN;
  const service = (b.endsAt.getTime() - b.startsAt.getTime()) / 60_000 * PX_PER_MIN;
  const pending = b.status === "PENDING";
  const ar = lang === "ar";
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={selected ? "true" : undefined}
      aria-label={`${formatTime(b.startsAt, lang)} ${b.client.fullName} — ${ar ? b.service.nameAr : b.service.nameEn} — ${t.status[b.status]}`}
      className={cn("focus-ring-inset absolute overflow-hidden rounded-md text-start transition-shadow hover:shadow-[var(--shadow-pop)]", selected && "ring-2 ring-ink ring-offset-1 ring-offset-paper")}
      style={{ top: blockTop, height: blockHeight, insetInlineStart: `calc(${(col / cols) * 100}% + 2px)`, width: `calc(${100 / cols}% - 4px)` }}
    >
      <span className={cn("absolute inset-x-0 top-0", b.travelMin > 0 ? "hatch bg-brass-soft" : "hatch-plum bg-plum-soft")} style={{ height: before }} />
      <span
        className={cn(
          "absolute inset-x-0 flex flex-col gap-0.5 overflow-hidden px-2 py-1",
          pending
            ? "border-2 border-dashed border-warn bg-warn-soft text-ink"
            : cn(
                "text-on-event ring-1 ring-event-edge/40 ring-inset",
                b.status === "COMPLETED" ? "bg-event-done" : b.status === "IN_PROGRESS" ? "bg-event-live" : "bg-event",
              ),
        )}
        style={{ top: before, height: Math.max(16, service) }}
      >
        <span className="tabular text-[0.7rem] font-bold opacity-90"><bdi>{formatTime(b.startsAt, lang)}</bdi>{!compact ? <> · <bdi>{b.reference}</bdi></> : null}</span>
        <span className="truncate text-[0.8rem] font-semibold leading-tight">{b.client.fullName}</span>
        {!compact ? (
          <>
            <span className="truncate text-[0.72rem] opacity-90">{ar ? b.service.nameAr : b.service.nameEn}{b.partySize > 1 ? ` · ${b.partySize}` : ""}</span>
            <span className="truncate text-[0.7rem] opacity-85">{locationText(b, lang, t)}{pending ? ` · ${t.status.PENDING}` : ""}</span>
          </>
        ) : null}
      </span>
      <span className={cn("absolute inset-x-0 bottom-0", b.travelMin > 0 ? "hatch bg-brass-soft" : "hatch-plum bg-plum-soft")} style={{ top: before + service }} />
    </Link>
  );
}

function DayGrid({
  data,
  dateKey,
  lang,
  t,
  gridStart,
  gridEnd,
  base,
  selectedId,
}: {
  data: CalData;
  dateKey: string;
  lang: Lang;
  t: Dictionary;
  gridStart: number;
  gridEnd: number;
  base: { view: View; date: string };
  selectedId?: string;
}) {
  const hours = data.hours.find((h) => h.weekday === weekdayOfKey(dateKey));
  const height = (gridEnd - gridStart) * PX_PER_MIN;
  return (
    <Card className="overflow-hidden">
      <div className="flex border-b border-line bg-paper-2/60">
        <div className="w-14 shrink-0" />
        {data.resources.map((r) => (
          <div key={r.id} className="flex-1 border-s border-line px-3 py-2 text-sm font-semibold text-ink">
            <span className={cn("me-2 inline-block size-2.5 rounded-full", r.colorToken === "brass" ? "bg-brass" : "bg-plum")} />
            {lang === "ar" ? r.nameAr : r.name}
          </div>
        ))}
      </div>
      <div className="flex py-3">
        <HourRail gridStart={gridStart} gridEnd={gridEnd} lang={lang} />
        {data.resources.map((r) => {
          const laneBookings = data.bookings.filter((b) => b.resourceId === r.id && cairoDateKey(b.startsAt) === dateKey);
          const laneParticipants = r.isLead ? [] : data.participants.filter((p) => p.resourceId === r.id && cairoDateKey(p.startsAt) === dateKey);
          const blocks = data.blocks.filter((b) => (b.resourceId === null || b.resourceId === r.id) && cairoDateKey(b.startsAt) === dateKey);
          const laid = layoutColumns(laneBookings.map((b) => ({ b, start: minuteOf(b.blockStartsAt), end: minuteOf(b.blockEndsAt) })));
          return (
            <div key={r.id} className="relative flex-1 border-s border-line" style={{ height }}>
              <GridLines gridStart={gridStart} gridEnd={gridEnd} />
              {hours && hours.isOpen ? (
                <>
                  {hours.openMin > gridStart ? <div className="absolute inset-x-0 top-0 bg-paper-2/80" style={{ height: (hours.openMin - gridStart) * PX_PER_MIN }} /> : null}
                  {hours.closeMin < gridEnd ? <div className="absolute inset-x-0 bottom-0 bg-paper-2/80" style={{ top: (hours.closeMin - gridStart) * PX_PER_MIN }} /> : null}
                </>
              ) : (
                <div className="hatch-grey absolute inset-0 grid place-items-center bg-paper-2/70 text-sm font-semibold text-muted">{t.calendar.closed}</div>
              )}
              {blocks.map((blk) => (
                <div
                  key={blk.id}
                  className="hatch-grey absolute inset-x-1 rounded-md border border-line-strong bg-paper-2 px-2 py-1 text-xs font-semibold text-ink-2"
                  style={{ top: (Math.max(gridStart, minuteOf(blk.startsAt)) - gridStart) * PX_PER_MIN, height: (Math.min(gridEnd, minuteOf(blk.endsAt) || gridEnd) - Math.max(gridStart, minuteOf(blk.startsAt))) * PX_PER_MIN }}
                >
                  {t.calendar.blocked} · <bdi>{blk.reason}</bdi>
                </div>
              ))}
              {laneParticipants.map((p) => (
                <Link
                  key={p.id}
                  href={`/app/bridal/${p.event.id}`}
                  className="absolute inset-x-1 overflow-hidden rounded-md border border-brass/60 bg-brass-soft px-2 py-1 text-xs text-ink hover:shadow-[var(--shadow-pop)]"
                  style={{ top: (minuteOf(p.startsAt) - gridStart) * PX_PER_MIN, height: Math.max(18, p.durationMin * PX_PER_MIN) }}
                >
                  <span className="tabular block font-bold text-brass-ink"><bdi>{formatTime(p.startsAt, lang)}</bdi> · {t.calendar.party}</span>
                  <span className="block truncate font-semibold">{p.name}</span>
                </Link>
              ))}
              {laid.map(({ b, col, cols }) => (
                <BookingBlock key={b.id} b={b} lang={lang} t={t} gridStart={gridStart} href={hrefWith(base, { booking: b.id })} selected={b.id === selectedId} col={col} cols={cols} />
              ))}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function WeekGrid({
  data,
  fromKey,
  lang,
  t,
  gridStart,
  gridEnd,
  base,
  selectedId,
  todayKey,
}: {
  data: CalData;
  fromKey: string;
  lang: Lang;
  t: Dictionary;
  gridStart: number;
  gridEnd: number;
  base: { view: View; date: string };
  selectedId?: string;
  todayKey: string;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(fromKey, i));
  const height = (gridEnd - gridStart) * PX_PER_MIN;
  const lead = data.resources.find((r) => r.isLead);
  return (
    <Card className="overflow-hidden">
      <div className="flex border-b border-line bg-paper-2/60">
        <div className="w-14 shrink-0" />
        {days.map((d) => (
          <Link key={d} href={`/app/calendar?view=day&date=${d}`} className={cn("flex-1 border-s border-line px-2 py-2 text-center hover:bg-paper-2", d === todayKey && "bg-plum-soft")}>
            <span className="block text-[0.7rem] font-semibold text-muted">{formatDateKey(d, lang, "weekday")}</span>
            <span className={cn("font-display tabular text-xl", d === todayKey ? "text-plum" : "text-ink")}>{formatDayNumber(d, lang)}</span>
          </Link>
        ))}
      </div>
      <div className="flex py-3">
        <HourRail gridStart={gridStart} gridEnd={gridEnd} lang={lang} />
        {days.map((d) => {
          const hours = data.hours.find((h) => h.weekday === weekdayOfKey(d));
          const dayBookings = data.bookings.filter((b) => b.resourceId === lead?.id && cairoDateKey(b.startsAt) === d);
          const blocks = data.blocks.filter((b) => (b.resourceId === null || b.resourceId === lead?.id) && cairoDateKey(b.startsAt) === d);
          const laid = layoutColumns(dayBookings.map((b) => ({ b, start: minuteOf(b.blockStartsAt), end: minuteOf(b.blockEndsAt) })));
          return (
            <div key={d} className="relative flex-1 border-s border-line" style={{ height }}>
              <GridLines gridStart={gridStart} gridEnd={gridEnd} />
              {!hours?.isOpen ? <div className="hatch-grey absolute inset-0 bg-paper-2/70" /> : null}
              {blocks.map((blk) => (
                <div
                  key={blk.id}
                  title={blk.reason}
                  className="hatch-grey absolute inset-x-0.5 rounded border border-line-strong bg-paper-2 px-1 text-[0.65rem] font-semibold text-ink-2"
                  style={{ top: (Math.max(gridStart, minuteOf(blk.startsAt)) - gridStart) * PX_PER_MIN, height: (Math.min(gridEnd, minuteOf(blk.endsAt) || gridEnd) - Math.max(gridStart, minuteOf(blk.startsAt))) * PX_PER_MIN }}
                >
                  <bdi>{blk.reason}</bdi>
                </div>
              ))}
              {laid.map(({ b, col, cols }) => (
                <BookingBlock key={b.id} b={b} lang={lang} t={t} gridStart={gridStart} href={hrefWith(base, { booking: b.id })} selected={b.id === selectedId} col={col} cols={cols} compact />
              ))}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Agenda({
  data,
  fromKey,
  days,
  lang,
  t,
  base,
  selectedId,
}: {
  data: CalData;
  fromKey: string;
  days: number;
  lang: Lang;
  t: Dictionary;
  base: { view: View; date: string };
  selectedId?: string;
}) {
  const list = Array.from({ length: days }, (_, i) => addDaysToKey(fromKey, i));
  const ar = lang === "ar";
  return (
    <div className="flex flex-col gap-4">
      {list.map((d) => {
        const items = data.bookings.filter((b) => cairoDateKey(b.startsAt) === d);
        const blocks = data.blocks.filter((b) => cairoDateKey(b.startsAt) === d);
        if (!items.length && !blocks.length && d !== fromKey) return null;
        return (
          <section key={d} aria-labelledby={`day-${d}`}>
            <h2 id={`day-${d}`} className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink">
              <span className="font-display text-2xl tabular">{formatDayNumber(d, lang)}</span>
              {formatDateKey(d, lang, "long")}
            </h2>
            <Card>
              {items.length || blocks.length ? (
                <ul className="divide-y divide-line">
                  {blocks.map((blk) => (
                    <li key={blk.id} className="hatch-grey flex items-center gap-3 bg-paper-2 px-4 py-2.5 text-sm text-ink-2">
                      <span className="tabular w-[4.6rem] font-semibold"><bdi>{formatTime(blk.startsAt, lang)}</bdi></span>
                      {t.calendar.blocked} · <bdi>{blk.reason}</bdi>
                    </li>
                  ))}
                  {items.map((b) => (
                    <li key={b.id}>
                      <Link
                        href={hrefWith(base, { booking: b.id })}
                        scroll={false}
                        aria-current={b.id === selectedId ? "true" : undefined}
                        className={cn("flex items-start gap-3 px-4 py-3 hover:bg-paper-2", b.id === selectedId && "bg-plum-soft/60")}
                      >
                        <span className="w-[4.6rem] shrink-0">
                          <span className="tabular block text-sm font-semibold text-ink"><bdi>{formatTime(b.startsAt, lang)}</bdi></span>
                          {b.travelMin > 0 ? (
                            <span className="tabular block text-[0.68rem] text-brass-ink">
                              {t.timing.leaveBy} <bdi>{formatTime(b.blockStartsAt, lang)}</bdi>
                            </span>
                          ) : null}
                        </span>
                        <span className={cn("min-w-0 flex-1 border-s-4 ps-3", b.status === "PENDING" ? "border-warn border-dashed" : b.status === "COMPLETED" ? "border-ok" : "border-plum")}>
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-ink">{b.client.fullName}</span>
                            <StatusChip status={b.status} t={t} />
                          </span>
                          <span className="block text-sm text-ink-2">{ar ? b.service.nameAr : b.service.nameEn}{b.partySize > 1 ? ` · ${t.common.people(b.partySize)}` : ""}</span>
                          <span className="block text-xs text-muted">{locationText(b, lang, t)} · <Ref value={b.reference} /></span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState>{t.calendar.noBookings}</EmptyState>
              )}
            </Card>
          </section>
        );
      })}
    </div>
  );
}
