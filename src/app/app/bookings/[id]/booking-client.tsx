"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Field, Money, Notice, buttonClass, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Dictionary } from "@/lib/i18n";
import { formatAmount } from "@/lib/money";
import { cairoDateKey, cairoParts, formatDateKey, formatTime, type Lang } from "@/lib/time";
import {
  type ActionResult,
  addExpenseAction,
  cancelBookingAction,
  completeBookingAction,
  confirmBookingAction,
  createBridalPlanAction,
  recordPaymentAction,
  recordRefundAction,
  removeExpenseAction,
  rescheduleBookingAction,
  rescheduleOptionsAction,
  saveInternalNotesAction,
  setAgreedPriceAction,
  startBookingAction,
} from "@/server/actions/owner";

type Slot = { start: string; end: string; available: boolean; conflicts: Array<{ code: string; withReference?: string; withLabel?: string; withStart?: string; withEnd?: string }> };

export function errorText(t: Dictionary, r: Extract<ActionResult<unknown>, { ok: false }>): string {
  return t.errors[r.code] ?? r.message;
}

function useRunner() {
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "danger"; text: string } | null>(null);
  const router = useRouter();
  function run<T>(fn: () => Promise<ActionResult<T>>, ok: string, onDone?: (r: ActionResult<T>) => void) {
    setNotice(null);
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        setNotice({ tone: "ok", text: ok });
        router.refresh();
      }
      onDone?.(result);
    });
  }
  return { pending, notice, setNotice, run };
}

const METHODS = ["INSTAPAY", "CASH", "BANK_TRANSFER", "WALLET", "CARD"] as const;

function MethodSelect({ id, value, onChange, t }: { id: string; value: string; onChange: (v: string) => void; t: Dictionary }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
      {METHODS.map((m) => (
        <option key={m} value={m}>
          {t.methods[m]}
        </option>
      ))}
    </select>
  );
}

function MoneyInput({ id, value, onChange, lang, invalid }: { id: string; value: string; onChange: (v: string) => void; lang: Lang; invalid?: boolean }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-sm text-muted">{lang === "ar" ? "ج.م" : "EGP"}</span>
      <input
        id={id}
        inputMode="decimal"
        dir="ltr"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || undefined}
        className={cn(inputClass, "tabular ps-12 text-start rtl:text-end")}
      />
    </div>
  );
}

// ───────────── Lifecycle actions ─────────────

