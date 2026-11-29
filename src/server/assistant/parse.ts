/**
 * Deterministic inquiry parsing for English and Egyptian Arabic.
 * Every interpretation is reported so the artist can see how a phrase was read.
 */

import { addDaysToKey, isValidDateKey, weekdayOfKey } from "@/lib/time";
import { toLatinDigits } from "@/lib/money";
import type { IntentKind } from "./types";

export function detectLanguage(text: string): "en" | "ar" {
  return /[؀-ۿ]/.test(text) ? "ar" : "en";
}

/** Lower-cases and folds Arabic letter variants so keyword matching is stable. */
export function normalizeText(text: string): string {
  return toLatinDigits(text)
    .toLowerCase()
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[ً-ْـ]/g, "")
    .replace(/[؟?!.,،]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasAny(text: string, words: string[]): boolean {
  return words.some((w) => (/^[a-z]/.test(w) ? new RegExp(`\\b${w}`).test(text) : text.includes(w)));
}

export const SERVICE_KEYWORDS: Array<{ category: string; words: string[] }> = [
  { category: "TRIAL", words: ["trial", "تجربه", "بروفه"] },
  { category: "BRIDAL", words: ["bridal", "bride", "wedding", "زفاف", "عروسه", "عروس", "فرح", "الفرح"] },
  { category: "ENGAGEMENT", words: ["engagement", "katb", "kath", "كتب كتاب", "خطوبه", "شبكه"] },
  { category: "SOIREE", words: ["soiree", "soirée", "evening makeup", "party makeup", "سواريه", "سهره"] },
  { category: "LESSON", words: ["lesson", "course", "class", "teach me", "درس", "كورس", "تعليم"] },
  { category: "GUEST", words: ["bridesmaid makeup", "guest makeup", "وصيفه"] },
  { category: "EDITORIAL", words: ["photoshoot", "photo shoot", "editorial", "shoot", "سيشن", "تصوير"] },
];

export const UNSUPPORTED_TOPICS: Array<{ topicEn: string; topicAr: string; words: string[] }> = [
  { topicEn: "Hair styling", topicAr: "تسريح الشعر", words: ["hair", "شعر", "تسريحه"] },
  { topicEn: "Hijab styling", topicAr: "لف الطرحة", words: ["hijab", "طرحه", "حجاب"] },
  { topicEn: "Nails", topicAr: "الأظافر", words: ["nail", "manicure", "اظافر", "مانيكير"] },
];

const INTENT_WORDS: Record<Exclude<IntentKind, "UNSUPPORTED" | "GENERAL" | "PARTY">, string[]> = {
  AVAILABILITY: ["available", "availability", "free on", "free next", "open on", "slot", "book you", "متاح", "فاضي", "فاضيه", "ميعاد", "موعد", "تحجز", "حجز"],
  PRICE: ["how much", "price", "prices", "cost", "rate", "charge", "fee", "بكام", "كام", "سعر", "اسعار", "تكلفه", "تمن"],
  DEPOSIT: ["deposit", "advance", "down payment", "pay upfront", "عربون", "مقدم", "دفعه"],
  TRIAL: ["trial", "تجربه", "بروفه"],
  CANCELLATION: ["cancel", "refund", "reschedule", "postpone", "الغاء", "الغي", "استرجاع", "تاجيل"],
  LOCATION: ["come to", "my home", "at home", "hotel", "venue", "travel", "عندي", "البيت", "الفندق", "القاعه", "تيجي"],
};

const PARTY_WORDS = ["party of", "group of", "bridesmaids", "my girls", "handle a", "people", "ladies", "بنات", "اشخاص", "افراد", "وصيفات", "مجموعه", "معايا"];

export function detectIntents(text: string): IntentKind[] {
  const n = normalizeText(text);
  const intents: IntentKind[] = [];
  for (const [kind, words] of Object.entries(INTENT_WORDS) as Array<[IntentKind, string[]]>) {
    if (hasAny(n, words)) intents.push(kind);
  }
  if (hasAny(n, PARTY_WORDS) || extractPartySize(text).size !== undefined) intents.push("PARTY");
  if (UNSUPPORTED_TOPICS.some((t) => hasAny(n, t.words))) intents.push("UNSUPPORTED");
  return intents;
}

export function detectServiceCategory(text: string): string | undefined {
  const n = normalizeText(text);
  return SERVICE_KEYWORDS.find((s) => hasAny(n, s.words))?.category;
}

export function detectUnsupported(text: string) {
  const n = normalizeText(text);
  return UNSUPPORTED_TOPICS.filter((t) => hasAny(n, t.words));
}

// ───────────── Dates ─────────────

const WEEKDAYS: Array<{ day: number; words: string[] }> = [
  { day: 0, words: ["sunday", "الاحد"] },
  { day: 1, words: ["monday", "mon", "الاثنين", "الاتنين", "التنين"] },
  { day: 2, words: ["tuesday", "tue", "tues", "الثلاثاء", "التلات"] },
  { day: 3, words: ["wednesday", "wed", "الاربعاء"] },
  { day: 4, words: ["thursday", "thu", "thurs", "الخميس"] },
  { day: 5, words: ["friday", "fri", "الجمعه"] },
  { day: 6, words: ["saturday", "sat", "السبت"] },
];

const MONTHS: Array<{ month: number; words: string[] }> = [
  { month: 1, words: ["january", "jan", "يناير"] },
  { month: 2, words: ["february", "feb", "فبراير"] },
  { month: 3, words: ["march", "mar", "مارس"] },
  { month: 4, words: ["april", "apr", "ابريل"] },
  { month: 5, words: ["may", "مايو"] },
  { month: 6, words: ["june", "jun", "يونيو"] },
  { month: 7, words: ["july", "jul", "يوليو"] },
  { month: 8, words: ["august", "aug", "اغسطس"] },
  { month: 9, words: ["september", "sep", "sept", "سبتمبر"] },
  { month: 10, words: ["october", "oct", "اكتوبر"] },
  { month: 11, words: ["november", "nov", "نوفمبر"] },
  { month: 12, words: ["december", "dec", "ديسمبر"] },
];

export interface DateReading {
  dateKey?: string;
  /** The words of the (normalised) message the date was read from. */
  matched?: string;
  ambiguous?: "WEEK_ONLY" | "NUMERIC_ORDER";
  /** How the date was read, explained to the owner in the interface language. */
  reading?: "DAY_MONTH" | "NEXT_WEEKDAY";
}

function nextOccurrenceKey(todayKey: string, month: number, day: number): string | undefined {
  const year = Number(todayKey.slice(0, 4));
  for (const y of [year, year + 1]) {
    const key = `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (isValidDateKey(key) && key >= todayKey) return key;
  }
  return undefined;
}

export function extractDate(text: string, todayKey: string): DateReading {
  const n = normalizeText(text);

  const afterTomorrow = /day after tomorrow|بعد بكره|بعد غدا/.exec(n);
  if (afterTomorrow) return { dateKey: addDaysToKey(todayKey, 2), matched: afterTomorrow[0] };
  const tomorrow = /\btomorrow\b|بكره|غدا/.exec(n);
  if (tomorrow) return { dateKey: addDaysToKey(todayKey, 1), matched: tomorrow[0] };
  const today = /\btoday\b|\btonight\b|النهارده|اليوم/.exec(n);
  if (today) return { dateKey: todayKey, matched: today[0] };

  for (const m of MONTHS) {
    for (const w of m.words) {
      const wordPattern = /^[a-z]/.test(w) ? `\\b${w}\\b` : w;
      const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${wordPattern}`);
      const monthFirst = new RegExp(`${wordPattern}\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b`);
      const match = dayFirst.exec(n) ?? monthFirst.exec(n);
      if (match) {
        const key = nextOccurrenceKey(todayKey, m.month, Number(match[1]));
        if (key) return { dateKey: key, matched: match[0].trim() };
      }
    }
  }

  const numeric = /\b(\d{1,2})[/\-](\d{1,2})(?:[/\-](\d{2,4}))?\b/.exec(n);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    if (month >= 1 && month <= 12) {
      const key = nextOccurrenceKey(todayKey, month, day);
      if (key) {
        return {
          dateKey: key,
          matched: numeric[0],
          ambiguous: day <= 12 ? "NUMERIC_ORDER" : undefined,
          reading: "DAY_MONTH",
        };
      }
    }
  }

  for (const wd of WEEKDAYS) {
    const word = wd.words.find((w) => (/^[a-z]/.test(w) ? new RegExp(`\\b${w}\\b`).test(n) : n.includes(w)));
    if (word) {
      const todayWd = weekdayOfKey(todayKey);
      let delta = (wd.day - todayWd + 7) % 7;
      if (delta === 0) delta = 7;
      const next = /\bnext\b|الجايه|الجاي|القادم/.exec(n)?.[0];
      return {
        dateKey: addDaysToKey(todayKey, delta),
        matched: !next ? word : /^[a-z]/.test(next) ? `${next} ${word}` : `${word} ${next}`,
        reading: next ? "NEXT_WEEKDAY" : undefined,
      };
    }
  }

  if (/next week|الاسبوع الجاي|الاسبوع القادم/.test(n)) return { ambiguous: "WEEK_ONLY", matched: "next week" };
  return {};
}

