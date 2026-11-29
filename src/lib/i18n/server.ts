import { cookies } from "next/headers";
import { cache } from "react";
import type { Lang } from "@/lib/time";
import { db } from "@/server/db";
import { LANG_COOKIE, dirFor, getDictionary } from "./index";

async function defaultLanguage(): Promise<Lang> {
  try {
    const settings = await db.businessSettings.findUnique({ where: { id: "default" }, select: { defaultLanguage: true } });
    return settings?.defaultLanguage === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

/** Request-scoped language: the visitor's cookie, else the business default. */
export const getI18n = cache(async () => {
  const value = (await cookies()).get(LANG_COOKIE)?.value;
  const lang: Lang = value === "ar" || value === "en" ? value : await defaultLanguage();
  return { lang, dir: dirFor(lang), t: getDictionary(lang) };
});