export function BookingActions({
  booking,
  conflicts,
  alternatives,
}: {
  booking: {
    id: string;
    status: "PENDING" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
    startsAt: string;
    quotedTotalMinor: number;
    agreedPriceMinor: number | null;
    depositRequiredMinor: number;
    depositPaidMinor: number;
    supportsParty: boolean;
    partySize: number;
    bridalEventId: string | null;
  };
  conflicts: Slot["conflicts"];
  alternatives: Slot[];
}) {
  const { lang, t } = useI18n();
  const { pending, notice, setNotice, run } = useRunner();
  const router = useRouter();
  const [agreed, setAgreed] = useState(formatAmount(booking.agreedPriceMinor ?? booking.quotedTotalMinor).replace(/,/g, ""));
  const [withDeposit, setWithDeposit] = useState(booking.depositPaidMinor === 0);
  const [deposit, setDeposit] = useState(formatAmount(booking.depositRequiredMinor || Math.ceil((booking.quotedTotalMinor * 0.25) / 100) * 100).replace(/,/g, ""));
  const [method, setMethod] = useState("INSTAPAY");
  const [reference, setReference] = useState("");
  const [conflictInfo, setConflictInfo] = useState<{ conflicts: Slot["conflicts"]; alternatives: Slot[] } | null>(
    conflicts.length ? { conflicts, alternatives } : null,
  );
  const [panel, setPanel] = useState<"reschedule" | "cancel" | null>(null);
  const [reason, setReason] = useState("");
  const [rDate, setRDate] = useState(cairoDateKey(new Date(booking.startsAt)));
  const [options, setOptions] = useState<Slot[] | null>(null);
  const [rStart, setRStart] = useState("");
  const active = booking.status === "PENDING" || booking.status === "CONFIRMED";

  function loadOptions(dateKey: string) {
    setRDate(dateKey);
    setOptions(null);
    setRStart("");
    run(() => rescheduleOptionsAction(booking.id, dateKey), "", (r) => {
      setNotice(null);
      if (r.ok) setOptions(r.data as Slot[]);
    });
  }

  function confirm() {
    run(
      () => confirmBookingAction({ bookingId: booking.id, agreedPrice: agreed, recordDeposit: withDeposit, depositAmount: deposit, depositMethod: method, depositReference: reference }),
      t.booking.confirmed,
      (r) => {
        if (!r.ok) {
          setNotice({ tone: "danger", text: errorText(t, r) });
          if (r.code === "SLOT_CONFLICT") {
            setConflictInfo({ conflicts: (r.details?.conflicts as Slot["conflicts"]) ?? [], alternatives: (r.details?.alternatives as Slot[]) ?? [] });
          }
        } else setConflictInfo(null);
      },
    );
  }

  function moveTo(start: string) {
    run(() => rescheduleBookingAction(booking.id, start), t.booking.rescheduled, (r) => {
      if (!r.ok) setNotice({ tone: "danger", text: errorText(t, r) });
      else {
        setConflictInfo(null);
        setPanel(null);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && notice.text ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      {conflictInfo ? (
        <div className="rounded-xl border border-danger/30 bg-danger-soft/60 p-3.5" role="alert" data-testid="conflict-panel">
          <p className="text-sm font-semibold text-danger">{t.booking.slotConflict}</p>
          <ul className="mt-1.5 space-y-1 text-sm text-ink">
            {conflictInfo.conflicts.map((c, i) => (
              <li key={i}>
                • {t.conflicts[c.code as keyof Dictionary["conflicts"]] ?? c.code}
                {c.withReference ? (
                  <>
                    {" "}— <bdi className="font-mono text-xs">{c.withReference}</bdi>
                  </>
                ) : null}
                {c.withStart && c.withEnd ? (
                  <span className="text-ink-2">
                    {" "}(<bdi className="tabular">{formatTime(new Date(c.withStart), lang)}–{formatTime(new Date(c.withEnd), lang)}</bdi>)
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {conflictInfo.alternatives.length ? (
            <>
              <p className="mt-3 text-xs font-semibold text-ink-2">{t.booking.alternatives}</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {conflictInfo.alternatives.map((a) => (
                  <li key={a.start}>
                    <button type="button" disabled={pending} onClick={() => moveTo(a.start)} className={buttonClass("secondary", "sm")} data-testid="alternative-slot">
                      {formatDateKey(cairoDateKey(new Date(a.start)), lang)} · <bdi className="tabular">{formatTime(new Date(a.start), lang)}</bdi>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}

      {booking.status === "PENDING" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            confirm();
          }}
          className="rounded-xl border border-plum/25 bg-plum-soft/40 p-4"
          aria-labelledby="confirm-title"
        >
          <h3 id="confirm-title" className="mb-3 font-semibold text-ink">{t.booking.confirmTitle}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.booking.agreedPrice} htmlFor="agreed">
              <MoneyInput id="agreed" value={agreed} onChange={setAgreed} lang={lang} />
            </Field>
            <label className="flex min-h-11 items-center gap-2 self-end text-sm font-semibold text-ink">
              <input type="checkbox" checked={withDeposit} onChange={(e) => setWithDeposit(e.target.checked)} className="size-5" />
              {t.booking.recordDeposit}
            </label>
            {withDeposit ? (
              <>
                <Field label={t.booking.depositAmount} htmlFor="deposit">
                  <MoneyInput id="deposit" value={deposit} onChange={setDeposit} lang={lang} />
                </Field>
                <Field label={t.booking.method} htmlFor="method">
                  <MethodSelect id="method" value={method} onChange={setMethod} t={t} />
                </Field>
                <Field label={`${t.booking.reference_} (${t.common.optional})`} htmlFor="reference" hint={t.booking.referenceHint} className="sm:col-span-2">
                  <input id="reference" dir="ltr" value={reference} onChange={(e) => setReference(e.target.value)} className={cn(inputClass, "rtl:text-end")} />
                </Field>
              </>
            ) : null}
          </div>
          <button type="submit" disabled={pending} className={buttonClass("primary", "md", "mt-4 w-full sm:w-auto")}>
            {pending ? t.common.saving : t.booking.confirmSubmit}
          </button>
        </form>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {booking.status === "CONFIRMED" ? (
          <button type="button" disabled={pending} onClick={() => run(() => startBookingAction(booking.id), t.booking.started, (r) => !r.ok && setNotice({ tone: "danger", text: errorText(t, r) }))} className={buttonClass("secondary", "sm")}>
            {t.booking.start}
          </button>
        ) : null}
        {booking.status === "CONFIRMED" || booking.status === "IN_PROGRESS" ? (
          <button type="button" disabled={pending} onClick={() => run(() => completeBookingAction(booking.id), t.booking.completed, (r) => !r.ok && setNotice({ tone: "danger", text: errorText(t, r) }))} className={buttonClass(booking.status === "IN_PROGRESS" ? "primary" : "secondary", "sm")}>
            {t.booking.complete}
          </button>
        ) : null}
        {active ? (
          <button
            type="button"
            aria-expanded={panel === "reschedule"}
            onClick={() => {
              setPanel(panel === "reschedule" ? null : "reschedule");
              if (panel !== "reschedule") loadOptions(rDate);
            }}
            className={buttonClass("secondary", "sm")}
          >
            {t.booking.reschedule}
          </button>
        ) : null}
        {active ? (
          <button type="button" aria-expanded={panel === "cancel"} onClick={() => setPanel(panel === "cancel" ? null : "cancel")} className={buttonClass("danger", "sm")}>
            {t.booking.cancel}
          </button>
        ) : null}
        {booking.supportsParty && booking.partySize > 1 && active ? (
          booking.bridalEventId ? (
            <Link href={`/app/bridal/${booking.bridalEventId}`} className={buttonClass("ghost", "sm")}>
              {t.booking.openParty} →
            </Link>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(() => createBridalPlanAction(booking.id), "", (r) => {
                  if (r.ok) router.push(`/app/bridal/${(r.data as { eventId: string }).eventId}`);
                  else setNotice({ tone: "danger", text: errorText(t, r) });
                })
              }
              className={buttonClass("ghost", "sm")}
            >
              {t.booking.planParty} →
            </button>
          )
        ) : null}
      </div>

      {panel === "reschedule" ? (
        <div className="rounded-xl border border-line-strong bg-paper-2/60 p-4" aria-labelledby="resched-title">
          <h3 id="resched-title" className="mb-3 font-semibold text-ink">{t.booking.rescheduleTitle}</h3>
          <Field label={t.booking.newDate} htmlFor="rdate">
            <input id="rdate" type="date" value={rDate} onChange={(e) => e.target.value && loadOptions(e.target.value)} className={cn(inputClass, "tabular sm:w-56")} />
          </Field>
          <p className="mt-3 mb-1.5 text-sm font-semibold text-ink">{t.booking.pickTime}</p>
          {options === null ? (
            <p className="text-sm text-muted">{t.common.loading}</p>
          ) : (
            <div role="radiogroup" aria-label={t.booking.pickTime} className="flex flex-wrap gap-1.5">
              {options.map((o) => {
                const blockers = o.conflicts.map((c) => t.conflicts[c.code as keyof Dictionary["conflicts"]]).join(", ");
                return (
                  <button
                    key={o.start}
                    type="button"
                    role="radio"
                    aria-checked={rStart === o.start}
                    disabled={!o.available}
                    title={o.available ? undefined : blockers}
                    onClick={() => setRStart(o.start)}
                    className={cn(
                      "tabular min-h-10 rounded-lg border px-2.5 text-sm font-semibold",
                      rStart === o.start ? "border-plum bg-plum text-paper" : o.available ? "border-plum/25 bg-field text-ink hover:border-plum" : "border-line bg-paper-2 text-muted line-through",
                    )}
                  >
                    <bdi>{formatTime(new Date(o.start), lang)}</bdi>
                    {!o.available ? <span className="sr-only"> — {t.booking.unavailable}: {blockers}</span> : null}
                  </button>
                );
              })}
            </div>
          )}
          <button type="button" disabled={!rStart || pending} onClick={() => moveTo(rStart)} className={buttonClass("primary", "md", "mt-4")}>
            {t.booking.rescheduleSubmit}
          </button>
        </div>
      ) : null}

      {panel === "cancel" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => cancelBookingAction(booking.id, reason), t.booking.cancelled, (r) => {
              if (!r.ok) setNotice({ tone: "danger", text: errorText(t, r) });
              else setPanel(null);
            });
          }}
          className="rounded-xl border border-danger/30 bg-danger-soft/40 p-4"
        >
          <h3 className="font-semibold text-ink">{t.booking.cancelTitle}</h3>
          <p className="mt-1 mb-3 text-sm text-ink-2">{t.booking.cancelHint}</p>
          <Field label={t.booking.cancelReason} htmlFor="reason">
            <textarea id="reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className={cn(inputClass, "py-2")} required minLength={3} />
          </Field>
          <button type="submit" disabled={pending || reason.trim().length < 3} className={buttonClass("danger", "md", "mt-3")}>
            {t.booking.cancelSubmit}
          </button>
        </form>
      ) : null}
    </div>
  );
}

// ───────────── Money ─────────────

export interface LedgerRow {
  id: string;
  kind: "DEPOSIT" | "PAYMENT" | "REFUND";
  amountMinor: number;
  method: string;
  reference: string | null;
  note: string | null;
  receivedAt: string;
  refundOfId: string | null;
}

export function FinancePanel({
  bookingId,
  status,
  finance,
  quote,
  payments,
  expenses,
}: {
  bookingId: string;
  status: string;
  finance: { agreedMinor: number; collectedMinor: number; outstandingMinor: number; expensesMinor: number; contributionMinor: number; creditMinor: number; receivedMinor: number; refundedMinor: number; depositPaidMinor: number; state: string };
  quote: { servicePriceMinor: number; guestsPriceMinor: number; travelFeeMinor: number; quotedTotalMinor: number; partySize: number; needsQuote: boolean };
  payments: LedgerRow[];
  expenses: Array<{ id: string; category: string; amountMinor: number; description: string; incurredAt: string }>;
}) {
  const { lang, t } = useI18n();
  const { pending, notice, setNotice, run } = useRunner();
  const [form, setForm] = useState<"payment" | "refund" | "expense" | "price" | null>(null);
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<"DEPOSIT" | "PAYMENT">(finance.depositPaidMinor > 0 || status !== "PENDING" ? "PAYMENT" : "DEPOSIT");
  const [method, setMethod] = useState("INSTAPAY");
  const [reference, setReference] = useState("");
  const [refundOf, setRefundOf] = useState("");
  const [text, setText] = useState("");
  const [category, setCategory] = useState("PRODUCTS");
  const closed = status === "COMPLETED" || status === "CANCELLED";

  function open(next: typeof form) {
    setForm(form === next ? null : next);
    setAmount(next === "payment" ? formatAmount(finance.outstandingMinor).replace(/,/g, "") : next === "price" ? formatAmount(finance.agreedMinor).replace(/,/g, "") : "");
    setReference("");
    setText("");
    setNotice(null);
  }

  const done = (msg: string) => (r: ActionResult<null>) => {
    if (!r.ok) setNotice({ tone: "danger", text: errorText(t, r) });
    else {
      setForm(null);
      setNotice({ tone: "ok", text: msg });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line text-sm" data-testid="finance-summary">
        <Figure term={t.finance.agreed} value={<Money minor={finance.agreedMinor} lang={lang} />} />
        <Figure term={t.finance.collected} hint={t.finance.collectedHint} value={<Money minor={finance.collectedMinor} lang={lang} />} tone="text-ok" testId="fin-collected" />
        <Figure term={t.finance.outstanding} hint={t.finance.outstandingHint} value={<Money minor={finance.outstandingMinor} lang={lang} />} tone={finance.outstandingMinor > 0 ? "text-danger" : "text-ink"} testId="fin-outstanding" />
        <Figure term={t.finance.expenses} value={<Money minor={finance.expensesMinor} lang={lang} />} testId="fin-expenses" />
        <Figure term={t.finance.contribution} hint={t.finance.contributionHint} value={<Money minor={finance.contributionMinor} lang={lang} />} tone="text-plum" wide testId="fin-contribution" />
        {finance.creditMinor > 0 ? <Figure term={t.finance.credit} value={<Money minor={finance.creditMinor} lang={lang} />} tone="text-info" wide /> : null}
      </dl>

      <details className="rounded-xl border border-line bg-field p-3 text-sm">
        <summary className="cursor-pointer font-semibold text-ink">{t.finance.quoteLines}</summary>
        <div className="mt-2 space-y-1 text-ink-2">
          <Line label={t.book.basePrice} minor={quote.servicePriceMinor} lang={lang} />
          {quote.guestsPriceMinor > 0 ? <Line label={t.book.guests(quote.partySize - 1)} minor={quote.guestsPriceMinor} lang={lang} /> : null}
          {quote.travelFeeMinor > 0 ? <Line label={t.book.travelFee} minor={quote.travelFeeMinor} lang={lang} /> : null}
          <div className="flex justify-between border-t border-line pt-1 font-semibold text-ink">
            <span>{t.finance.quoted}</span>
            <Money minor={quote.quotedTotalMinor} lang={lang} />
          </div>
          {quote.needsQuote ? <p className="text-xs text-warn">{t.book.quoteNote}</p> : null}
        </div>
      </details>

      {notice && notice.text ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <div className="flex flex-wrap gap-2">
        {status !== "CANCELLED" && finance.outstandingMinor > 0 ? (
          <button type="button" aria-expanded={form === "payment"} onClick={() => open("payment")} className={buttonClass("primary", "sm")}>
            {t.finance.addPayment}
          </button>
        ) : null}
        {finance.collectedMinor > 0 ? (
          <button type="button" aria-expanded={form === "refund"} onClick={() => open("refund")} className={buttonClass("secondary", "sm")}>
            {t.finance.refund}
          </button>
        ) : null}
        <button type="button" aria-expanded={form === "expense"} onClick={() => open("expense")} className={buttonClass("secondary", "sm")}>
          {t.finance.addExpense}
        </button>
        {!closed ? (
          <button type="button" aria-expanded={form === "price"} onClick={() => open("price")} className={buttonClass("quiet", "sm")}>
            {t.finance.editPrice}
          </button>
        ) : null}
      </div>

      {form === "payment" ? (
        <form
          className="grid gap-3 rounded-xl border border-line-strong bg-paper-2/60 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => recordPaymentAction({ bookingId, kind, amount, method, reference }), t.finance.paymentRecorded, done(t.finance.paymentRecorded));
          }}
        >
          <Field label={t.finance.paymentKind} htmlFor="pkind">
            <select id="pkind" value={kind} onChange={(e) => setKind(e.target.value as "DEPOSIT" | "PAYMENT")} className={inputClass}>
              {finance.depositPaidMinor === 0 ? <option value="DEPOSIT">{t.paymentKinds.DEPOSIT}</option> : null}
              {status !== "PENDING" ? <option value="PAYMENT">{t.paymentKinds.PAYMENT}</option> : null}
            </select>
          </Field>
          <Field label={t.finance.amount} htmlFor="pamount">
            <MoneyInput id="pamount" value={amount} onChange={setAmount} lang={lang} />
          </Field>
          <Field label={t.booking.method} htmlFor="pmethod">
            <MethodSelect id="pmethod" value={method} onChange={setMethod} t={t} />
          </Field>
          <Field label={`${t.booking.reference_} (${t.common.optional})`} htmlFor="pref">
            <input id="pref" dir="ltr" value={reference} onChange={(e) => setReference(e.target.value)} className={cn(inputClass, "rtl:text-end")} />
          </Field>
          <button type="submit" disabled={pending} className={buttonClass("primary", "md", "sm:col-span-2 sm:justify-self-start")}>
            {t.finance.recordSubmit}
          </button>
        </form>
      ) : null}

      {form === "refund" ? (
        <form
          className="grid gap-3 rounded-xl border border-line-strong bg-paper-2/60 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => recordRefundAction({ bookingId, amount, method, refundOfId: refundOf, reason: text }), t.finance.refundRecorded, done(t.finance.refundRecorded));
          }}
        >
          <Field label={t.finance.refundOf} htmlFor="rof">
            <select id="rof" value={refundOf} onChange={(e) => setRefundOf(e.target.value)} className={inputClass}>
              <option value="">—</option>
              {payments
                .filter((p) => p.kind !== "REFUND")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {t.paymentKinds[p.kind]} · {formatAmount(p.amountMinor)} · {t.methods[p.method as keyof Dictionary["methods"]]}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={t.finance.amount} htmlFor="ramount">
            <MoneyInput id="ramount" value={amount} onChange={setAmount} lang={lang} />
          </Field>
          <Field label={t.booking.method} htmlFor="rmethod">
            <MethodSelect id="rmethod" value={method} onChange={setMethod} t={t} />
          </Field>
          <Field label={t.finance.refundReason} htmlFor="rreason">
            <input id="rreason" value={text} onChange={(e) => setText(e.target.value)} className={inputClass} required minLength={3} />
          </Field>
          <button type="submit" disabled={pending} className={buttonClass("primary", "md", "sm:col-span-2 sm:justify-self-start")}>
            {t.finance.recordSubmit}
          </button>
        </form>
      ) : null}

      {form === "expense" ? (
        <form
          className="grid gap-3 rounded-xl border border-line-strong bg-paper-2/60 p-4 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addExpenseAction({ bookingId, category, amount, description: text }), t.finance.expenseAdded, done(t.finance.expenseAdded));
          }}
        >
          <Field label={t.finance.category} htmlFor="ecat">
            <select id="ecat" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
              {(Object.keys(t.expenseCategories) as Array<keyof Dictionary["expenseCategories"]>).map((c) => (
                <option key={c} value={c}>
                  {t.expenseCategories[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t.finance.amount} htmlFor="eamount">
            <MoneyInput id="eamount" value={amount} onChange={setAmount} lang={lang} />
          </Field>
          <Field label={t.finance.description} htmlFor="edesc" className="sm:col-span-2">
            <input id="edesc" value={text} onChange={(e) => setText(e.target.value)} className={inputClass} required minLength={2} />
          </Field>
          <button type="submit" disabled={pending} className={buttonClass("primary", "md", "sm:col-span-2 sm:justify-self-start")}>
            {t.common.add}
          </button>
        </form>
      ) : null}

      {form === "price" ? (
        <form
          className="flex flex-wrap items-end gap-3 rounded-xl border border-line-strong bg-paper-2/60 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => setAgreedPriceAction(bookingId, amount), t.finance.priceSaved, done(t.finance.priceSaved));
          }}
        >
          <Field label={t.booking.agreedPrice} htmlFor="price" className="min-w-48 flex-1">
            <MoneyInput id="price" value={amount} onChange={setAmount} lang={lang} />
          </Field>
          <button type="submit" disabled={pending} className={buttonClass("primary")}>
            {t.common.save}
          </button>
        </form>
      ) : null}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">{t.finance.ledger}</h3>
        {payments.length ? (
          <ul className="divide-y divide-line rounded-xl border border-line bg-field text-sm" data-testid="ledger">
            {payments.map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0">
                  <span className={cn("font-semibold", p.kind === "REFUND" ? "text-danger" : "text-ink")}>{t.paymentKinds[p.kind]}</span>
                  <span className="text-ink-2"> · {t.methods[p.method as keyof Dictionary["methods"]]}</span>
                  <span className="block text-xs text-muted">
                    {formatDateKey(cairoParts(new Date(p.receivedAt)).dateKey, lang)}
                    {p.reference ? (
                      <>
                        {" · "}
                        <bdi className="font-mono">{p.reference}</bdi>
                      </>
                    ) : null}
                  </span>
                  {p.note ? <span className="block text-xs text-ink-2"><bdi>{p.note}</bdi></span> : null}
                </span>
                <span className={cn("tabular font-semibold", p.kind === "REFUND" ? "text-danger" : "text-ok")}>
                  {p.kind === "REFUND" ? "− " : "+ "}
                  <Money minor={p.amountMinor} lang={lang} />
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t.finance.noPayments}</p>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-ink">{t.finance.expenses}</h3>
        {expenses.length ? (
          <ul className="divide-y divide-line rounded-xl border border-line bg-field text-sm">
            {expenses.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <span className="min-w-0">
                  <span className="font-medium text-ink"><bdi>{x.description}</bdi></span>
                  <span className="block text-xs text-muted">{t.expenseCategories[x.category as keyof Dictionary["expenseCategories"]]}</span>
                </span>
                <span className="flex items-center gap-2">
                  <Money minor={x.amountMinor} lang={lang} className="font-semibold text-ink" />
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => run(() => removeExpenseAction(x.id), t.finance.expenseRemoved, done(t.finance.expenseRemoved))}
                    className="grid size-8 place-items-center rounded-full text-muted hover:bg-danger-soft hover:text-danger"
                    aria-label={`${t.common.remove}: ${x.description}`}
                  >
                    ✕
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">{t.finance.noExpenses}</p>
        )}
      </div>
    </div>
  );
}

function Figure({ term, value, hint, tone = "text-ink", wide, testId }: { term: string; value: React.ReactNode; hint?: string; tone?: string; wide?: boolean; testId?: string }) {
  return (
    <div className={cn("bg-field p-3", wide && "col-span-2")} data-testid={testId}>
      <dt className="text-xs font-semibold text-muted">{term}</dt>
      <dd className={cn("mt-0.5 text-lg font-semibold", tone)}>{value}</dd>
      {hint ? <p className="text-[0.7rem] text-muted">{hint}</p> : null}
    </div>
  );
}

function Line({ label, minor, lang }: { label: string; minor: number; lang: Lang }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <Money minor={minor} lang={lang} />
    </div>
  );
}

export function NotesForm({ bookingId, initial }: { bookingId: string; initial: string }) {
  const { t } = useI18n();
  const { pending, notice, setNotice, run } = useRunner();
  const [notes, setNotes] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveInternalNotesAction(bookingId, notes), t.common.saved, (r) => !r.ok && setNotice({ tone: "danger", text: errorText(t, r) }));
      }}
      className="flex flex-col gap-2"
    >
      <label htmlFor="inotes" className="sr-only">{t.booking.internalNotes}</label>
      <textarea id="inotes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={cn(inputClass, "py-2")} />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass("secondary", "sm")}>
          {pending ? t.common.saving : t.common.save}
        </button>
        {notice ? <span role="status" className={cn("text-sm", notice.tone === "ok" ? "text-ok" : "text-danger")}>{notice.text}</span> : null}
      </div>
    </form>
  );
}
