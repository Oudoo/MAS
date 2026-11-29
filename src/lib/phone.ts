import { toLatinDigits } from "./money";

/**
 * Normalises an Egyptian mobile (010/011/012/015) or a full international
 * number to E.164. Returns null when the input cannot be a phone number.
 */
export function normalizePhone(input: string): string | null {
  const raw = toLatinDigits(input).replace(/[\s\-().]/g, "");
  if (/^\+\d{8,15}$/.test(raw)) {
    if (raw.startsWith("+20")) return isEgyptMobileNational(raw.slice(3)) ? raw : null;
    return raw;
  }
  if (/^00\d{8,15}$/.test(raw)) return normalizePhone(`+${raw.slice(2)}`);
  if (/^20\d{10}$/.test(raw)) return normalizePhone(`+${raw}`);
  if (/^0\d{10}$/.test(raw) && isEgyptMobileNational(raw.slice(1))) return `+20${raw.slice(1)}`;
  if (/^1\d{9}$/.test(raw) && isEgyptMobileNational(raw)) return `+20${raw}`;
  return null;
}

function isEgyptMobileNational(national: string): boolean {
  return /^1[0125]\d{8}$/.test(national);
}

/** "+201001234567" → "+20 100 123 4567". Always render inside an LTR-isolated element. */
export function formatPhone(e164: string): string {
  const m = /^\+20(1\d{2})(\d{3})(\d{4})$/.exec(e164);
  if (m) return `+20 ${m[1]} ${m[2]} ${m[3]}`;
  return e164;
}
