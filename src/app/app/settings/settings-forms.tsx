"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Field, buttonClass, inputBaseClass, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatAmount, parseMoneyInput } from "@/lib/money";
import { cairoToUtc, hhmm, parseHhmm } from "@/lib/time";
import {
  type ActionResult,
  addBlockAction,
  removeBlockAction,
  updateBusinessAction,
  updateHoursAction,
  updatePoliciesAction,
  updateResourceAction,
  updateRulesAction,
  updateServiceAction,
  updateZoneAction,
} from "@/server/actions/owner";

function useSave() {
  const { t } = useI18n();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  function save(fn: () => Promise<ActionResult<null>>) {
    setStatus(null);
    start(async () => {
      const r = await fn();
      if (r.ok) {
        setStatus({ ok: true, text: t.settings.savedNotice });
        router.refresh();
      } else {
        const field = r.fieldErrors ? Object.entries(r.fieldErrors).find(([, v]) => v?.length) : undefined;
        setStatus({ ok: false, text: `${t.errors[r.code] ?? r.message}${field ? ` (${field[0]}: ${field[1]![0]})` : ""}` });
      }
    });
  }
  return { pending, status, save };
}

function Status({ status }: { status: { ok: boolean; text: string } | null }) {
  if (!status) return null;
  return (
    <span role="status" className={cn("text-sm font-semibold", status.ok ? "text-ok" : "text-danger")}>
      {status.text}
    </span>
  );
}

const egpString = (minor: number | null) => (minor === null ? "" : formatAmount(minor).replace(/,/g, ""));
const toMinor = (v: string) => (v.trim() === "" ? 0 : parseMoneyInput(v) ?? -1);

// ───────────── Business ─────────────

export function BusinessForm({ initial }: { initial: { displayName: string; displayNameAr: string; taglineEn: string; taglineAr: string; defaultLanguage: "en" | "ar" } }) {
  const { t } = useI18n();
  const [v, setV] = useState(initial);
  const { pending, status, save } = useSave();
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(() => updateBusinessAction(v)); }}>
      <Field label={t.settings.displayName} htmlFor="s-name"><input id="s-name" value={v.displayName} onChange={(e) => setV({ ...v, displayName: e.target.value })} className={inputClass} /></Field>
      <Field label={t.settings.displayNameAr} htmlFor="s-name-ar"><input id="s-name-ar" dir="rtl" lang="ar" value={v.displayNameAr} onChange={(e) => setV({ ...v, displayNameAr: e.target.value })} className={inputClass} /></Field>
      <Field label={t.settings.tagline} htmlFor="s-tag"><textarea id="s-tag" rows={2} value={v.taglineEn} onChange={(e) => setV({ ...v, taglineEn: e.target.value })} className={cn(inputClass, "py-2")} /></Field>
      <Field label={t.settings.taglineAr} htmlFor="s-tag-ar"><textarea id="s-tag-ar" dir="rtl" lang="ar" rows={2} value={v.taglineAr} onChange={(e) => setV({ ...v, taglineAr: e.target.value })} className={cn(inputClass, "py-2")} /></Field>
      <Field label={t.settings.defaultLanguage} htmlFor="s-lang">
        <select id="s-lang" value={v.defaultLanguage} onChange={(e) => setV({ ...v, defaultLanguage: e.target.value as "en" | "ar" })} className={inputClass}>
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </select>
      </Field>
      <div className="flex items-center gap-3 self-end">
        <button type="submit" disabled={pending} className={buttonClass("primary")}>{t.common.save}</button>
        <Status status={status} />
      </div>
    </form>
  );
}

// ───────────── Services ─────────────

export interface ServiceRow {
  id: string;
  nameEn: string;
  nameAr: string;
  priceMinor: number;
  priceType: "FIXED" | "FROM" | "QUOTE";
  guestPriceMinor: number | null;
  durationMin: number;
  prepMin: number;
  cleanupMin: number;
  allowsStudio: boolean;
  allowsMobile: boolean;
  isPublic: boolean;
  isActive: boolean;
  supportsParty: boolean;
}

