"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Notice, buttonClass, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n";
import { addMinutes, cairoDateKey, cairoParts, cairoToUtc, formatMinuteOfDay, formatTime, hhmm, parseHhmm } from "@/lib/time";
import { analyzePlan, type PlanIssue, suggestFix } from "@/server/domain/bridal";
import { saveBridalPlanAction } from "@/server/actions/owner";

export interface PlannerParticipant {
  id: string;
  name: string;
  role: "BRIDE" | "MOTHER_OF_BRIDE" | "BRIDESMAID" | "OTHER";
  serviceName: string;
  requiredMin: number;
  durationMin: number;
  resourceId: string;
  startsAt: string;
  prepStatus: "NOT_STARTED" | "IN_PROGRESS" | "READY";
  notes: string | null;
}

export interface PlannerResource {
  id: string;
  name: string;
  nameAr: string;
  colorToken: string;
}

type Row = { id: string; resourceId: string; time: string; durationMin: number; prepStatus: PlannerParticipant["prepStatus"] };

export function BridalPlanner({
  eventId,
  readyBy,
  changeoverMin,
  finalBufferMin,
  participants,
  resources,
  earliest,
  locked,
}: {
  eventId: string;
  readyBy: string;
  changeoverMin: number;
  finalBufferMin: number;
  participants: PlannerParticipant[];
  resources: PlannerResource[];
  earliest: string;
  locked: boolean;
}) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const dayKey = cairoDateKey(new Date(readyBy));
  const initialRows: Row[] = participants.map((p) => ({
    id: p.id,
    resourceId: p.resourceId,
    time: hhmm(cairoParts(new Date(p.startsAt)).minuteOfDay),
    durationMin: p.durationMin,
    prepStatus: p.prepStatus,
  }));
  const [rows, setRows] = useState<Row[]>(initialRows);
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const dirty = JSON.stringify(rows) !== JSON.stringify(initialRows);

  const byId = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);
  const resName = (id: string) => {
    const r = resources.find((x) => x.id === id);
    return r ? (lang === "ar" ? r.nameAr : r.name) : "—";
  };
  const rules = { readyBy: new Date(readyBy), changeoverMin, finalBufferMin };
  const plan = rows.map((r) => ({
    id: r.id,
    name: byId.get(r.id)!.name,
    resourceId: r.resourceId,
    start: cairoToUtc(dayKey, parseHhmm(r.time) ?? 0),
    durationMin: r.durationMin,
    requiredMin: byId.get(r.id)!.requiredMin,
  }));
  const analysis = analyzePlan(plan, rules);
  const suggestion = suggestFix(plan, rules, resources.map((r) => r.id), new Date(earliest));

  const update = (id: string, patch: Partial<Row>) => {
    setNotice(null);
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  function save() {
    start(async () => {
      const r = await saveBridalPlanAction({
        eventId,
        participants: rows.map((row) => ({
          id: row.id,
          resourceId: row.resourceId,
          startsAt: cairoToUtc(dayKey, parseHhmm(row.time) ?? 0).toISOString(),
          durationMin: row.durationMin,
          prepStatus: row.prepStatus,
        })),
      });
      if (r.ok) {
        setNotice({ tone: "ok", text: t.bridal.scheduleSaved });
        router.refresh();
      } else setNotice({ tone: "danger", text: t.errors[r.code] ?? r.message });
    });
  }

  // Timeline scale
  const deadline = new Date(readyBy);
  const starts = plan.map((p) => p.start.getTime());
  const axisStartMin = Math.floor((cairoParts(new Date(Math.min(...starts, deadline.getTime() - 3 * 3600_000))).minuteOfDay - 30) / 60) * 60;
  const axisEndMin = Math.ceil((cairoParts(deadline).minuteOfDay + 30) / 60) * 60;
  const span = Math.max(60, axisEndMin - axisStartMin);
  const pos = (d: Date) => ((cairoParts(d).minuteOfDay - axisStartMin) / span) * 100;
  const ticks: number[] = [];
  for (let m = axisStartMin; m <= axisEndMin; m += 60) ticks.push(m);
  const sorted = [...plan].sort((a, b) => a.start.getTime() - b.start.getTime());

  return (
    <div className="flex flex-col gap-5">
      {/* Checks */}
      <section aria-labelledby="checks-title" className={cn("rounded-[var(--radius-card)] border p-4 sm:p-5", analysis.errorCount ? "border-danger/30 bg-danger-soft/50" : "border-ok/30 bg-ok-soft/60")} data-testid="bridal-checks">
        <h2 id="checks-title" className="flex flex-wrap items-center gap-2 font-semibold text-ink">
          {t.bridal.issuesTitle}
          <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", analysis.errorCount ? "bg-danger text-paper" : "bg-ok text-paper")} data-testid="conflict-count">
            {analysis.errorCount ? t.bridal.conflicts(analysis.errorCount) : t.bridal.noConflicts}
          </span>
          {analysis.warningCount ? <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-bold text-warn">{t.bridal.warnings(analysis.warningCount)}</span> : null}
        </h2>
        {analysis.issues.length ? (
          <ul className="mt-2 space-y-1 text-sm">
            {analysis.issues.map((issue, i) => (
              <li key={i} className={issue.severity === "error" ? "text-danger" : "text-warn"}>
                {issue.severity === "error" ? "✕" : "!"} {issueText(issue, t, (id) => byId.get(id)?.name ?? id, resName)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ok">{t.bridal.allClear}</p>
        )}
        {suggestion && !locked ? (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-field/80 p-3 text-sm">
            <span>
              <span className="font-semibold text-ink">{t.bridal.suggestion}: </span>
              {t.bridal.suggestionText(byId.get(suggestion.participantId)?.name ?? "", resName(suggestion.resourceId), formatTime(suggestion.start, lang))}
            </span>
            <button
              type="button"
              className={buttonClass("secondary", "sm")}
              onClick={() =>
                update(suggestion.participantId, {
                  resourceId: suggestion.resourceId,
                  time: hhmm(cairoParts(suggestion.start).minuteOfDay),
                  durationMin: Math.max(rows.find((r) => r.id === suggestion.participantId)!.durationMin, byId.get(suggestion.participantId)!.requiredMin),
                })
              }
            >
              {t.bridal.applySuggestion}
            </button>
          </div>
        ) : null}
        <p className="mt-3 text-xs text-ink-2">{t.bridal.rules(changeoverMin, finalBufferMin)}</p>
        {!locked ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink/10 pt-4">
            <button type="button" onClick={save} disabled={!dirty || pending} className={buttonClass("primary")} data-testid="save-schedule">
              {pending ? t.common.saving : t.bridal.saveSchedule}
            </button>
            {dirty ? (
              <>
                <span className="text-sm font-semibold text-warn">{t.bridal.unsaved}</span>
                <button type="button" onClick={() => setRows(initialRows)} className={buttonClass("quiet", "sm")}>{t.bridal.resetChanges}</button>
              </>
            ) : null}
            {notice ? <Notice tone={notice.tone} className="flex-1">{notice.text}</Notice> : null}
          </div>
        ) : null}
      </section>

      {/* Timeline (desktop) */}
      <section aria-labelledby="timeline-title" className="hidden rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)] md:block sm:p-5">
        <h2 id="timeline-title" className="mb-4 font-semibold text-ink">{t.bridal.timeline}</h2>
        <div className="relative ms-36">
          <div className="relative h-6 border-b border-line">
            {ticks.map((m) => (
              <span key={m} className="tabular absolute -translate-x-1/2 text-[0.68rem] text-muted rtl:translate-x-1/2" style={{ insetInlineStart: `${((m - axisStartMin) / span) * 100}%` }}>
                {formatMinuteOfDay(m, lang)}
              </span>
            ))}
          </div>
          {resources.map((r) => {
            const lane = plan.filter((p) => p.resourceId === r.id);
            return (
              <div key={r.id} className="relative h-20 border-b border-line">
                <span className="absolute top-1/2 -translate-y-1/2 text-sm font-semibold text-ink" style={{ insetInlineEnd: "calc(100% + 0.75rem)" }}>
                  <span className={cn("me-1.5 inline-block size-2.5 rounded-full", r.colorToken === "brass" ? "bg-brass" : "bg-plum")} />
                  {lang === "ar" ? r.nameAr : r.name}
                </span>
                {ticks.map((m) => (
                  <span key={m} aria-hidden className="absolute inset-y-0 border-s border-line/60" style={{ insetInlineStart: `${((m - axisStartMin) / span) * 100}%` }} />
                ))}
                {lane.map((p) => {
                  const state = analysis.participantState[p.id];
                  const end = addMinutes(p.start, p.durationMin);
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        "absolute top-2 bottom-2 overflow-hidden rounded-md px-2 py-1 text-xs transition-all",
                        r.colorToken === "brass" ? "bg-brass-soft text-ink" : "bg-event text-on-event ring-1 ring-event-edge/40 ring-inset",
                        state === "error" && "ring-2 ring-danger ring-offset-1 ring-offset-card",
                        state === "warning" && "ring-2 ring-warn ring-offset-1 ring-offset-card",
                      )}
                      style={{ insetInlineStart: `${pos(p.start)}%`, width: `${(p.durationMin / span) * 100}%` }}
                      title={`${p.name} · ${formatTime(p.start, lang)}–${formatTime(end, lang)}`}
                    >
                      <span className="block truncate font-semibold">{p.name}</span>
                      <span className="tabular block truncate opacity-85"><bdi>{formatTime(p.start, lang)}–{formatTime(end, lang)}</bdi></span>
                    </div>
                  );
                })}
              </div>
            );
          })}
          {/* touch-up buffer + deadline */}
          <div aria-hidden className="hatch pointer-events-none absolute top-6 bottom-0 bg-brass-soft/40" style={{ insetInlineStart: `${pos(addMinutes(deadline, -finalBufferMin))}%`, width: `${(finalBufferMin / span) * 100}%` }} />
          <div className="pointer-events-none absolute top-6 bottom-0 w-0.5 bg-ink" style={{ insetInlineStart: `${pos(deadline)}%` }}>
            <span className="absolute -top-6 -translate-x-1/2 rounded bg-ink px-1.5 py-0.5 text-[0.68rem] font-bold whitespace-nowrap text-paper rtl:translate-x-1/2">
              {t.bridal.deadline} {formatTime(deadline, lang)}
            </span>
          </div>
        </div>
        <p className="mt-3 flex items-center gap-2 text-xs text-ink-2">
          <span className="hatch inline-block h-3 w-5 rounded-sm bg-brass-soft" /> {t.bridal.touchUp} · {finalBufferMin} min
        </p>
      </section>

      {/* Assignments — table on desktop, chronological cards on mobile */}
      <section aria-labelledby="assign-title" className="rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 id="assign-title" className="font-semibold text-ink">{t.bridal.participants}</h2>
          <p className="text-xs text-muted md:hidden">{t.bridal.mobileHint}</p>
        </div>
        <ol className="divide-y divide-line">
          {sorted.map((p) => {
            const row = rows.find((r) => r.id === p.id)!;
            const meta = byId.get(p.id)!;
            const state = analysis.participantState[p.id];
            const end = addMinutes(p.start, p.durationMin);
            return (
              <li key={p.id} className={cn("grid gap-3 px-4 py-3 sm:px-5 md:grid-cols-[1.4fr_9.5rem_9rem_5.5rem_4.5rem_9rem] md:items-center", state === "error" && "bg-danger-soft/40")} data-testid={`participant-${p.id}`}>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-semibold text-ink">
                    <span aria-hidden className={cn("size-2 shrink-0 rounded-full", state === "error" ? "bg-danger" : state === "warning" ? "bg-warn" : "bg-ok")} />
                    {meta.name}
                  </p>
                  <p className="text-xs text-muted">
                    {t.roles[meta.role]} · {meta.serviceName} · <bdi className="tabular">{formatTime(p.start, lang)}–{formatTime(end, lang)}</bdi>
                  </p>
                  {meta.notes ? <p className="text-xs text-ink-2"><bdi>{meta.notes}</bdi></p> : null}
                </div>
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                  {t.bridal.artist}
                  <select value={row.resourceId} disabled={locked} onChange={(e) => update(p.id, { resourceId: e.target.value })} className={inputClass} aria-label={`${t.bridal.artist} — ${meta.name}`}>
                    {resources.map((r) => (
                      <option key={r.id} value={r.id}>{lang === "ar" ? r.nameAr : r.name}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                  {t.bridal.start}
                  <input type="time" step={300} value={row.time} disabled={locked} onChange={(e) => e.target.value && update(p.id, { time: e.target.value })} className={cn(inputClass, "tabular")} aria-label={`${t.bridal.start} — ${meta.name}`} />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                  {t.bridal.duration}
                  <input type="number" min={15} max={480} step={5} value={row.durationMin} disabled={locked} onChange={(e) => update(p.id, { durationMin: Number(e.target.value) || 15 })} className={cn(inputClass, "tabular")} aria-label={`${t.bridal.duration} — ${meta.name}`} />
                </label>
                <p className="text-xs text-muted md:text-sm md:text-ink-2">
                  <span className="md:hidden">{t.bridal.end}: </span>
                  <bdi className="tabular">{formatTime(end, lang)}</bdi>
                </p>
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
                  {t.bridal.prep}
                  <select value={row.prepStatus} disabled={locked} onChange={(e) => update(p.id, { prepStatus: e.target.value as Row["prepStatus"] })} className={inputClass} aria-label={`${t.bridal.prep} — ${meta.name}`}>
                    {(["NOT_STARTED", "IN_PROGRESS", "READY"] as const).map((s) => (
                      <option key={s} value={s}>{t.prepStatus[s]}</option>
                    ))}
                  </select>
                </label>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

function issueText(issue: PlanIssue, t: Dictionary, name: (id: string) => string, resName: (id: string) => string): string {
  const names = issue.participantIds.map(name).join(" & ");
  const m = issue.minutes ?? 0;
  switch (issue.code) {
    case "RESOURCE_OVERLAP":
      return t.issues.RESOURCE_OVERLAP(names, resName(issue.resourceId ?? ""), m);
    case "CHANGEOVER_SHORT":
      return t.issues.CHANGEOVER_SHORT(names, resName(issue.resourceId ?? ""), m);
    case "DURATION_SHORT":
      return t.issues.DURATION_SHORT(names, m);
    case "MISSES_READY_BY":
      return t.issues.MISSES_READY_BY(names, m);
    case "NO_TOUCHUP_BUFFER":
      return t.issues.NO_TOUCHUP_BUFFER(names, m);
  }
}

export function BridalBookingLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="text-sm font-semibold text-plum hover:underline">
      {label} →
    </Link>
  );
}
