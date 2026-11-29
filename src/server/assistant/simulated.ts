/**
 * Simulated AI reply provider — deterministic, rule-based and fully grounded.
 * It never invents prices, policies or availability: every fact in the draft
 * comes from the GroundingContext and is listed as a source. When required
 * information is missing it asks a clarifying question instead.
 *
 * Arabic copy is written in Sheko's voice (first person, masculine forms such
 * as «متاح», «محتاج») and addresses the customer with the neutral «حضرتك».
 */

import { formatMoney } from "@/lib/money";
import { formatDateKey, formatDuration, formatMinuteOfDay, formatTime } from "@/lib/time";
import {
  detectIntents,
  detectLanguage,
  detectServiceCategory,
  detectUnsupported,
  extractDate,
  extractPartySize,
  extractTime,
  matchZone,
} from "./parse";
import type {
  ExtractedEntities,
  GroundService,
  GroundingContext,
  IntentKind,
  ReplyDraft,
  ReplyLanguage,
  ReplyProvider,
  SourceRef,
} from "./types";

function listJoin(items: string[], lang: ReplyLanguage): string {
  if (items.length <= 1) return items.join("");
  const last = items[items.length - 1];
  const rest = items.slice(0, -1);
  return lang === "ar" ? `${rest.join("، ")} و${last}` : `${rest.join(", ")} and ${last}`;
}

function serviceName(s: GroundService, lang: ReplyLanguage): string {
  return lang === "ar" ? s.nameAr : s.nameEn;
}

function priceStatement(s: GroundService, lang: ReplyLanguage): string {
  const name = serviceName(s, lang);
  const price = formatMoney(s.priceMinor, lang);
  if (s.priceType === "QUOTE") {
    return lang === "ar"
      ? `${name} بيتسعّر حسب التفاصيل، وهبعت لحضرتك عرض سعر أول ما أعرف التفاصيل.`
      : `${name} is priced on request — I'll send you a quote once I have the details.`;
  }
  if (s.priceType === "FROM") {
    return lang === "ar" ? `${name} يبدأ من ${price}.` : `${name} starts from ${price}.`;
  }
  return lang === "ar" ? `سعر ${name}: ${price}.` : `${name} is ${price}.`;
}

function serviceSource(s: GroundService, ctx: GroundingContext): SourceRef {
  const price =
    s.priceType === "QUOTE" ? "price on request" : `${s.priceType === "FROM" ? "from " : ""}${formatMoney(s.priceMinor, "en")}`;
  return {
    kind: "service",
    label: `Services › ${s.nameEn}`,
    detail: `${price} · ${formatDuration(s.durationMin, "en")}${ctx.business.isDemo ? " · demo setting" : ""}`,
  };
}

export class SimulatedReplyProvider implements ReplyProvider {
  readonly id = "simulated-rules-v1";
  readonly label = "Simulated AI (deterministic rules)";
  readonly simulated = true;