export function ServiceEditor({ row }: { row: ServiceRow }) {
  const { t } = useI18n();
  const [v, setV] = useState({ ...row, price: egpString(row.priceMinor), guestPrice: egpString(row.guestPriceMinor) });
  const { pending, status, save } = useSave();
  const num = (k: "durationMin" | "prepMin" | "cleanupMin") => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: Number(e.target.value) });
  const flag = (k: "allowsStudio" | "allowsMobile" | "isPublic" | "isActive") => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.checked });
  const id = `svc-${row.id}`;
  return (
    <form
      className="grid gap-3 border-b border-line px-4 py-4 last:border-0 sm:px-5 lg:grid-cols-[1.3fr_repeat(6,minmax(0,1fr))]"
      onSubmit={(e) => {
        e.preventDefault();
        save(() =>
          updateServiceAction({
            id: row.id,
            nameEn: v.nameEn,
            nameAr: v.nameAr,
            priceMinor: toMinor(v.price),
            priceType: v.priceType,
            guestPriceMinor: v.supportsParty && v.guestPrice ? toMinor(v.guestPrice) : null,
            durationMin: v.durationMin,
            prepMin: v.prepMin,
            cleanupMin: v.cleanupMin,
            allowsStudio: v.allowsStudio,
            allowsMobile: v.allowsMobile,
            isPublic: v.isPublic,
            isActive: v.isActive,
          }),
        );
      }}
    >
      <div className="flex flex-col gap-2">
        <label className="sr-only" htmlFor={`${id}-en`}>{t.settings.serviceName}</label>
        <input id={`${id}-en`} value={v.nameEn} onChange={(e) => setV({ ...v, nameEn: e.target.value })} className={cn(inputClass, "font-semibold")} />
        <label className="sr-only" htmlFor={`${id}-ar`}>{t.settings.serviceName} (AR)</label>
        <input id={`${id}-ar`} dir="rtl" lang="ar" value={v.nameAr} onChange={(e) => setV({ ...v, nameAr: e.target.value })} className={inputClass} />
      </div>
      <Field label={t.settings.price} htmlFor={`${id}-price`}><input id={`${id}-price`} inputMode="decimal" dir="ltr" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} className={cn(inputClass, "tabular")} /></Field>
      <Field label={t.settings.priceType} htmlFor={`${id}-ptype`}>
        <select id={`${id}-ptype`} value={v.priceType} onChange={(e) => setV({ ...v, priceType: e.target.value as ServiceRow["priceType"] })} className={inputClass}>
          {(["FIXED", "FROM", "QUOTE"] as const).map((p) => <option key={p} value={p}>{t.settings.priceTypes[p]}</option>)}
        </select>
      </Field>
      {row.supportsParty ? (
        <Field label={t.settings.guestPrice} htmlFor={`${id}-guest`}><input id={`${id}-guest`} inputMode="decimal" dir="ltr" value={v.guestPrice} onChange={(e) => setV({ ...v, guestPrice: e.target.value })} className={cn(inputClass, "tabular")} /></Field>
      ) : <div className="hidden lg:block" />}
      <Field label={t.settings.duration} htmlFor={`${id}-dur`}><input id={`${id}-dur`} type="number" min={15} step={5} value={v.durationMin} onChange={num("durationMin")} className={cn(inputClass, "tabular")} /></Field>
      <Field label={t.settings.prep} htmlFor={`${id}-prep`}><input id={`${id}-prep`} type="number" min={0} step={5} value={v.prepMin} onChange={num("prepMin")} className={cn(inputClass, "tabular")} /></Field>
      <Field label={t.settings.cleanup} htmlFor={`${id}-clean`}><input id={`${id}-clean`} type="number" min={0} step={5} value={v.cleanupMin} onChange={num("cleanupMin")} className={cn(inputClass, "tabular")} /></Field>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm lg:col-span-7">
        {([["allowsStudio", t.settings.studio], ["allowsMobile", t.settings.mobile], ["isPublic", t.settings.public], ["isActive", t.settings.active]] as const).map(([k, label]) => (
          <label key={k} className="flex min-h-9 items-center gap-2 font-medium text-ink-2"><input type="checkbox" checked={v[k]} onChange={flag(k)} className="size-4.5" />{label}</label>
        ))}
        <button type="submit" disabled={pending} className={buttonClass("secondary", "sm", "ms-auto")}>{t.common.save}</button>
        <Status status={status} />
      </div>
    </form>
  );
}

