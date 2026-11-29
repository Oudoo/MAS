"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Field, Notice, buttonClass, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n";
import { cairoToUtc } from "@/lib/time";
import { saveLookAction, updateClientAction } from "@/server/actions/owner";

const AREAS = ["BASE", "CONCEALER", "POWDER", "CHEEKS", "EYES", "LASHES", "BROWS", "LIPS", "SETTING", "OTHER"] as const;

export interface ProfileValues {
  clientId: string;
  fullName: string;
  phone: string;
  email: string;
  preferredLanguage: "en" | "ar";
  skinType: string;
  skinNotes: string;
  preferences: string;
  privateNotes: string;
}

export function ProfileEditor({ initial }: { initial: ProfileValues }) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const set = (k: keyof ProfileValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  if (!open) {
    return (
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
          {t.client.editProfile}
        </button>
        {notice ? <span role="status" className="text-sm text-ok">{notice.text}</span> : null}
      </div>
    );
  }
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateClientAction(values);
          if (r.ok) {
            setNotice({ tone: "ok", text: t.client.profileSaved });
            setErrors({});
            setOpen(false);
            router.refresh();
          } else {
            setErrors(r.fieldErrors ?? {});
            setNotice({ tone: "danger", text: t.errors[r.code] ?? r.message });
          }
        });
      }}
    >
      <Field label={t.client.fullName} htmlFor="p-name" error={errors.fullName?.[0]}>
        <input id="p-name" value={values.fullName} onChange={set("fullName")} className={inputClass} />
      </Field>
      <Field label={t.client.phone} htmlFor="p-phone" error={errors.phone?.[0]}>
        <input id="p-phone" dir="ltr" value={values.phone} onChange={set("phone")} className={cn(inputClass, "tabular rtl:text-end")} />
      </Field>
      <Field label={t.client.email} htmlFor="p-email" error={errors.email?.[0]}>
        <input id="p-email" dir="ltr" value={values.email} onChange={set("email")} className={cn(inputClass, "rtl:text-end")} />
      </Field>
      <Field label={t.client.language} htmlFor="p-lang">
        <select id="p-lang" value={values.preferredLanguage} onChange={set("preferredLanguage")} className={inputClass}>
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </Field>
      <Field label={t.client.skinType} htmlFor="p-skin">
        <input id="p-skin" value={values.skinType} onChange={set("skinType")} className={inputClass} />
      </Field>
      <Field label={t.client.skinNotes} htmlFor="p-skinnotes">
        <input id="p-skinnotes" value={values.skinNotes} onChange={set("skinNotes")} className={inputClass} />
      </Field>
      <Field label={t.client.preferences} htmlFor="p-pref" className="sm:col-span-2">
        <textarea id="p-pref" rows={2} value={values.preferences} onChange={set("preferences")} className={cn(inputClass, "py-2")} />
      </Field>
      <Field label={t.client.privateNotes} htmlFor="p-private" hint={t.client.privateHint} className="sm:col-span-2">
        <textarea id="p-private" rows={3} value={values.privateNotes} onChange={set("privateNotes")} className={cn(inputClass, "py-2")} />
      </Field>
      {notice?.tone === "danger" ? <Notice tone="danger" className="sm:col-span-2">{notice.text}</Notice> : null}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass("primary")}>
          {pending ? t.common.saving : t.common.save}
        </button>
        <button type="button" onClick={() => { setValues(initial); setOpen(false); }} className={buttonClass("quiet")}>
          {t.common.cancel}
        </button>
      </div>
    </form>
  );
}

export interface LookValues {
  lookId: string | null;
  clientId: string;
  bookingId: string | null;
  title: string;
  occasion: string;
  lookDate: string; // YYYY-MM-DD
  isTrial: boolean;
  approved: boolean;
  finish: string;
  coverage: string;
  skinPrep: string;
  lipShade: string;
  trialFeedback: string;
  adjustments: string;
  privateNotes: string;
  products: Array<{ area: string; product: string; shade: string; note: string }>;
}

