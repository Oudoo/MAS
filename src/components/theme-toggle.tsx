"use client";

import { useI18n } from "@/components/i18n-provider";
import { Icon } from "@/components/icons";
import { cn } from "@/lib/cn";

export const THEME_COOKIE = "theme";

/**
 * Day/night switch. Flips the effective theme (explicit choice, else the
 * device preference), applies it immediately and remembers it in a cookie so
 * the server renders the same theme on the next request (no flash).
 * CSS shows a moon in day mode and a sun in night mode.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useI18n();

  function toggle() {
    const root = document.documentElement;
    const effective = root.dataset.theme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = effective === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={t.common.themeToggle}
      title={t.common.themeToggle}
      data-testid="theme-toggle"
      className={cn(
        "inline-grid size-10 shrink-0 place-items-center rounded-full border border-line-strong text-ink-2 transition-colors hover:border-plum hover:text-plum",
        className,
      )}
    >
      <Icon name="moon" className="theme-icon-moon" width={18} height={18} />
      <Icon name="sun" className="theme-icon-sun" width={18} height={18} />
    </button>
  );
}
