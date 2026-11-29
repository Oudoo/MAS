"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { TimingStrip } from "@/components/timing-strip";
import { DemoBadge, Field, Money, Notice, buttonClass, inputBaseClass, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { cairoParts, formatDateKey, formatDayNumber, formatDuration, formatTime, parseHhmm, cairoToUtc } from "@/lib/time";

export interface WizardService {
  id: string;
  nameEn: string;
  nameAr: string;
  durationMin: number;
  priceMinor: number;
  priceType: "FIXED" | "FROM" | "QUOTE";
  guestPriceMinor: number | null;
  allowsStudio: boolean;
  allowsMobile: boolean;
  supportsParty: boolean;
  requiresReadyBy: boolean;
}

export interface WizardZone {
  id: string;
  nameEn: string;
  nameAr: string;
  travelMin: number;
  feeMinor: number;
  requiresQuote: boolean;
}

interface DaySummary {
  dateKey: string;
  status: "OPEN" | "FULL" | "CLOSED" | "BEYOND_HORIZON" | "PAST";
  openCount: number;
}

interface Slot {
  start: string;
  end: string;
  recommended: boolean;
}

interface Availability {
  dayStatus: string;
  slots: Slot[];
  timing: { travelMin: number; prepMin: number; serviceMin: number; cleanupMin: number; brideMin: number; guestsMin: number; parallelGuests: boolean };
  quote: { servicePriceMinor: number; guestsPriceMinor: number; travelFeeMinor: number; totalMinor: number; depositMinor: number; needsQuote: boolean; guests: number };
}

type FieldErrors = Record<string, string[] | undefined>;

export function BookingWizard({
  services,
  zones,
  todayKey,
  maxPartySize,
  initial,
}: {
  services: WizardService[];
  zones: WizardZone[];
  todayKey: string;
  maxPartySize: number;
  initial: { serviceId?: string; dateKey?: string; location?: "STUDIO" | "MOBILE"; start?: string };
}) {
  const { lang, t } = useI18n();
  const ar = lang === "ar";
  const router = useRouter();

  const [serviceId, setServiceId] = useState(initial.serviceId ?? "");
  const service = services.find((s) => s.id === serviceId);
  const [location, setLocation] = useState<"STUDIO" | "MOBILE">(() => {
    const s = services.find((x) => x.id === initial.serviceId);
    if (s && !s.allowsStudio) return "MOBILE";
    if (s && !s.allowsMobile) return "STUDIO";
    return initial.location ?? "STUDIO";
  });
  const [zoneId, setZoneId] = useState("");
  const [address, setAddress] = useState("");
  const [partySize, setPartySize] = useState(1);
  const [readyBy, setReadyBy] = useState("");
  const [dateKey, setDateKey] = useState(initial.dateKey ?? "");
  const [start, setStart] = useState(initial.start ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [daysState, setDaysState] = useState<{ key: string; days: DaySummary[] } | null>(null);
  const [slotsState, setSlotsState] = useState<{ key: string; data: Availability } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<Slot[]>([]);
  const timesRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  /** Choosing a service keeps location and party size valid for it. */
  function chooseService(s: WizardService) {
    setServiceId(s.id);
    setStart("");
    if (!s.allowsStudio) setLocation("MOBILE");
    else if (!s.allowsMobile) setLocation("STUDIO");
    if (!s.supportsParty) setPartySize(1);
  }

  const zone = zones.find((z) => z.id === zoneId);
  const whereReady = Boolean(service) && (location === "STUDIO" || Boolean(zoneId));
  const readyByOk = !service?.requiresReadyBy || parseHhmm(readyBy) !== null;
  const queryBase = useMemo(() => {
    if (!service || !whereReady) return null;
    const p = new URLSearchParams({ serviceId: service.id, location, partySize: String(partySize) });
    if (location === "MOBILE" && zoneId) p.set("zoneId", zoneId);
    return p;
  }, [service, whereReady, location, zoneId, partySize]);

  // Day strip — results are keyed by query so stale data is never shown.
  const daysKey = useMemo(() => {
    if (!queryBase) return null;
    const p = new URLSearchParams(queryBase);
    p.set("from", todayKey);
    p.set("days", "21");
    return p.toString();
  }, [queryBase, todayKey]);
  useEffect(() => {
    if (!daysKey) return;
    const controller = new AbortController();
    fetch(`/api/public/availability/days?${daysKey}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((data: { days: DaySummary[] }) => setDaysState({ key: daysKey, days: data.days }))
      .catch(() => {});
    return () => controller.abort();
  }, [daysKey]);
  const days = daysState && daysState.key === daysKey ? daysState.days : null;

  // Keep the chosen day visible in the horizontal date strip (works in LTR and RTL).
  useEffect(() => {
    const strip = stripRef.current;
    const selected = strip?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!strip || !selected) return;
    const s = strip.getBoundingClientRect();
    const b = selected.getBoundingClientRect();
    strip.scrollBy({ left: b.left + b.width / 2 - (s.left + s.width / 2) });
  }, [days, dateKey]);

  // Open start times for the chosen day
  const slotsKey = useMemo(() => {
    if (!queryBase || !dateKey || !readyByOk) return null;
    const p = new URLSearchParams(queryBase);
    p.set("date", dateKey);
    if (parseHhmm(readyBy) !== null) p.set("readyBy", readyBy);
    return p.toString();
  }, [queryBase, dateKey, readyBy, readyByOk]);
  useEffect(() => {
    if (!slotsKey) return;
    const controller = new AbortController();
    fetch(`/api/public/availability?${slotsKey}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((data: Availability) => {
        setSlotsState({ key: slotsKey, data });
        setStart((current) => (data.slots.some((s) => s.start === current) ? current : ""));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [slotsKey]);
  const availability = slotsState && slotsState.key === slotsKey ? slotsState.data : null;
  const loadingSlots = slotsKey !== null && availability === null;

  const selectedSlot = availability?.slots.find((s) => s.start === start);
  const groups = useMemo(() => {
    const out: Record<"morning" | "afternoon" | "evening", Slot[]> = { morning: [], afternoon: [], evening: [] };
    for (const s of availability?.slots ?? []) {
      const h = cairoParts(new Date(s.start)).hour;
      out[h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"].push(s);
    }
    return out;
  }, [availability]);

  const detailsOk = name.trim().length >= 2 && phone.trim().length >= 8 && (location === "STUDIO" || address.trim().length >= 5);
  const canSubmit = Boolean(service && whereReady && readyByOk && selectedSlot && detailsOk) && !submitting;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!service || !selectedSlot) return;
    setSubmitting(true);
    setErrors({});
    setFormError(null);
    setAlternatives([]);
    try {
      const res = await fetch("/api/public/booking-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: service.id,
          dateKey,
          start: selectedSlot.start,
          locationType: location,
          zoneId: location === "MOBILE" ? zoneId : null,
          address: location === "MOBILE" ? address : null,
          readyBy: readyBy || null,
          partySize,
          name,
          phone,
          email,
          notes,
          language: lang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 201) {
        router.push(`/booking/confirmation?ref=${encodeURIComponent(data.reference)}&t=${encodeURIComponent(data.token)}`);
        return;
      }
      if (data.code === "SLOT_UNAVAILABLE") {
        setFormError(t.book.slotTaken);
        setAlternatives((data.alternatives ?? []) as Slot[]);
        setStart("");
      } else if (data.code === "VALIDATION") {
        setErrors(data.fieldErrors ?? {});
        setFormError(t.book.fixErrors);
      } else {
        setFormError(t.errors[data.code] ?? t.common.somethingWrong);
      }
    } catch {
      setFormError(t.common.somethingWrong);
    } finally {
      setSubmitting(false);
    }
  }

  function chooseAlternative(slot: Slot) {
    const key = cairoParts(new Date(slot.start)).dateKey;
    setDateKey(key);
    setStart(slot.start);
    setAlternatives([]);
    setFormError(null);
  }

  const err = (k: string) => errors[k]?.[0] ?? null;
  const serviceName = service ? (ar ? service.nameAr : service.nameEn) : "";

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
      <div className="flex flex-col gap-5">
        {/* 1 — Service */}
        <Step n={1} title={t.book.chooseService}>
          <fieldset>
            <legend className="sr-only">{t.book.stepService}</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {services.map((s) => (
                <label
                  key={s.id}
                  className={cn(
                    "relative flex cursor-pointer flex-col gap-1 rounded-xl border bg-white p-3.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-plum",
                    serviceId === s.id ? "border-plum bg-plum-soft/60 ring-1 ring-plum" : "border-line-strong hover:border-plum/60",
                  )}
                >
                  <input
                    type="radio"
                    name="service"
                    value={s.id}
                    checked={serviceId === s.id}
                    onChange={() => chooseService(s)}
                    className="sr-only"
                  />
                  <span className="font-semibold text-ink">{ar ? s.nameAr : s.nameEn}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-sm text-ink-2">
                    <bdi className="tabular">{formatDuration(s.durationMin, lang)}</bdi>
                    <span aria-hidden>·</span>
                    {s.priceType === "QUOTE" ? (
                      t.common.priceOnRequest
                    ) : (
                      <span>
                        {s.priceType === "FROM" ? `${t.common.from} ` : ""}
                        <Money minor={s.priceMinor} lang={lang} className="font-semibold text-ink" />
                      </span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </Step>

        {/* 2 — Where */}
        <Step n={2} title={t.book.whereQuestion} disabled={!service}>
          {service ? (
            <div className="flex flex-col gap-4">
              <fieldset>
                <legend className="sr-only">{t.book.stepWhere}</legend>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {(["STUDIO", "MOBILE"] as const).map((loc) => {
                    const allowed = loc === "STUDIO" ? service.allowsStudio : service.allowsMobile;
                    return (
                      <label
                        key={loc}
                        className={cn(
                          "flex flex-col gap-0.5 rounded-xl border bg-white p-3.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-plum",
                          !allowed && "cursor-not-allowed opacity-55",
                          allowed && "cursor-pointer",
                          location === loc && allowed ? "border-plum bg-plum-soft/60 ring-1 ring-plum" : "border-line-strong",
                        )}
                      >
                        <input
                          type="radio"
                          name="location"
                          value={loc}
                          disabled={!allowed}
                          checked={location === loc}
                          onChange={() => {
                            setLocation(loc);
                            setStart("");
                          }}
                          className="sr-only"
                        />
                        <span className="font-semibold text-ink">{loc === "STUDIO" ? t.book.studioOption : t.book.mobileOption}</span>
                        <span className="text-sm text-muted">
                          {!allowed ? t.book.notOffered : loc === "STUDIO" ? t.book.studioHint : t.book.mobileHint}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {location === "MOBILE" ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t.book.area} htmlFor="zone" error={err("zoneId")}>
                    <select
                      id="zone"
                      value={zoneId}
                      onChange={(e) => {
                        setZoneId(e.target.value);
                        setStart("");
                      }}
                      className={inputClass}
                      aria-invalid={Boolean(err("zoneId"))}
                    >
                      <option value="">{t.book.chooseArea}</option>
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {ar ? z.nameAr : z.nameEn}
                          {z.requiresQuote ? ` — ${t.public.quoteRequired}` : ` — ≈ ${formatDuration(z.travelMin, lang)}`}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t.book.address} htmlFor="address" hint={t.book.addressHint} error={err("address")}>
                    <input
                      id="address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className={inputClass}
                      autoComplete="street-address"
                      aria-invalid={Boolean(err("address"))}
                    />
                  </Field>
                </div>
              ) : null}

              {service.supportsParty || service.requiresReadyBy ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {service.supportsParty ? (
                    <Field label={t.book.partySize} htmlFor="party" hint={t.book.partySizeHint(maxPartySize)}>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className={buttonClass("secondary", "md", "w-11 px-0")}
                          onClick={() => setPartySize((n) => Math.max(1, n - 1))}
                          aria-label="−1"
                        >
                          −
                        </button>
                        <input
                          id="party"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={maxPartySize}
                          value={partySize}
                          onChange={(e) => setPartySize(Math.min(maxPartySize, Math.max(1, Number(e.target.value) || 1)))}
                          className={cn(inputBaseClass, "w-20 text-center tabular")}
                        />
                        <button
                          type="button"
                          className={buttonClass("secondary", "md", "w-11 px-0")}
                          onClick={() => setPartySize((n) => Math.min(maxPartySize, n + 1))}
                          aria-label="+1"
                        >
                          +
                        </button>
                      </div>
                    </Field>
                  ) : null}
                  {service.requiresReadyBy ? (
                    <Field label={t.book.readyBy} htmlFor="readyBy" hint={t.book.readyByHint} error={err("readyBy")}>
                      <input
                        id="readyBy"
                        type="time"
                        step={900}
                        value={readyBy}
                        onChange={(e) => setReadyBy(e.target.value)}
                        className={cn(inputClass, "tabular")}
                        aria-invalid={Boolean(err("readyBy"))}
                        required
                      />
                    </Field>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </Step>

        {/* 3 — When */}
        <Step n={3} title={t.book.chooseDate} disabled={!whereReady || !readyByOk}>
          {whereReady && readyByOk ? (
            <div className="flex flex-col gap-4">
              <div ref={stripRef} role="radiogroup" aria-label={t.book.chooseDate} className="no-scrollbar -mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1">
                {(days ?? []).map((d) => {
                  const selectable = d.status === "OPEN";
                  const selected = d.dateKey === dateKey;
                  return (
                    <button
                      key={d.dateKey}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={!selectable}
                      onClick={() => {
                        setDateKey(d.dateKey);
                        setStart("");
                        setTimeout(() => timesRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 50);
                      }}
                      className={cn(
                        "flex w-[4.6rem] shrink-0 snap-start flex-col items-center rounded-xl border px-1 py-2 text-center transition-colors",
                        selected ? "border-plum bg-plum text-white" : selectable ? "border-line-strong bg-white hover:border-plum" : "border-line bg-paper-2 text-muted",
                      )}
                    >
                      <span className="text-[0.7rem] font-semibold">{formatDateKey(d.dateKey, lang, "weekday")}</span>
                      <span className="font-display text-2xl leading-tight tabular">{formatDayNumber(d.dateKey, lang)}</span>
                      <span className={cn("text-[0.65rem]", selected ? "text-white/85" : "text-muted")}>
                        {d.status === "OPEN" ? t.book.daysOpen(d.openCount) : d.status === "FULL" ? t.book.dayFull : t.book.dayClosed}
                      </span>
                    </button>
                  );
                })}
                {days === null ? <p className="py-6 text-sm text-muted">{t.book.loadingTimes}</p> : null}
              </div>

              <div ref={timesRef} aria-live="polite">
                {dateKey ? (
                  <div className="book-page rounded-xl border border-line p-3 ps-14">
                    <p className="text-sm font-semibold text-ink">{t.book.timesFor(formatDateKey(dateKey, lang, "long"))}</p>
                    {loadingSlots ? (
                      <p className="py-4 text-sm text-muted">{t.book.loadingTimes}</p>
                    ) : availability && availability.slots.length === 0 ? (
                      <p className="py-4 text-sm text-ink-2">{readyBy ? t.book.noTimesReadyBy : t.book.noTimes}</p>
                    ) : (
                      <div role="radiogroup" aria-label={t.book.chooseTime} className="mt-2 flex flex-col gap-3">
                        {(["morning", "afternoon", "evening"] as const).map((period) =>
                          groups[period].length ? (
                            <div key={period}>
                              <p className="mb-1.5 text-xs font-semibold text-brass-ink">{t.book[period]}</p>
                              <div className="flex flex-wrap gap-2">
                                {groups[period].map((s) => {
                                  const selected = s.start === start;
                                  return (
                                    <button
                                      key={s.start}
                                      type="button"
                                      role="radio"
                                      aria-checked={selected}
                                      onClick={() => setStart(s.start)}
                                      className={cn(
                                        "flex min-h-11 flex-col items-start rounded-lg border px-3 py-1.5 text-start transition-colors",
                                        selected ? "border-plum bg-plum text-white" : "border-plum/25 bg-white text-ink hover:border-plum",
                                        s.recommended && !selected && "ring-2 ring-brass/70",
                                      )}
                                    >
                                      <bdi className="tabular text-sm font-semibold">{formatTime(new Date(s.start), lang)}</bdi>
                                      <span className={cn("text-[0.7rem]", selected ? "text-white/85" : "text-muted")}>
                                        {t.book.finishes(formatTime(new Date(s.end), lang))}
                                      </span>
                                      {s.recommended ? (
                                        <span className={cn("text-[0.65rem] font-bold", selected ? "text-white" : "text-brass-ink")}>
                                          ★ {t.book.recommended}
                                        </span>
                                      ) : null}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null,
                        )}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </Step>

        {/* 4 — Details */}
        <Step n={4} title={t.book.stepDetails} disabled={!selectedSlot}>
          {selectedSlot ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t.book.name} htmlFor="name" error={err("name")}>
                <input id="name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoComplete="name" aria-invalid={Boolean(err("name"))} required />
              </Field>
              <Field label={t.book.phone} htmlFor="phone" hint={t.book.phoneHint} error={err("phone")}>
                <input
                  id="phone"
                  type="tel"
                  dir="ltr"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={cn(inputClass, "tabular text-start rtl:text-end")}
                  autoComplete="tel"
                  aria-invalid={Boolean(err("phone"))}
                  required
                />
              </Field>
              <Field label={`${t.book.email} (${t.common.optional})`} htmlFor="email" error={err("email")}>
                <input id="email" type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} className={cn(inputClass, "rtl:text-end")} autoComplete="email" aria-invalid={Boolean(err("email"))} />
              </Field>
              <Field label={`${t.book.notes} (${t.common.optional})`} htmlFor="notes" hint={t.book.notesHint} className="sm:col-span-2">
                <textarea id="notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={cn(inputClass, "py-2")} />
              </Field>
            </div>
          ) : null}
        </Step>
      </div>

      {/* 5 — Review (sticky on desktop) */}
      <aside aria-labelledby="review-title" className="lg:sticky lg:top-6">
        <div className="rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 id="review-title" className="font-display text-2xl text-ink">
              <span className="me-2 text-brass">5</span>
              {t.book.reviewTitle}
            </h2>
            <DemoBadge label={t.common.demo} />
          </div>
          <dl className="mt-3 space-y-2 text-sm">
            <Row term={t.confirmation.service} value={service ? serviceName : "—"} />
            <Row
              term={t.confirmation.where}
              value={location === "STUDIO" ? t.book.studioOption : zone ? (ar ? zone.nameAr : zone.nameEn) : "—"}
            />
            {service?.supportsParty ? <Row term={t.booking.party} value={t.common.people(partySize)} /> : null}
            <Row
              term={t.confirmation.when}
              value={selectedSlot ? `${formatDateKey(dateKey, lang)} · ${formatTime(new Date(selectedSlot.start), lang)}` : "—"}
            />
          </dl>

          {selectedSlot && availability ? (
            <div className="mt-4 border-t border-line pt-4">
              <TimingStrip
                key={selectedSlot.start}
                timing={availability.timing}
                start={new Date(selectedSlot.start)}
                readyBy={parseHhmm(readyBy) !== null ? cairoToUtc(dateKey, parseHhmm(readyBy)!) : null}
                lang={lang}
                t={t}
                animate
              />
              {availability.timing.guestsMin > 0 ? (
                <p className="mt-2 text-xs text-muted">
                  {t.timing.party(
                    formatDuration(availability.timing.brideMin, lang),
                    availability.quote.guests,
                    formatDuration(availability.timing.guestsMin / Math.max(1, availability.quote.guests), lang),
                    availability.timing.parallelGuests,
                  )}
                </p>
              ) : null}
              <p className="mt-1 text-xs text-muted">{t.timing.estimate}</p>

              <div className="mt-4 rounded-lg bg-paper-2 p-3 text-sm">
                <p className="mb-1.5 text-xs font-semibold text-muted">{t.book.estimate}</p>
                <QuoteLine label={t.book.basePrice} minor={availability.quote.servicePriceMinor} lang={lang} />
                {availability.quote.guests > 0 ? <QuoteLine label={t.book.guests(availability.quote.guests)} minor={availability.quote.guestsPriceMinor} lang={lang} /> : null}
                {availability.quote.travelFeeMinor > 0 ? <QuoteLine label={t.book.travelFee} minor={availability.quote.travelFeeMinor} lang={lang} /> : null}
                <div className="mt-1.5 flex justify-between border-t border-line-strong pt-1.5 font-semibold text-ink">
                  <span>{t.book.estimate}</span>
                  <Money minor={availability.quote.totalMinor} lang={lang} />
                </div>
                {availability.quote.needsQuote ? (
                  <p className="mt-2 text-xs text-warn">{t.book.quoteNote}</p>
                ) : (
                  <div className="mt-1 flex justify-between text-xs text-ink-2">
                    <span>{t.book.depositDue}</span>
                    <Money minor={availability.quote.depositMinor} lang={lang} />
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {formError ? (
            <Notice tone="danger" className="mt-4">
              {formError}
              {alternatives.length ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {alternatives.map((a) => (
                    <li key={a.start}>
                      <button type="button" onClick={() => chooseAlternative(a)} className={buttonClass("secondary", "sm")}>
                        {formatDateKey(cairoParts(new Date(a.start)).dateKey, lang)} · <bdi className="tabular">{formatTime(new Date(a.start), lang)}</bdi>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Notice>
          ) : null}

          <p className="mt-4 text-xs text-ink-2">{t.book.pendingNote}</p>
          <button type="submit" disabled={!canSubmit} className={buttonClass("primary", "lg", "mt-3 w-full")}>
            {submitting ? t.book.submitting : t.book.submit}
          </button>
        </div>
      </aside>
    </form>
  );
}

function Step({ n, title, disabled, children }: { n: number; title: string; disabled?: boolean; children: React.ReactNode }) {
  return (
    <section
      aria-labelledby={`step-${n}`}
      className={cn("rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)] sm:p-5", disabled && "opacity-60")}
    >
      <h2 id={`step-${n}`} className="mb-3 flex items-baseline gap-2 font-display text-2xl text-ink">
        <span className="text-brass" aria-hidden>
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ term, value }: { term: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{term}</dt>
      <dd className="text-end font-medium text-ink">{value}</dd>
    </div>
  );
}

function QuoteLine({ label, minor, lang }: { label: string; minor: number; lang: "en" | "ar" }) {
  return (
    <div className="flex justify-between text-ink-2">
      <span>{label}</span>
      <Money minor={minor} lang={lang} />
    </div>
  );
}
