import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n";
import { addMinutes, formatDuration, formatTime, type Lang } from "@/lib/time";

export interface StripTiming {
  travelMin: number;
  prepMin: number;
  serviceMin: number;
  cleanupMin: number;
}

/**
 * The appointment's occupied time, drawn to scale:
 * travel → setup → makeup → pack-down → travel, with the ready-by marker.
 * A text list carries the same information for screen readers and print.
 */
export function TimingStrip({
  timing,
  start,
  readyBy,
  lang,
  t,
  animate = false,
  className,
}: {
  timing: StripTiming;
  start: Date;
  readyBy?: Date | null;
  lang: Lang;
  t: Dictionary;
  animate?: boolean;
  className?: string;
}) {
  const leave = addMinutes(start, -(timing.prepMin + timing.travelMin));
  const setupStart = addMinutes(start, -timing.prepMin);
  const end = addMinutes(start, timing.serviceMin);
  const freeAt = addMinutes(end, timing.cleanupMin + timing.travelMin);
  const segments = [
    { key: "travel-out", min: timing.travelMin, label: t.timing.travel, cls: "hatch bg-brass-soft" },
    { key: "setup", min: timing.prepMin, label: t.timing.setup, cls: "hatch-plum bg-plum-soft" },
    { key: "service", min: timing.serviceMin, label: t.timing.service, cls: "bg-event" },
    { key: "cleanup", min: timing.cleanupMin, label: t.timing.cleanup, cls: "hatch-plum bg-plum-soft" },
    { key: "travel-back", min: timing.travelMin, label: t.timing.travel, cls: "hatch bg-brass-soft" },
  ].filter((s) => s.min > 0);
  const total = segments.reduce((acc, s) => acc + s.min, 0) || 1;
  const readyPct =
    readyBy && readyBy > leave
      ? Math.min(100, ((readyBy.getTime() - leave.getTime()) / 60_000 / total) * 100)
      : null;
  const missesReadyBy = readyBy ? end.getTime() > readyBy.getTime() : false;
  // Keep the ready-by label inside the strip: centred on the marker in the middle,
  // extending back over the strip when the marker sits near either end.
  const labelAlign =
    readyPct === null
      ? ""
      : readyPct > 75
        ? "-translate-x-full rtl:translate-x-full"
        : readyPct < 25
          ? ""
          : "-translate-x-1/2 rtl:translate-x-1/2";

  return (
    <figure className={cn("w-full", className)}>
      <div className="relative pt-5" aria-hidden>
        <div className="flex h-7 w-full overflow-hidden rounded-md border border-line">
          {segments.map((s, i) => (
            <div
              key={s.key}
              className={cn(s.cls, animate && "segment-in", i > 0 && "border-s border-paper/70")}
              style={{ width: `${(s.min / total) * 100}%`, animationDelay: animate ? `${i * 90}ms` : undefined }}
              title={`${s.label} · ${formatDuration(s.min, lang)}`}
            />
          ))}
        </div>
        {readyPct !== null ? (
          <div className="absolute top-0 bottom-0" style={{ insetInlineStart: `${readyPct}%` }}>
            <div className={cn("h-full w-0.5", missesReadyBy ? "bg-danger" : "bg-ink")} />
            <span
              className={cn(
                "absolute -top-0.5 rounded px-1 text-[0.65rem] font-bold whitespace-nowrap",
                labelAlign,
                missesReadyBy ? "bg-danger text-paper" : "bg-ink text-paper",
              )}
            >
              {t.timing.readyBy} {formatTime(readyBy!, lang)}
            </span>
          </div>
        ) : null}
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2 [&>span]:whitespace-nowrap">
        {timing.travelMin > 0 ? (
          <span>
            <span className="font-semibold text-ink">{t.timing.leaveBy}</span> <bdi className="tabular">{formatTime(leave, lang)}</bdi>
            <span className="text-muted"> · {formatDuration(timing.travelMin, lang)}</span>
          </span>
        ) : null}
        <span>
          <span className="font-semibold text-ink">{t.timing.setup}</span> <bdi className="tabular">{formatTime(setupStart, lang)}</bdi>
        </span>
        <span>
          <span className="font-semibold text-ink">{t.timing.service}</span>{" "}
          <bdi className="tabular">
            {formatTime(start, lang)}–{formatTime(end, lang)}
          </bdi>
        </span>
        <span>
          <span className="font-semibold text-ink">{t.timing.occupied}</span>{" "}
          <bdi className="tabular">
            {formatTime(leave, lang)}–{formatTime(freeAt, lang)}
          </bdi>
        </span>
      </figcaption>
    </figure>
  );
}