// ───────────── Hours ─────────────

export function HoursForm({ initial }: { initial: Array<{ weekday: number; isOpen: boolean; openMin: number; closeMin: number }> }) {
  const { t } = useI18n();
  const [rows, setRows] = useState(initial.map((r) => ({ ...r, open: hhmm(r.openMin), close: hhmm(r.closeMin) })));
  const { pending, status, save } = useSave();
  const order = [6, 0, 1, 2, 3, 4, 5];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(() => updateHoursAction(rows.map((r) => ({ weekday: r.weekday, isOpen: r.isOpen, openMin: parseHhmm(r.open) ?? 0, closeMin: parseHhmm(r.close) ?? 0 }))));
      }}
    >
      <ul className="divide-y divide-line">
        {order.map((wd) => {
          const r = rows.find((x) => x.weekday === wd)!;
          const set = (patch: Partial<typeof r>) => setRows((rs) => rs.map((x) => (x.weekday === wd ? { ...x, ...patch } : x)));
          return (
            <li key={wd} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:px-5">
              <span className="w-24 font-semibold text-ink">{t.settings.weekdays[wd]}</span>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={r.isOpen} onChange={(e) => set({ isOpen: e.target.checked })} className="size-4.5" />{r.isOpen ? t.settings.open : t.settings.closedDay}</label>
              <input type="time" aria-label={`${t.settings.weekdays[wd]} ${t.settings.open}`} disabled={!r.isOpen} value={r.open} onChange={(e) => set({ open: e.target.value })} className={cn(inputBaseClass, "tabular w-36")} />
              <span aria-hidden>–</span>
              <input type="time" aria-label={`${t.settings.weekdays[wd]} ${t.settings.closedDay}`} disabled={!r.isOpen} value={r.close} onChange={(e) => set({ close: e.target.value })} className={cn(inputBaseClass, "tabular w-36")} />
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-3 border-t border-line px-4 py-3 sm:px-5">
        <button type="submit" disabled={pending} className={buttonClass("primary")}>{t.common.save}</button>
        <Status status={status} />
      </div>
    </form>
  );
}

// ───────────── Rules ─────────────

export function RulesForm({ initial }: { initial: { slotIntervalMin: number; minNoticeHours: number; bookingHorizonDays: number; partyChangeoverMin: number; partyFinalBufferMin: number; maxPartySize: number } }) {
  const { t } = useI18n();
  const [v, setV] = useState(initial);
  const { pending, status, save } = useSave();
  const fields: Array<[keyof typeof v, string]> = [
    ["slotIntervalMin", t.settings.slotInterval],
    ["minNoticeHours", t.settings.minNotice],
    ["bookingHorizonDays", t.settings.horizon],
    ["partyChangeoverMin", t.settings.changeover],
    ["partyFinalBufferMin", t.settings.finalBuffer],
    ["maxPartySize", t.settings.maxParty],
  ];
  return (
    <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save(() => updateRulesAction(v)); }}>
      {fields.map(([k, label]) => (
        <Field key={k} label={label} htmlFor={`r-${k}`}>
          <input id={`r-${k}`} type="number" min={0} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className={cn(inputClass, "tabular")} />
        </Field>
      ))}
      <div className="flex items-center gap-3 sm:col-span-3">
        <button type="submit" disabled={pending} className={buttonClass("primary")}>{t.common.save}</button>
        <Status status={status} />
      </div>
    </form>
  );
}

// ───────────── Zones & resources ─────────────

