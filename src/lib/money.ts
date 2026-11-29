import type { Lang } from "./time";

/** All money is integer minor units (piastres). 1 EGP = 100 minor units. */
export const MINOR_PER_EGP = 100;

export function egp(amount: number): number {
  return Math.round(amount * MINOR_PER_EGP);
}

export function formatAmount(minor: number): string {
  const whole = minor % MINOR_PER_EGP === 0;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(minor / MINOR_PER_EGP);
}

/** "EGP 8,000" in English, "8,000 ج.م" in Arabic (Latin digits for legibility). */
export function formatMoney(minor: number, lang: Lang): string {
  const sign = minor < 0 ? "−" : "";
  const value = formatAmount(Math.abs(minor));
  return lang === "ar" ? `${sign}${value} ج.م` : `${sign}EGP ${value}`;
}

/**
 * Parses user input such as "8,000", "8000.5" or "٨٠٠٠" into minor units.
 * Returns null for anything that is not a positive amount with at most 2 decimals.
 */
export function parseMoneyInput(input: string): number | null {
  const normalised = toLatinDigits(input).replace(/[,\s٬]/g, "").replace("٫", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalised)) return null;
  const [whole = "0", frac = ""] = normalised.split(".");
  const minor = Number(whole) * MINOR_PER_EGP + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor) || minor <= 0) return null;
  return minor;
}

export function toLatinDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function percentOf(minor: number, percent: number): number {
  // Round up to the next whole pound so deposits are easy to transfer.
  return Math.ceil((minor * percent) / 100 / MINOR_PER_EGP) * MINOR_PER_EGP;
}
