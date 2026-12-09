import Link from "next/link";
import type { ReactNode } from "react";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { ButtonLink, Wordmark } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n";
import type { Lang } from "@/lib/time";

export function PublicHeader({ lang, t, showCta = true }: { lang: Lang; t: Dictionary; showCta?: boolean }) {
  return (
    <header className="border-b border-line/80 bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/75">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="rounded-md text-lg" aria-label="Sheko Make-up Artist — home">
          <Wordmark lang={lang} />
        </Link>
        <nav aria-label="Primary" className="hidden items-center gap-6 text-sm font-medium text-ink-2 md:flex">
          <Link href="/#services" className="hover:text-plum">{t.public.nav.services}</Link>
          <Link href="/#areas" className="hover:text-plum">{t.public.nav.areas}</Link>
          <Link href="/#how" className="hover:text-plum">{t.public.nav.how}</Link>
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle lang={lang} />
          {showCta ? (
            <span className="hidden sm:block">
              <ButtonLink href="/book" size="sm">
                {t.public.nav.book}
              </ButtonLink>
            </span>
          ) : null}
        </div>
      </div>
      <p data-demo-marker className="border-t border-brass/25 bg-brass-soft px-4 py-1.5 text-center text-xs text-brass-ink">{t.common.demoNotice}</p>
    </header>
  );
}

export function PublicFooter({ t }: { t: Dictionary }) {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p data-demo-marker>{t.public.footerDemo}</p>
        <Link href="/login" className="font-semibold text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-plum">
          {t.public.nav.owner}
        </Link>
      </div>
    </footer>
  );
}

export function PublicShell({ lang, t, children, showCta }: { lang: Lang; t: Dictionary; children: ReactNode; showCta?: boolean }) {
  return (
    <>
      <PublicHeader lang={lang} t={t} showCta={showCta} />
      <main id="main">{children}</main>
      <PublicFooter t={t} />
    </>
  );
}
