"use client";

import { createContext, useContext } from "react";
import { dictionaries, type Dictionary } from "@/lib/i18n";
import type { Lang } from "@/lib/time";

const I18nContext = createContext<{ lang: Lang; t: Dictionary }>({ lang: "en", t: dictionaries.en });

export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <I18nContext.Provider value={{ lang, t: dictionaries[lang] }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