export function LookEditor({
  initial,
  mode,
  trigger,
  bookings,
}: {
  initial: LookValues;
  mode: "update" | "new-version" | "create";
  trigger: string;
  bookings: Array<{ id: string; label: string }>;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof LookValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setV((x) => ({ ...x, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));
  const setProduct = (i: number, k: "area" | "product" | "shade" | "note", value: string) =>
    setV((x) => ({ ...x, products: x.products.map((p, j) => (j === i ? { ...p, [k]: value } : p)) }));
  const idp = `${mode}-${initial.lookId ?? "new"}`;

  if (!open) {
    return (
      <button type="button" onClick={() => { setV(initial); setOpen(true); }} className={buttonClass(mode === "create" ? "primary" : "secondary", "sm")}>
        {trigger}
      </button>
    );
  }

  return (
    <form
      className="mt-3 w-full rounded-xl border border-plum/25 bg-plum-soft/30 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const payload = {
            ...v,
            lookId: v.lookId,
            bookingId: v.bookingId || null,
            lookDate: cairoToUtc(v.lookDate, 12 * 60).toISOString(),
            products: v.products.filter((p) => p.product.trim()).map((p) => ({ ...p, area: p.area as (typeof AREAS)[number] })),
          };
          const r = await saveLookAction(payload, mode);
          if (r.ok) {
            setOpen(false);
            router.refresh();
          } else setError(t.errors[r.code] ?? r.message);
        });
      }}
    >
      <p className="mb-3 font-semibold text-ink">{trigger}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t.looks.title} htmlFor={`${idp}-title`} className="sm:col-span-2">
          <input id={`${idp}-title`} value={v.title} onChange={set("title")} className={inputClass} required minLength={2} />
        </Field>
        <Field label={t.looks.date} htmlFor={`${idp}-date`}>
          <input id={`${idp}-date`} type="date" value={v.lookDate} onChange={set("lookDate")} className={cn(inputClass, "tabular")} required />
        </Field>
        <Field label={t.looks.occasion} htmlFor={`${idp}-occ`}>
          <input id={`${idp}-occ`} value={v.occasion} onChange={set("occasion")} className={inputClass} />
        </Field>
        <Field label={t.looks.finish} htmlFor={`${idp}-finish`}>
          <input id={`${idp}-finish`} value={v.finish} onChange={set("finish")} className={inputClass} />
        </Field>
        <Field label={t.looks.coverage} htmlFor={`${idp}-cov`}>
          <input id={`${idp}-cov`} value={v.coverage} onChange={set("coverage")} className={inputClass} />
        </Field>
        <Field label={t.looks.lipShade} htmlFor={`${idp}-lip`} className="sm:col-span-2">
          <input id={`${idp}-lip`} value={v.lipShade} onChange={set("lipShade")} className={inputClass} />
        </Field>
        <Field label={t.looks.linkedBooking} htmlFor={`${idp}-bk`}>
          <select id={`${idp}-bk`} value={v.bookingId ?? ""} onChange={set("bookingId")} className={inputClass}>
            <option value="">—</option>
            {bookings.map((b) => (
              <option key={b.id} value={b.id}>{b.label}</option>
            ))}
          </select>
        </Field>
        <Field label={t.looks.skinPrep} htmlFor={`${idp}-prep`} className="sm:col-span-3">
          <input id={`${idp}-prep`} value={v.skinPrep} onChange={set("skinPrep")} className={inputClass} />
        </Field>
        <div className="flex flex-wrap gap-4 sm:col-span-3">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={v.isTrial} onChange={set("isTrial")} className="size-5" />{t.looks.trial}</label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={v.approved} onChange={set("approved")} className="size-5" />{t.looks.approved}</label>
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-semibold text-ink">{t.looks.products}</legend>
        <div className="flex flex-col gap-2">
          {v.products.map((p, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-lg bg-field p-2 sm:grid-cols-[8rem_1fr_1fr_1fr_auto]">
              <select aria-label={t.looks.area} value={p.area} onChange={(e) => setProduct(i, "area", e.target.value)} className={inputClass}>
                {AREAS.map((a) => (
                  <option key={a} value={a}>{t.lookAreas[a as keyof Dictionary["lookAreas"]]}</option>
                ))}
              </select>
              <input aria-label={t.looks.product} placeholder={t.looks.product} value={p.product} onChange={(e) => setProduct(i, "product", e.target.value)} className={inputClass} />
              <input aria-label={t.looks.shade} placeholder={t.looks.shade} value={p.shade} onChange={(e) => setProduct(i, "shade", e.target.value)} className={inputClass} />
              <input aria-label={t.looks.note} placeholder={t.looks.note} value={p.note} onChange={(e) => setProduct(i, "note", e.target.value)} className={inputClass} />
              <button type="button" onClick={() => setV((x) => ({ ...x, products: x.products.filter((_, j) => j !== i) }))} className="grid min-h-11 place-items-center rounded-lg px-3 text-muted hover:bg-danger-soft hover:text-danger" aria-label={`${t.common.remove} ${p.product}`}>
                ✕
              </button>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setV((x) => ({ ...x, products: [...x.products, { area: "LIPS", product: "", shade: "", note: "" }] }))} className={buttonClass("ghost", "sm", "mt-2")}>
          + {t.looks.addProduct}
        </button>
      </fieldset>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label={t.looks.trialFeedback} htmlFor={`${idp}-fb`}>
          <textarea id={`${idp}-fb`} rows={2} value={v.trialFeedback} onChange={set("trialFeedback")} className={cn(inputClass, "py-2")} />
        </Field>
        <Field label={t.looks.adjustments} htmlFor={`${idp}-adj`}>
          <textarea id={`${idp}-adj`} rows={2} value={v.adjustments} onChange={set("adjustments")} className={cn(inputClass, "py-2")} />
        </Field>
        <Field label={t.looks.privateNotes} htmlFor={`${idp}-pn`} hint={t.client.privateHint} className="sm:col-span-2">
          <textarea id={`${idp}-pn`} rows={2} value={v.privateNotes} onChange={set("privateNotes")} className={cn(inputClass, "py-2")} />
        </Field>
      </div>
      {error ? <Notice tone="danger" className="mt-3">{error}</Notice> : null}
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={pending} className={buttonClass("primary")}>{pending ? t.common.saving : t.common.save}</button>
        <button type="button" onClick={() => setOpen(false)} className={buttonClass("quiet")}>{t.common.cancel}</button>
      </div>
    </form>
  );
}
