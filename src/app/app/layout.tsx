import type { Metadata } from "next";
import Link from "next/link";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { Icon } from "@/components/icons";
import { DemoBadge, Wordmark } from "@/components/ui";
import { SidebarNav, TabBar } from "@/components/workspace-nav";
import { getI18n } from "@/lib/i18n/server";
import { formatDateKey } from "@/lib/time";
import { signOutAction } from "@/server/actions/owner";
import { requireOwnerPage } from "@/server/auth/session";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: { default: t.meta.workspaceTitle, template: "%s · Sheko" } };
}

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  await requireOwnerPage();
  const { lang, t } = await getI18n();
  const [pendingCount, settings] = await Promise.all([
    db.booking.count({ where: { status: "PENDING" } }),
    db.businessSettings.findUnique({ where: { id: "default" }, select: { demoBaseline: true } }),
  ]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-e border-line bg-card/70 px-3 py-4 lg:flex">
        <Link href="/app/today" className="px-3 pb-4 text-base">
          <Wordmark lang={lang} />
        </Link>
        <nav aria-label={t.nav.workspace}>
          <SidebarNav pendingCount={pendingCount} />
        </nav>
        <div className="mt-auto flex flex-col gap-2 border-t border-line px-3 pt-4 text-sm">
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <DemoBadge label={t.common.demoData} />
            {settings ? <bdi className="tabular">{formatDateKey(settings.demoBaseline, lang)}</bdi> : null}
          </p>
          <Link href="/" className="inline-flex items-center gap-1.5 text-ink-2 hover:text-plum">
            <Icon name="external" width={16} height={16} /> {t.nav.publicSite}
          </Link>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <LanguageToggle lang={lang} />
            </div>
            <form action={signOutAction}>
              <button type="submit" className="min-h-10 rounded-full px-3 text-sm font-medium text-ink-2 hover:bg-paper-2 hover:text-ink">
                {t.common.signOut}
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-line bg-paper/90 px-4 py-2.5 backdrop-blur lg:hidden">
          <Link href="/app/today" className="text-base">
            <Wordmark lang={lang} compact />
          </Link>
          <div className="flex items-center gap-2">
            <DemoBadge label={t.common.demo} />
            <ThemeToggle />
            <LanguageToggle lang={lang} />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[84rem] px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-7 lg:pb-12">
          {children}
        </main>
      </div>
      <TabBar pendingCount={pendingCount} />
    </div>
  );
}
