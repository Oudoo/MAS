/**
 * Owner-facing notes — the "information used" list and the guardrails shown
 * beside a draft. They follow the language of Sheko's interface, while the
 * reply itself follows the customer's language.
 */

import { formatMoney } from "@/lib/money";
import { formatDateKey, formatDuration, formatMinuteOfDay, formatTime } from "@/lib/time";
import type { DateReading } from "./parse";
import type { DayAvailability, GroundService, GroundZone, ReplyLanguage } from "./types";

export interface OwnerNotes {
  /** Picks the stored business text in the notes' language. */
  pick(en: string, ar: string): string;
  serviceLabel(s: GroundService): string;
  serviceDetail(s: GroundService, isDemo: boolean): string;
  dateLabel(matched: string): string;
  dateDetail(dateKey: string, reading: DateReading["reading"]): string;
  partyLabel: string;
  partyDetail(guests: number, size: number): string;
  calendarLabel(dateKey: string): string;
  calendarOpen(a: { count: number; service: GroundService; partySize: number; readyByMin?: number; noticeHours: number; checkedAt: Date }): string;
  calendarUnavailable(a: { status: DayAvailability["status"]; nextDays: string[]; checkedAt: Date }): string;
  serviceNotStatedLabel: string;
  serviceNotStatedDetail(s: GroundService): string;
  bookingRulesLabel: string;
  bookingRulesDetail(maxParty: number, assistants: number): string;
  teamRulesLabel: string;
  teamRulesDetail(a: { lead: string; assistants: number; guestPriceMinor: number; guestMin: number; maxParty: number }): string;
  depositLabel: string;
  depositDetail(percent: number, balancePolicy: string): string;
  cancellationLabel: string;
  zoneLabel(zone: GroundZone): string;
  zoneDetail(zone: GroundZone): string;
  zoneQuoteDetail: string;
  noServiceFor(category: string): string;
  noPartyService: string;
  partyTooLarge(size: number, maxParty: number): string;
  noTrial: string;
  unsupported(topic: { topicEn: string; topicAr: string }): string;
  nothingRecognised: string;
}

const DAY_STATUS_EN: Record<DayAvailability["status"], string> = {
  OPEN: "Open",
  FULL: "Fully booked",
  CLOSED: "Closed that day",
  BEYOND_HORIZON: "Not open for booking yet",
  PAST: "Date has passed",
};

const DAY_STATUS_AR: Record<DayAvailability["status"], string> = {
  OPEN: "متاح",
  FULL: "اليوم محجوز بالكامل",
  CLOSED: "اليوم إجازة",
  BEYOND_HORIZON: "لسه مش متاح للحجز",
  PAST: "التاريخ عدّى",
};

const CATEGORY_AR: Record<string, string> = {
  BRIDAL: "مكياج العروسة",
  ENGAGEMENT: "الخطوبة وكتب الكتاب",
  SOIREE: "السواريه",
  TRIAL: "البروفة",
  GUEST: "مكياج الضيوف",
  LESSON: "دروس المكياج",
  EDITORIAL: "التصوير",
};

const en: OwnerNotes = {
  pick: (english) => english,
  serviceLabel: (s) => `Services › ${s.nameEn}`,
  serviceDetail: (s, isDemo) => {
    const price =
      s.priceType === "QUOTE" ? "price on request" : `${s.priceType === "FROM" ? "from " : ""}${formatMoney(s.priceMinor, "en")}`;
    return `${price} · ${formatDuration(s.durationMin, "en")}${isDemo ? " · demo setting" : ""}`;
  },
  dateLabel: (matched) => `Date: “${matched}”`,
  dateDetail: (dateKey, reading) =>
    `Read as ${formatDateKey(dateKey, "en", "long")}${
      reading === "DAY_MONTH"
        ? " — day/month order (Egyptian format)"
        : reading === "NEXT_WEEKDAY"
          ? " — “next” taken as the first upcoming one; confirm with the client"
          : ""
    }`,
  partyLabel: "Party size",
  partyDetail: (guests, size) => `Counted ${guests} guests plus the bride = ${size}`,
  calendarLabel: (dateKey) => `Calendar · ${formatDateKey(dateKey, "en")}`,
  calendarOpen: ({ count, service, partySize, readyByMin, noticeHours, checkedAt }) =>
    `${count} open starts for ${service.nameEn}${partySize > 1 ? ` (party of ${partySize})` : ""}${
      readyByMin !== undefined ? ` finishing by ${formatMinuteOfDay(readyByMin, "en")}` : ""
    }; public booking rules (${noticeHours}h notice); checked ${formatTime(checkedAt, "en")}`,
  calendarUnavailable: ({ status, nextDays, checkedAt }) =>
    `${DAY_STATUS_EN[status]}; next open: ${nextDays.map((k) => formatDateKey(k, "en")).join(", ") || "none in the next 3 weeks"}; checked ${formatTime(checkedAt, "en")}`,
  serviceNotStatedLabel: "Service not stated",
  serviceNotStatedDetail: (s) => `Availability checked with the shortest service (${s.nameEn}); longer services may have fewer starts`,
  bookingRulesLabel: "Settings › Booking rules",
  bookingRulesDetail: (maxParty, assistants) => `Maximum party size ${maxParty}; assistants: ${assistants}`,
  teamRulesLabel: "Settings › Team & party rules",
  teamRulesDetail: ({ lead, assistants, guestPriceMinor, guestMin, maxParty }) =>
    `${lead} + ${assistants} assistant(s); guests ${formatMoney(guestPriceMinor, "en")} / ${guestMin}m each; max party ${maxParty}`,
  depositLabel: "Policies › Deposit & balance",
  depositDetail: (percent, balancePolicy) => `${percent}% deposit; ${balancePolicy}`,
  cancellationLabel: "Policies › Cancellation",
  zoneLabel: (zone) => `Travel zones › ${zone.nameEn}`,
  zoneDetail: (zone) => `${zone.travelMin} min each way · ${formatMoney(zone.feeMinor, "en")} (estimate)`,
  zoneQuoteDetail: "Requires a manual quote",
  noServiceFor: (category) => `No configured service for “${category.toLowerCase()}” — nothing was quoted.`,
  noPartyService: "No party service configured — party capacity not stated.",
  partyTooLarge: (size, maxParty) => `Party of ${size} exceeds the configured maximum (${maxParty}) or team — no commitment made.`,
  noTrial: "No trial service configured — trial not offered in the draft.",
  unsupported: (topic) => `${topic.topicEn}: not in the configured catalogue — no price or availability stated.`,
  nothingRecognised: "No supported question recognised — the draft asks for details instead of answering.",
};