  async generate(inquiry: string, language: "auto" | ReplyLanguage, ctx: GroundingContext): Promise<ReplyDraft> {
    const lang: ReplyLanguage = language === "auto" ? detectLanguage(inquiry) : language;
    const ar = lang === "ar";
    const intents = new Set<IntentKind>(detectIntents(inquiry));
    const sources: SourceRef[] = [];
    const clarifications: string[] = [];
    const guardrails: string[] = [];
    const paragraphs: string[] = [];
    const entities: ExtractedEntities = {};

    // ── Entities
    const category = detectServiceCategory(inquiry);
    const service = category ? ctx.services.find((s) => s.category === category) : undefined;
    if (category && !service) guardrails.push(`No configured service for “${category.toLowerCase()}” — nothing was quoted.`);
    if (service) entities.serviceSlug = service.slug;

    const date = extractDate(inquiry, ctx.todayKey);
    if (date.dateKey) {
      entities.dateKey = date.dateKey;
      entities.dateText = date.matched;
      sources.push({
        kind: "interpretation",
        label: `Date: “${date.matched}”`,
        detail: `Read as ${formatDateKey(date.dateKey, "en", "long")}${date.note ? ` — ${date.note}` : ""}`,
      });
    }

    const party = extractPartySize(inquiry);
    if (party.size) {
      entities.partySize = party.size;
      if (party.note) sources.push({ kind: "interpretation", label: "Party size", detail: `${party.note} = ${party.size}` });
    }

    const zone = matchZone(inquiry, ctx.zones);
    if (zone) entities.zoneSlug = zone.slug;

    const time = extractTime(inquiry);
    if (time.text) entities.timeText = time.text;

    if (intents.size === 0 && service) intents.add("PRICE");
    if (date.dateKey || date.ambiguous === "WEEK_ONLY") intents.add("AVAILABILITY");
    if (zone) intents.add("LOCATION");

    // ── Greeting
    paragraphs.push(ar ? "أهلاً بحضرتك، وشكراً على رسالتك." : "Hello, and thank you for your message!");

    // ── Availability
    if (intents.has("AVAILABILITY")) {
      if (!date.dateKey) {
        clarifications.push(ar ? "التاريخ المطلوب بالظبط" : "the exact date you have in mind");
      } else {
        const checkService =
          service && service.priceType !== "QUOTE"
            ? service
            : service ?? [...ctx.services].filter((s) => s.priceType !== "QUOTE").sort((a, b) => a.durationMin - b.durationMin)[0];
        if (checkService) {
          const partySize = checkService.supportsParty ? entities.partySize ?? 1 : 1;
          const readyByMin = time.readyBy && time.minuteOfDay !== undefined ? time.minuteOfDay : undefined;
          const day = await ctx.availability(date.dateKey, checkService.id, partySize, readyByMin);
          const dateLabel = formatDateKey(date.dateKey, lang, "long");
          const checkedAt = formatTime(ctx.now, "en");
          const readyLabel = readyByMin !== undefined ? formatMinuteOfDay(readyByMin, lang) : "";
          if (day.status === "OPEN") {
            // With a deadline, offer the latest starts that still finish in time (freshest makeup).
            const picks = (readyByMin !== undefined ? day.starts.slice(-3) : pickSpread(day.starts, 3)).map((d) => formatTime(d, lang));
            paragraphs.push(
              readyByMin !== undefined
                ? ar
                  ? `أنا متاح يوم ${dateLabel}. للجاهزية الساعة ${readyLabel}، مواعيد البدء المناسبة${service ? ` لـ${serviceName(checkService, lang)}` : ""}: ${listJoin(picks, lang)}.`
                  : `I'm available on ${dateLabel}. To be ready by ${readyLabel}, these start times work${service ? ` for ${serviceName(checkService, lang).toLowerCase()}` : ""}: ${listJoin(picks, lang)}.`
                : ar
                  ? `أنا متاح يوم ${dateLabel}. مواعيد البدء المتاحة${service ? ` لـ${serviceName(checkService, lang)}` : ""}: ${listJoin(picks, lang)}.`
                  : `I'm available on ${dateLabel}. Open start times${service ? ` for ${serviceName(checkService, lang).toLowerCase()}` : ""}: ${listJoin(picks, lang)}.`,
            );
            paragraphs.push(
              ar
                ? "الميعاد بيتثبّت بعد تأكيد الحجز ودفع العربون."
                : "The time is only reserved once I confirm your booking and the deposit is received.",
            );
            sources.push({
              kind: "availability",
              label: `Calendar · ${formatDateKey(date.dateKey, "en")}`,
              detail: `${day.starts.length} open starts for ${checkService.nameEn}${partySize > 1 ? ` (party of ${partySize})` : ""}${readyByMin !== undefined ? ` finishing by ${formatMinuteOfDay(readyByMin, "en")}` : ""}; public booking rules (${ctx.business.minNoticeHours}h notice); checked ${checkedAt}`,
            });
            if (!service) {
              clarifications.push(ar ? "نوع الخدمة (زفاف، خطوبة، سواريه…)" : "which service you'd like (bridal, engagement, soirée…)");
              sources.push({
                kind: "guardrail",
                label: "Service not stated",
                detail: `Availability checked with the shortest service (${checkService.nameEn}); longer services may have fewer starts`,
              });
            }
          } else {
            const nextDays = await ctx.nextOpenDays(date.dateKey, checkService.id, 2);
            const nextLabels = nextDays.map((k) => formatDateKey(k, lang));
            const lead =
              readyByMin !== undefined && day.status === "FULL"
                ? ar
                  ? `يوم ${dateLabel} مفيش وقت يخلّص قبل الساعة ${readyLabel}.`
                  : `On ${dateLabel} I can't finish before ${readyLabel}.`
                : day.status === "CLOSED"
                ? ar
                  ? `مش بستقبل حجوزات يوم ${formatDateKey(date.dateKey, lang, "weekday")}.`
                  : `I don't take appointments on ${formatDateKey(date.dateKey, "en", "long").split(",")[0]}s.`
                : day.status === "PAST"
                  ? ar
                    ? "التاريخ ده عدّى."
                    : "That date has already passed."
                  : day.status === "BEYOND_HORIZON"
                    ? ar
                      ? `يوم ${dateLabel} لسه مش متاح للحجز.`
                      : `${dateLabel} isn't open for booking yet.`
                    : ar
                      ? `للأسف يوم ${dateLabel} محجوز بالكامل.`
                      : `Unfortunately ${dateLabel} is fully booked.`;
            const follow = nextLabels.length
              ? ar
                ? ` أقرب أيام متاحة: ${listJoin(nextLabels, lang)}.`
                : ` The nearest open days are ${listJoin(nextLabels, lang)}.`
              : "";
            paragraphs.push(lead + follow);
            sources.push({
              kind: "availability",
              label: `Calendar · ${formatDateKey(date.dateKey, "en")}`,
              detail: `Day status ${day.status}; next open: ${nextDays.join(", ") || "none in the next 3 weeks"}; checked ${checkedAt}`,
            });
          }
        }
        if (date.ambiguous === "NUMERIC_ORDER") {
          clarifications.push(ar ? `تأكيد التاريخ (${date.matched} = ${formatDateKey(date.dateKey, lang)})` : `a quick confirmation that ${date.matched} means ${formatDateKey(date.dateKey, lang)}`);
        }
      }
      if (date.ambiguous === "WEEK_ONLY") {
        clarifications.push(ar ? "أنهي يوم في الأسبوع الجاي" : "which day next week");
      }
      if (time.ambiguous) {
        clarifications.push(ar ? `الساعة المقصودة (${time.text}) صباحاً ولا مساءً` : `whether “${time.text}” means morning or evening`);
      }
    }

    // ── Prices
    if (intents.has("PRICE") || (intents.has("PARTY") && service?.supportsParty)) {
      if (service && !intents.has("PARTY")) {
        paragraphs.push(priceStatement(service, lang));
        sources.push(serviceSource(service, ctx));
      } else if (!service) {
        const featured = ctx.services.filter((s) => s.priceType === "FIXED" && ["BRIDAL", "ENGAGEMENT", "SOIREE"].includes(s.category));
        if (featured.length) {
          paragraphs.push(
            ar
              ? `الأسعار الحالية: ${featured.map((s) => `${s.nameAr} ${formatMoney(s.priceMinor, lang)}`).join("، ")}.`
              : `Current prices: ${featured.map((s) => `${s.nameEn.toLowerCase()} ${formatMoney(s.priceMinor, lang)}`).join(", ")}.`,
          );
          featured.forEach((s) => sources.push(serviceSource(s, ctx)));
          clarifications.push(ar ? "المناسبة (زفاف، خطوبة، سواريه…)" : "the occasion, so I can quote exactly");
        }
      }
    }

    // ── Party
    if (intents.has("PARTY")) {
      const bridal = service?.supportsParty ? service : ctx.services.find((s) => s.supportsParty);
      const size = entities.partySize;
      if (size && service && !service.supportsParty && service.priceType !== "QUOTE") {
        // A group for a per-person service (e.g. soirée): price each person, no bridal-party rate.
        const total = service.priceMinor * size;
        paragraphs.push(
          ar
            ? `لـ${size} أشخاص، ${service.nameAr} بـ${formatMoney(service.priceMinor, lang)} للفرد — الإجمالي ${formatMoney(total, lang)}${zone && !zone.requiresQuote ? ` + انتقال ${formatMoney(zone.feeMinor, lang)}` : ""}. هرتّب المواعيد مع مساعدتي.`
            : `For ${size} people, ${service.nameEn.toLowerCase()} is ${formatMoney(service.priceMinor, lang)} per person — ${formatMoney(total, lang)} in total${zone && !zone.requiresQuote ? `, plus ${formatMoney(zone.feeMinor, lang)} travel` : ""}. I'll plan the timing with my assistant.`,
        );
        sources.push(serviceSource(service, ctx));
        if (!date.dateKey) clarifications.push(ar ? "التاريخ والوقت المطلوب" : "the date and the time you need to be ready");
      } else if (!size) {
        clarifications.push(ar ? "عدد الأشخاص بما فيهم العروسة" : "how many people need makeup, including the bride");
      } else if (!bridal) {
        guardrails.push("No party service configured — party capacity not stated.");
      } else if (size > ctx.business.maxPartySize || ctx.team.assistantCount === 0) {
        paragraphs.push(
          ar
            ? `لمجموعة من ${size} أشخاص محتاج أأكد فريق إضافي قبل ما ألتزم بالموعد.`
            : `For a party of ${size} I need to confirm additional team support before I can commit.`,
        );
        guardrails.push(`Party of ${size} exceeds the configured maximum (${ctx.business.maxPartySize}) or team — no commitment made.`);
        sources.push({ kind: "settings", label: "Settings › Booking rules", detail: `Maximum party size ${ctx.business.maxPartySize}; assistants: ${ctx.team.assistantCount}` });
      } else {
        const guests = size - 1;
        const guestMin = bridal.guestDurationMin ?? 45;
        const windowMin = guests > 0 ? Math.max(bridal.durationMin, guests * guestMin) : bridal.durationMin;
        const guestPrice = bridal.guestPriceMinor ?? 0;
        const total = bridal.priceMinor + guests * guestPrice;
        if (guests === 0) {
          paragraphs.push(priceStatement(bridal, lang));
        } else {
          paragraphs.push(
            ar
              ? `أيوه، أقدر أجهّز مجموعة من ${size} أشخاص — بشتغل أنا ومساعدتي في نفس الوقت. مكياج العروسة بياخد حوالي ${formatDuration(bridal.durationMin, lang)} وكل ضيفة حوالي ${formatDuration(guestMin, lang)}، فهنحتاج حوالي ${formatDuration(windowMin, lang)} قبل ميعاد الجاهزية.`
              : `Yes — I can prepare a party of ${size}. My assistant and I work in parallel: the bride takes about ${formatDuration(bridal.durationMin, lang)} and each guest about ${formatDuration(guestMin, lang)}, so we'd need roughly ${formatDuration(windowMin, lang)} before your ready-by time.`,
          );
          paragraphs.push(
            ar
              ? `التكلفة التقديرية: ${serviceName(bridal, lang)} ${formatMoney(bridal.priceMinor, lang)} + ${guests} × ${formatMoney(guestPrice, lang)} = ${formatMoney(total, lang)}${zone && !zone.requiresQuote ? ` + انتقال ${formatMoney(zone.feeMinor, lang)}` : ""}.`
              : `Estimated total: ${serviceName(bridal, lang).toLowerCase()} ${formatMoney(bridal.priceMinor, lang)} + ${guests} × ${formatMoney(guestPrice, lang)} = ${formatMoney(total, lang)}${zone && !zone.requiresQuote ? `, plus ${formatMoney(zone.feeMinor, lang)} travel` : ""}.`,
          );
        }
        sources.push(serviceSource(bridal, ctx));
        sources.push({
          kind: "settings",
          label: "Settings › Team & party rules",
          detail: `${ctx.team.leadName} + ${ctx.team.assistantCount} assistant(s); guests ${formatMoney(guestPrice, "en")} / ${guestMin}m each; max party ${ctx.business.maxPartySize}`,
        });
        if (!date.dateKey && !intents.has("AVAILABILITY")) {
          clarifications.push(ar ? "تاريخ الفرح وميعاد الجاهزية" : "the wedding date and the time you need to be ready by");
        }
      }
    }

    // ── Trial
    if (intents.has("TRIAL")) {
      const trial = ctx.services.find((s) => s.category === "TRIAL");
      if (trial) {
        paragraphs.push(
          ar
            ? `${trial.nameAr} بسعر ${formatMoney(trial.priceMinor, lang)} ومدتها حوالي ${formatDuration(trial.durationMin, lang)}${trial.allowsStudio && !trial.allowsMobile ? ` في الاستوديو في ${ctx.business.areaAr}` : ""}.`
            : `A ${trial.nameEn.toLowerCase()} is ${formatMoney(trial.priceMinor, lang)} and takes about ${formatDuration(trial.durationMin, lang)}${trial.allowsStudio && !trial.allowsMobile ? ` at my studio in ${ctx.business.areaEn}` : ""}.`,
        );
        if (!sources.some((s) => s.label === `Services › ${trial.nameEn}`)) sources.push(serviceSource(trial, ctx));
      } else {
        guardrails.push("No trial service configured — trial not offered in the draft.");
      }
    }

    // ── Deposit
    if (intents.has("DEPOSIT")) {
      const base = service && service.priceType !== "QUOTE" ? service : undefined;
      const depositMinor = base ? Math.ceil((base.priceMinor * ctx.business.depositPercent) / 100 / 100) * 100 : undefined;
      paragraphs.push(
        ar
          ? `عربون ${ctx.business.depositPercent}% بيثبّت الميعاد${base && depositMinor ? `، يعني ${formatMoney(depositMinor, lang)} لـ${base.nameAr}` : ""}. ${ctx.business.balancePolicyAr}`
          : `A ${ctx.business.depositPercent}% deposit secures the date${base && depositMinor ? ` — ${formatMoney(depositMinor, lang)} for ${base.nameEn.toLowerCase()}` : ""}. ${ctx.business.balancePolicyEn}`,
      );
      sources.push({ kind: "policy", label: "Policies › Deposit & balance", detail: `${ctx.business.depositPercent}% deposit; ${ctx.business.balancePolicyEn}` });
    }

    // ── Cancellation
    if (intents.has("CANCELLATION")) {
      paragraphs.push(ar ? ctx.business.cancellationPolicyAr : ctx.business.cancellationPolicyEn);
      sources.push({ kind: "policy", label: "Policies › Cancellation", detail: ctx.business.cancellationPolicyEn });
    }

    // ── Location
    if (intents.has("LOCATION")) {
      if (zone && !zone.requiresQuote) {
        paragraphs.push(
          ar
            ? `أقدر آجي لحضرتك في ${zone.nameAr} — المشوار حوالي ${zone.travelMin} دقيقة في كل اتجاه ورسوم الانتقال ${formatMoney(zone.feeMinor, lang)}.`
            : `I can come to you in ${zone.nameEn} — travel is about ${zone.travelMin} minutes each way and adds ${formatMoney(zone.feeMinor, lang)}.`,
        );
        sources.push({ kind: "settings", label: `Travel zones › ${zone.nameEn}`, detail: `${zone.travelMin} min each way · ${formatMoney(zone.feeMinor, "en")} (estimate)` });
      } else if (zone?.requiresQuote) {
        paragraphs.push(
          ar
            ? "خارج القاهرة الكبرى بحسب الانتقال حسب المكان، فمحتاج أعرف العنوان بالظبط."
            : "Outside Greater Cairo I quote travel separately, so I'll need the exact venue.",
        );
        clarifications.push(ar ? "عنوان المكان" : "the venue address");
        sources.push({ kind: "settings", label: `Travel zones › ${zone.nameEn}`, detail: "Requires a manual quote" });
      } else {
        clarifications.push(ar ? "منطقة المكان (لحساب وقت ورسوم الانتقال)" : "the area of the venue, so I can include travel time and fee");
      }
    }

    // ── Unsupported topics
    for (const topic of detectUnsupported(inquiry)) {
      paragraphs.push(
        ar
          ? `${topic.topicAr} مش ضمن الخدمات المسجلة حالياً، هتأكد وأرد على حضرتك.`
          : `${topic.topicEn} isn't part of my listed services — let me check and get back to you.`,
      );
      guardrails.push(`${topic.topicEn}: not in the configured catalogue — no price or availability stated.`);
    }

    // ── Nothing recognised
    if (paragraphs.length === 1) {
      intents.add("GENERAL");
      clarifications.push(
        ar ? "المناسبة والتاريخ وعدد الأشخاص" : "the occasion, the date and how many people need makeup",
      );
      guardrails.push("No supported question recognised — the draft asks for details instead of answering.");
    }

    if (clarifications.length) {
      const unique = [...new Set(clarifications)];
      paragraphs.push(
        (ar ? "محتاج أعرف من حضرتك:" : "Could you let me know:") + "\n" + unique.map((c) => `• ${c}`).join("\n"),
      );
    }

    paragraphs.push(ar ? `في انتظار رد حضرتك.\n— ${ctx.team.leadNameAr}` : `Looking forward to hearing from you.\n— ${ctx.team.leadName}`);

    return {
      provider: this.id,
      simulated: true,
      language: lang,
      intents: [...intents],
      entities,
      text: paragraphs.join("\n\n"),
      sources,
      clarifications: [...new Set(clarifications)],
      guardrails,
    };
  }
}

/** Picks up to `count` starts spread across the day (first, middle, last). */
function pickSpread(starts: Date[], count: number): Date[] {
  if (starts.length <= count) return starts;
  const picks: Date[] = [];
  for (let i = 0; i < count; i++) {
    const index = Math.round((i * (starts.length - 1)) / (count - 1));
    const pick = starts[index];
    if (pick && !picks.includes(pick)) picks.push(pick);
  }
  return picks;
}