// ───────────── Party size ─────────────

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  واحد: 1, واحده: 1, اتنين: 2, اثنين: 2, تلاته: 3, ثلاثه: 3, اربعه: 4, اربع: 4, خمسه: 5, خمس: 5, سته: 6, ست: 6, سبعه: 7, تمانيه: 8, ثمانيه: 8, تسعه: 9, عشره: 10,
};

function toNumber(token: string): number | undefined {
  if (/^\d+$/.test(token)) return Number(token);
  return NUMBER_WORDS[token];
}

/** `guests` is set when the size was counted from guests plus the bride. */
export function extractPartySize(text: string): { size?: number; guests?: number } {
  const n = normalizeText(text);
  const totalPatterns = [
    /(?:we are|we're|there are|احنا|إحنا|هنكون)\s+(\S+)/,
    /(?:party|group) of (\w+)/,
    /(\w+) (?:people|persons|ladies)\b/,
    /(\S+) (?:اشخاص|افراد)/,
    /مجموعه (?:من )?(\S+)/,
  ];
  for (const p of totalPatterns) {
    const m = p.exec(n);
    const value = m?.[1] ? toNumber(m[1]) : undefined;
    if (value && value > 0 && value <= 30) return { size: value };
  }
  const guestPatterns = [/(\w+) (?:bridesmaids|guests|girls|friends)\b/, /(\S+) (?:بنات|وصيفات|صاحبات|ضيوف)/];
  for (const p of guestPatterns) {
    const m = p.exec(n);
    const value = m?.[1] ? toNumber(m[1]) : undefined;
    if (value && value > 0 && value <= 30) {
      return { size: value + 1, guests: value };
    }
  }
  return {};
}

// ───────────── Time of day ─────────────

export interface TimeReading {
  text?: string;
  ambiguous?: boolean;
  /** Minutes after midnight when the time is unambiguous (has am/pm, or is 13–23). */
  minuteOfDay?: number;
  /** True for "ready by 4 pm" / "قبل ٤" — a deadline rather than a start time. */
  readyBy?: boolean;
}

export function extractTime(text: string): TimeReading {
  const n = normalizeText(text);
  const m = /(ready by|\bat|\bby|\baround|الساعه|علي|قبل|جاهزه)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|ص|م|الصبح|صباحا|بالليل|مساء|المغرب|العصر)?/.exec(n);
  if (!m) return {};
  const hour = Number(m[2]);
  const minute = Number(m[3] ?? 0);
  if (hour < 1 || hour > 23 || minute > 59) return {};
  const meridiem = m[4];
  const readyBy = /ready by|\bby|قبل|جاهزه/.test(m[1] ?? "");
  let minuteOfDay: number | undefined;
  if (meridiem) {
    const pm = /^(pm|م|بالليل|مساء|المغرب|العصر)$/.test(meridiem);
    minuteOfDay = ((hour % 12) + (pm ? 12 : 0)) * 60 + minute;
  } else if (hour > 12) {
    minuteOfDay = hour * 60 + minute;
  }
  return { text: m[0].trim(), ambiguous: minuteOfDay === undefined, minuteOfDay, readyBy };
}