export function ZoneEditor({ row, label }: { row: { id: string; travelMin: number; feeMinor: number; requiresQuote: boolean; isActive: boolean }; label: string }) {
  const { t } = useI18n();
  const [v, setV] = useState({ ...row, fee: egpString(row.feeMinor) });
  const { pending, status, save } = useSave();
  return (
    <form
      className="flex flex-wrap items-end gap-3 px-4 py-3 sm:px-5"
      onSubmit={(e) => { e.preventDefault(); save(() => updateZoneAction({ id: row.id, travelMin: v.travelMin, feeMinor: toMinor(v.fee), requiresQuote: v.requiresQuote, isActive: v.isActive })); }}
    >
      <p className="min-w-48 flex-1 font-semibold text-ink">{label}</p>
      <Field label={t.settings.travelMin} htmlFor={`z-${row.id}-t`} className="w-28"><input id={`z-${row.id}-t`} type="number" min={0} step={5} value={v.travelMin} onChange={(e) => setV({ ...v, travelMin: Number(e.target.value) })} className={cn(inputClass, "tabular")} /></Field>
      <Field label={t.settings.fee} htmlFor={`z-${row.id}-f`} className="w-28"><input id={`z-${row.id}-f`} inputMode="decimal" dir="ltr" value={v.fee} onChange={(e) => setV({ ...v, fee: e.target.value })} className={cn(inputClass, "tabular")} /></Field>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={v.requiresQuote} onChange={(e) => setV({ ...v, requiresQuote: e.target.checked })} className="size-4.5" />{t.settings.quote}</label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} className="size-4.5" />{t.settings.active}</label>
      <button type="submit" disabled={pending} className={buttonClass("secondary", "sm")}>{t.common.save}</button>
      <Status status={status} />
    </form>
  );
}

export function ResourceEditor({ row }: { row: { id: string; name: string; nameAr: string; kind: string; isActive: boolean; isLead: boolean } }) {
  const { t } = useI18n();
  const [v, setV] = useState(row);
  const { pending, status, save } = useSave();
  return (
    <form className="flex flex-wrap items-end gap-3 px-4 py-3 sm:px-5" onSubmit={(e) => { e.preventDefault(); save(() => updateResourceAction({ id: v.id, name: v.name, nameAr: v.nameAr, isActive: v.isActive })); }}>
      <Field label={t.settings.resourceName} htmlFor={`res-${row.id}`} className="min-w-44 flex-1"><input id={`res-${row.id}`} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputClass} /></Field>
      <Field label={t.settings.resourceNameAr} htmlFor={`res-${row.id}-ar`} className="min-w-44 flex-1"><input id={`res-${row.id}-ar`} dir="rtl" lang="ar" value={v.nameAr} onChange={(e) => setV({ ...v, nameAr: e.target.value })} className={inputClass} /></Field>
      <p className="min-h-11 content-center text-sm text-ink-2">{t.settings.kinds[row.kind]}</p>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={v.isActive} disabled={row.isLead} onChange={(e) => setV({ ...v, isActive: e.target.checked })} className="size-4.5" />{t.settings.active}</label>
      <button type="submit" disabled={pending} className={buttonClass("secondary", "sm")}>{t.common.save}</button>
      <Status status={status} />
    </form>
  );
}

// ───────────── Policies ─────────────

