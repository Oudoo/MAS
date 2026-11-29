import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import type { Lang } from "@/lib/time";
import type { Dictionary } from "@/lib/i18n";

/** Isolates left-to-right fragments (numbers, phones, references) inside Arabic text. */
export function Ltr({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <bdi dir="ltr" className={cn("tabular", className)}>
      {children}
    </bdi>
  );
}

export function Money({ minor, lang, className }: { minor: number; lang: Lang; className?: string }) {
  return <bdi className={cn("tabular whitespace-nowrap", className)}>{formatMoney(minor, lang)}</bdi>;
}

export function Phone({ e164, className }: { e164: string; className?: string }) {
  return (
    <Ltr className={cn("whitespace-nowrap", className)}>
      <a href={`tel:${e164}`} className="underline decoration-line-strong underline-offset-4 hover:decoration-plum">
        {formatPhone(e164)}
      </a>
    </Ltr>
  );
}

export function Ref({ value, className }: { value: string; className?: string }) {
  return <Ltr className={cn("font-mono text-[0.85em] tracking-tight", className)}>{value}</Ltr>;
}

const STATUS_STYLES: Record<string, string> = {
  PENDING: "bg-warn-soft text-warn border-warn/25",
  CONFIRMED: "bg-plum-soft text-plum border-plum/25",
  IN_PROGRESS: "bg-info-soft text-info border-info/25",
  COMPLETED: "bg-ok-soft text-ok border-ok/25",
  CANCELLED: "bg-paper-2 text-muted border-line-strong line-through decoration-1",
};

const STATUS_DOT: Record<string, string> = {
  PENDING: "bg-warn",
  CONFIRMED: "bg-plum",
  IN_PROGRESS: "bg-info",
  COMPLETED: "bg-ok",
  CANCELLED: "bg-muted",
};

export function StatusChip({ status, t, className }: { status: string; t: Dictionary; className?: string }) {
  const label = t.status[status as keyof Dictionary["status"]] ?? status;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        STATUS_STYLES[status],
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full", STATUS_DOT[status])} />
      {label}
    </span>
  );
}

const PAYMENT_STYLES: Record<string, string> = {
  UNPAID: "text-danger",
  DEPOSIT_PAID: "text-warn",
  PARTIALLY_PAID: "text-warn",
  PAID: "text-ok",
  REFUNDED: "text-muted",
  CREDIT_DUE: "text-info",
};

export function PaymentStateText({ state, t }: { state: string; t: Dictionary }) {
  return (
    <span className={cn("text-xs font-semibold", PAYMENT_STYLES[state])}>
      {t.paymentState[state as keyof Dictionary["paymentState"]] ?? state}
    </span>
  );
}

export function Card({ className, children, ...rest }: ComponentProps<"section">) {
  return (
    <section className={cn("rounded-[var(--radius-card)] border border-line bg-card shadow-[var(--shadow-card)]", className)} {...rest}>
      {children}
    </section>
  );
}

export function CardHeader({ title, action, hint, id }: { title: ReactNode; action?: ReactNode; hint?: ReactNode; id?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <h2 id={id} className="text-[0.95rem] font-semibold text-ink">
          {title}
        </h2>
        {hint ? <p className="mt-0.5 text-sm text-muted">{hint}</p> : null}
      </div>
      {action}
    </div>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "quiet";
type ButtonSize = "sm" | "md" | "lg";

export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", extra?: string): string {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55",
    size === "sm" && "min-h-9 px-3.5 text-sm",
    size === "md" && "min-h-11 px-5 text-sm",
    size === "lg" && "min-h-12 px-6 text-base",
    variant === "primary" && "bg-plum text-paper hover:bg-plum-ink",
    variant === "secondary" && "border border-line-strong bg-card text-ink hover:border-plum hover:text-plum",
    variant === "ghost" && "text-plum hover:bg-plum-soft",
    variant === "quiet" && "text-ink-2 hover:bg-paper-2",
    variant === "danger" && "border border-danger/30 bg-card text-danger hover:bg-danger-soft",
    extra,
  );
}

export function ButtonLink({
  href,
  variant,
  size,
  className,
  children,
  ...rest
}: { href: string; variant?: ButtonVariant; size?: ButtonSize } & Omit<ComponentProps<typeof Link>, "href">) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </Link>
  );
}

export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("px-4 py-6 text-center text-sm text-muted sm:px-5", className)}>{children}</p>;
}

export function DemoBadge({ label, className }: { label: string; className?: string }) {
  return (
    <span data-demo-marker className={cn("inline-flex items-center rounded-full border border-brass/50 bg-brass-soft px-2 py-0.5 text-[0.7rem] font-semibold text-brass-ink", className)}>
      {label}
    </span>
  );
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  className?: string;
}) {
  const hintId = hint ? `${htmlFor}-hint` : undefined;
  const errorId = error ? `${htmlFor}-error` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={hintId} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-semibold text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Input styling without a width, for fixed-width controls. */
export const inputBaseClass =
  "min-h-11 rounded-xl border border-field-line bg-field px-3 text-[0.95rem] text-ink placeholder:text-muted/70 focus:border-plum focus:outline-none focus-visible:outline-2 focus-visible:outline-plum disabled:bg-paper-2 disabled:text-muted aria-[invalid=true]:border-danger";

export const inputClass = `${inputBaseClass} w-full`;

export function Notice({ tone = "info", children, className }: { tone?: "info" | "ok" | "warn" | "danger"; children: ReactNode; className?: string }) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "rounded-xl border px-3.5 py-2.5 text-sm",
        tone === "info" && "border-info/25 bg-info-soft text-info",
        tone === "ok" && "border-ok/25 bg-ok-soft text-ok",
        tone === "warn" && "border-warn/25 bg-warn-soft text-warn",
        tone === "danger" && "border-danger/25 bg-danger-soft text-danger",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Wordmark({ lang, className, compact }: { lang: Lang; className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-baseline gap-2 whitespace-nowrap text-ink", className)}>
      <span className="font-display text-[1.65em] leading-none italic" lang="en">
        Sheko
      </span>
      {compact ? null : (
        <span className="hidden text-[0.62em] font-semibold tracking-[0.18em] text-brass-ink uppercase min-[360px]:inline" lang="en">
          Make-up Artist
        </span>
      )}
      {lang === "ar" && !compact ? <span className="sr-only">شيكو ميك أب آرتست</span> : null}
    </span>
  );
}