export function matchZone<T extends { slug: string; nameEn: string; nameAr: string }>(text: string, zones: T[]): T | undefined {
  const n = normalizeText(text);
  const aliases: Record<string, string[]> = {
    maadi: ["maadi", "degla", "المعادي", "دجله"],
    "zahraa-mokattam": ["zahraa", "mokattam", "زهراء", "المقطم"],
    "downtown-zamalek": ["zamalek", "downtown", "garden city", "الزمالك", "وسط البلد", "جاردن سيتي"],
    "heliopolis-nasr": ["heliopolis", "nasr city", "مصر الجديده", "مدينه نصر"],
    "new-cairo": ["new cairo", "fifth settlement", "5th settlement", "tagamoa", "التجمع", "القاهره الجديده"],
    "giza-mohandessin": ["giza", "dokki", "mohandessin", "الجيزه", "الدقي", "المهندسين"],
    "zayed-october": ["zayed", "october", "زايد", "اكتوبر"],
    "outside-cairo": ["alexandria", "sahel", "north coast", "gouna", "sokhna", "اسكندريه", "الساحل", "الجونه", "السخنه"],
  };
  for (const zone of zones) {
    const words = aliases[zone.slug] ?? [normalizeText(zone.nameEn)];
    if (words.some((w) => n.includes(normalizeText(w)))) return zone;
  }
  return undefined;
}
