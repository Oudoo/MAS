import ar from "./ar";
import en, { type Dictionary } from "./en";
import type { Lang } from "@/lib/time";

export const dictionaries: Record<Lang, Dictionary> = { en, ar };
export type { Dictionary };

export function getDictionary(lang: Lang): Dictionary {
  return dictionaries[lang];
}

export function dirFor(lang: Lang): "ltr" | "rtl" {
  return lang === "ar" ? "rtl" : "ltr";
}

export const LANG_COOKIE = "lang";