const ar: OwnerNotes = {
  pick: (_english, arabic) => arabic,
  serviceLabel: (s) => `الخدمات › ${s.nameAr}`,
  serviceDetail: (s, isDemo) => {
    const price =
      s.priceType === "QUOTE" ? "السعر حسب الطلب" : `${s.priceType === "FROM" ? "يبدأ من " : ""}${formatMoney(s.priceMinor, "ar")}`;
    return `${price} · ${formatDuration(s.durationMin, "ar")}${isDemo ? " · إعداد تجريبي" : ""}`;
  },
  dateLabel: (matched) => `التاريخ: «${matched}»`,
  dateDetail: (dateKey, reading) =>
    `اتفهم على إنه ${formatDateKey(dateKey, "ar", "long")}${
      reading === "DAY_MONTH"
        ? " — بترتيب يوم/شهر (الصيغة المصرية)"
        : reading === "NEXT_WEEKDAY"
          ? " — «الجاي» اتفهم أول يوم جاي؛ أكّد مع العميلة"
          : ""
    }`,
  partyLabel: "عدد الأشخاص",
  partyDetail: (guests, size) => `ضيوف: ${guests} + العروسة = ${size}`,
  calendarLabel: (dateKey) => `التقويم · ${formatDateKey(dateKey, "ar")}`,
  calendarOpen: ({ count, service, partySize, readyByMin, noticeHours, checkedAt }) =>
    `مواعيد بدء متاحة لـ${service.nameAr}: ${count}${partySize > 1 ? ` (مجموعة من ${partySize})` : ""}${
      readyByMin !== undefined ? ` — تخلص قبل ${formatMinuteOfDay(readyByMin, "ar")}` : ""
    }؛ بقواعد الحجز العامة (إشعار ${noticeHours} ساعة)؛ آخر تحقق ${formatTime(checkedAt, "ar")}`,
  calendarUnavailable: ({ status, nextDays, checkedAt }) =>
    `${DAY_STATUS_AR[status]}؛ أقرب أيام متاحة: ${nextDays.map((k) => formatDateKey(k, "ar")).join("، ") || "مفيش خلال الـ3 أسابيع الجاية"}؛ آخر تحقق ${formatTime(checkedAt, "ar")}`,
  serviceNotStatedLabel: "الخدمة مش محددة",
  serviceNotStatedDetail: (s) => `المواعيد اتحسبت على أقصر خدمة (${s.nameAr})؛ الخدمات الأطول ممكن مواعيدها تكون أقل`,
  bookingRulesLabel: "الإعدادات › قواعد الحجز",
  bookingRulesDetail: (maxParty, assistants) => `أقصى عدد للمجموعة ${maxParty}؛ عدد المساعدين ${assistants}`,
  teamRulesLabel: "الإعدادات › الفريق والمجموعات",
  teamRulesDetail: ({ lead, assistants, guestPriceMinor, guestMin, maxParty }) =>
    `${lead} + ${assistants} مساعد؛ الضيفة ${formatMoney(guestPriceMinor, "ar")} / ${formatDuration(guestMin, "ar")}؛ أقصى مجموعة ${maxParty}`,
  depositLabel: "السياسات › العربون والباقي",
  depositDetail: (percent, balancePolicy) => `عربون ${percent}%؛ ${balancePolicy}`,
  cancellationLabel: "السياسات › الإلغاء",
  zoneLabel: (zone) => `مناطق الانتقال › ${zone.nameAr}`,
  zoneDetail: (zone) => `${zone.travelMin} دقيقة في كل اتجاه · ${formatMoney(zone.feeMinor, "ar")} (تقديري)`,
  zoneQuoteDetail: "محتاجة عرض سعر يدوي",
  noServiceFor: (category) => `مفيش خدمة مسجّلة لـ«${CATEGORY_AR[category] ?? category.toLowerCase()}» — مفيش سعر اتذكر.`,
  noPartyService: "مفيش خدمة مجموعات مسجّلة — مفيش التزام بعدد.",
  partyTooLarge: (size, maxParty) => `مجموعة من ${size} أكبر من الحد المسجّل (${maxParty}) أو من الفريق — مفيش التزام.`,
  noTrial: "مفيش خدمة بروفة مسجّلة — البروفة مش معروضة في المسودة.",
  unsupported: (topic) => `${topic.topicAr}: مش ضمن الخدمات المسجّلة — مفيش سعر ولا ميعاد اتذكر.`,
  nothingRecognised: "مفيش سؤال مفهوم — المسودة بتسأل عن التفاصيل بدل ما تجاوب.",
};

export function ownerNotes(lang: ReplyLanguage): OwnerNotes {
  return lang === "ar" ? ar : en;
}