export function PoliciesForm({ initial }: { initial: { depositPercent: number; depositPolicyEn: string; depositPolicyAr: string; cancellationPolicyEn: string; cancellationPolicyAr: string; balancePolicyEn: string; balancePolicyAr: string } }) {
  const { t } = useI18n();
  const [v, setV] = useState(initial);
  const { pending, status, save } = useSave();
  const area = (k: keyof typeof v, label: string, ar = false) => (
    <Field label={label} htmlFor={`pol-${k}`}>
      <textarea id={`pol-${k}`} rows={3} dir={ar ? "rtl" : "ltr"} lang={ar ? "ar" : "en"} value={String(v[k])} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={cn(inputClass, "py-2")} />
    </Field>
  );
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(() => updatePoliciesAction(v)); }}>
      <Field label={t.settings.depositPercent} htmlFor="pol-pct" className="sm:col-span-2 sm:w-64">
        <input id="pol-pct" type="number" min={0} max={100} value={v.depositPercent} onChange={(e) => setV({ ...v, depositPercent: Number(e.target.value) })} className={cn(inputClass, "tabular")} />
      </Field>
      {area("depositPolicyEn", `${t.settings.depositPolicy} · ${t.settings.english}`)}
      {area("depositPolicyAr", `${t.settings.depositPolicy} · ${t.settings.arabic}`, true)}
      {area("cancellationPolicyEn", `${t.settings.cancellationPolicy} · ${t.settings.english}`)}
      {area("cancellationPolicyAr", `${t.settings.cancellationPolicy} · ${t.settings.arabic}`, true)}
      {area("balancePolicyEn", `${t.settings.balancePolicy} · ${t.settings.english}`)}
      {area("balancePolicyAr", `${t.settings.balancePolicy} · ${t.settings.arabic}`, true)}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass("primary")}>{t.common.save}</button>
        <Status status={status} />
      </div>
    </form>
  );
}

// ───────────── Blocks ─────────────

export function BlockForm({ resources, todayKey }: { resources: Array<{ id: string; label: string }>; todayKey: string }) {
  const { t } = useI18n();
  const [v, setV] = useState({ resourceId: "", date: todayKey, start: "13:00", end: "15:00", reason: "", kind: "PERSONAL" as "PERSONAL" | "TIME_OFF" });
  const { pending, status, save } = useSave();
  return (
    <form
      className="grid gap-3 border-t border-line px-4 py-4 sm:grid-cols-3 sm:px-5"
      onSubmit={(e) => {
        e.preventDefault();
        save(() =>
          addBlockAction({
            resourceId: v.resourceId || null,
            startsAt: cairoToUtc(v.date, parseHhmm(v.start) ?? 0).toISOString(),
            endsAt: cairoToUtc(v.date, parseHhmm(v.end) ?? 0).toISOString(),
            reason: v.reason,
            kind: v.kind,
          }),
        );
      }}
    >
      <Field label={t.settings.blockWho} htmlFor="b-who">
        <select id="b-who" value={v.resourceId} onChange={(e) => setV({ ...v, resourceId: e.target.value })} className={inputClass}>
          <option value="">{t.settings.everyone}</option>
          {resources.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </Field>
      <Field label={t.looks.date} htmlFor="b-date"><input id="b-date" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} className={cn(inputClass, "tabular")} /></Field>
      <Field label={t.settings.blockKind} htmlFor="b-kind">
        <select id="b-kind" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as typeof v.kind })} className={inputClass}>
          <option value="PERSONAL">{t.settings.blockKinds.PERSONAL}</option>
          <option value="TIME_OFF">{t.settings.blockKinds.TIME_OFF}</option>
        </select>
      </Field>
      <Field label={t.settings.blockStart} htmlFor="b-start"><input id="b-start" type="time" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} className={cn(inputClass, "tabular")} /></Field>
      <Field label={t.settings.blockEnd} htmlFor="b-end"><input id="b-end" type="time" value={v.end} onChange={(e) => setV({ ...v, end: e.target.value })} className={cn(inputClass, "tabular")} /></Field>
      <Field label={t.settings.blockReason} htmlFor="b-reason"><input id="b-reason" value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} className={inputClass} required minLength={2} /></Field>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button type="submit" disabled={pending} className={buttonClass("primary")}>{t.settings.addBlock}</button>
        <Status status={status} />
      </div>
    </form>
  );
}

export function RemoveBlockButton({ id, label }: { id: string; label: string }) {
  const { t } = useI18n();
  const { pending, save } = useSave();
  return (
    <button type="button" disabled={pending} onClick={() => save(() => removeBlockAction(id))} className="grid size-9 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger" aria-label={`${t.common.remove}: ${label}`}>
      ✕
    </button>
  );
}
