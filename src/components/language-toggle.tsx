import { setLanguage } from "@/app/actions/language";
import type { Lang } from "@/lib/time";
import { getDictionary } from "@/lib/i18n";
import { cn } from "@/lib/cn";

export function LanguageToggle({ lang, className }: { lang: Lang; className?: string }) {
  const t = getDictionary(lang);
  const target = lang === "ar" ? "en" : "ar";
  return (
    <form action={setLanguage} className={className}>
      <input type="hidden" name="lang" value={target} />
      <button
        type="submit"
        lang={target}
        aria-label={t.common.switchToLabel}
        className={cn(
          "inline-flex min-h-10 items-center rounded-full border border-line-strong px-3.5 text-sm font-medium text-ink-2",
          "transition-colors hover:border-plum hover:text-plum",
        )}
      >
        {t.common.switchTo}
      </button>
    </form>
  );
}
