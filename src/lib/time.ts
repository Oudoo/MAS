/**
 * Business-time helpers. All instants are stored in UTC; every calendar
 * decision (working hours, "today", date keys) is made in Africa/Cairo,
 * including Egypt's daylight-saving period.
 */

export const BUSINESS_TZ = "Africa/Cairo";
export const MINUTE_MS = 60_000;

export type Lang = "en" | "ar";

const partsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: BUSINESS_TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export interface CairoParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sunday
  dateKey: string; // YYYY-MM-DD
  minuteOfDay: number;
}

export function cairoParts(instant: Date): CairoParts {
  const raw: Record<string, string> = {};
  for (const p of partsFormatter.formatToParts(instant)) raw[p.type] = p.value;
  const year = Number(raw.year);
  const month = Number(raw.month);
  const day = Number(raw.day);
  const hour = Number(raw.hour) % 24;
  const minute = Number(raw.minute);
  const second = Number(raw.second);
  const dateKey = `${raw.year}-${raw.month}-${raw.day}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday: weekdayOfKey(dateKey),
    dateKey,
    minuteOfDay: hour * 60 + minute,
  };
}

/** Offset of Cairo local time from UTC at the given instant, in minutes (e.g. +120 / +180). */
export function cairoOffsetMinutes(instant: Date): number {
  const truncated = new Date(Math.floor(instant.getTime() / 1000) * 1000);
  const p = cairoParts(truncated);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - truncated.getTime()) / MINUTE_MS);
}

export function parseDateKey(dateKey: string): { y: number; m: number; d: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new Error(`Invalid date key: ${dateKey}`);
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const { y, m, d } = parseDateKey(value);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Converts a Cairo wall-clock time (date key + minutes after midnight) to a UTC instant. */
export function cairoToUtc(dateKey: string, minuteOfDay: number): Date {
  const { y, m, d } = parseDateKey(dateKey);
  const naive = Date.UTC(y, m - 1, d, 0, minuteOfDay);
  const firstOffset = cairoOffsetMinutes(new Date(naive));
  let result = naive - firstOffset * MINUTE_MS;
  const secondOffset = cairoOffsetMinutes(new Date(result));
  if (secondOffset !== firstOffset) result = naive - secondOffset * MINUTE_MS;
  return new Date(result);
}

export function cairoDateKey(instant: Date): string {
  return cairoParts(instant).dateKey;
}

export function addDaysToKey(dateKey: string, days: number): string {
  const { y, m, d } = parseDateKey(dateKey);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function weekdayOfKey(dateKey: string): number {
  const { y, m, d } = parseDateKey(dateKey);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function diffDaysKeys(fromKey: string, toKey: string): number {
  const a = parseDateKey(fromKey);
  const b = parseDateKey(toKey);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

/** Monday-free week start: the business week starts on Saturday in Egypt. */
export function startOfWeekKey(dateKey: string, weekStartsOn = 6): string {
  const wd = weekdayOfKey(dateKey);
  const delta = (wd - weekStartsOn + 7) % 7;
  return addDaysToKey(dateKey, -delta);
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * MINUTE_MS);
}

export function minutesBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / MINUTE_MS);
}

export function hhmm(minuteOfDay: number): string {
  const h = Math.floor(minuteOfDay / 60);
  const m = minuteOfDay % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function parseHhmm(value: string): number | null {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

// ───────────── Locale-aware display (Latin digits in both languages for legibility) ─────────────

export function localeFor(lang: Lang): string {
  return lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();
function fmt(lang: Lang, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${lang}|${JSON.stringify(options)}`;
  let f = formatterCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(localeFor(lang), { timeZone: BUSINESS_TZ, ...options });
    formatterCache.set(key, f);
  }
  return f;
}

export function formatTime(instant: Date, lang: Lang): string {
  return fmt(lang, { hour: "numeric", minute: "2-digit", hour12: true }).format(instant);
}

export function formatDate(instant: Date, lang: Lang, style: "short" | "long" | "weekday" = "short"): string {
  if (style === "long") {
    return fmt(lang, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(instant);
  }
  if (style === "weekday") return fmt(lang, { weekday: "short" }).format(instant);
  return fmt(lang, { weekday: "short", day: "numeric", month: "short" }).format(instant);
}

export function formatDateTime(instant: Date, lang: Lang): string {
  return `${formatDate(instant, lang)} · ${formatTime(instant, lang)}`;
}

/** Formats a Cairo date key (noon is used so the calendar date never shifts). */
export function formatDateKey(dateKey: string, lang: Lang, style: "short" | "long" | "weekday" = "short"): string {
  return formatDate(cairoToUtc(dateKey, 12 * 60), lang, style);
}

export function formatDayNumber(dateKey: string, lang: Lang): string {
  return fmt(lang, { day: "numeric" }).format(cairoToUtc(dateKey, 12 * 60));
}

export function formatMonthYear(dateKey: string, lang: Lang): string {
  return fmt(lang, { month: "long", year: "numeric" }).format(cairoToUtc(dateKey, 12 * 60));
}

export function formatMinuteOfDay(minuteOfDay: number, lang: Lang): string {
  return formatTime(cairoToUtc("2026-01-15", minuteOfDay), lang);
}

export function formatDuration(minutes: number, lang: Lang): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (lang === "ar") {
    if (h && m) return `${h} س ${m} د`;
    if (h) return `${h} س`;
    return `${m} د`;
  }
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}
