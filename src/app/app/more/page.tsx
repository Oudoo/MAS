import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { signOutAction } from "@/server/actions/owner";
import { requireOwnerPage } from "@/server/auth/session";

export default async function MorePage() {
  await requireOwnerPage("/app/more");
  const { lang, t } = await getI18n();
  const items: Array<{ href: string; label: string; icon: IconName }> = [
    { href: "/app/bridal", label: t.nav.bridal, icon: "bridal" },
    { href: "/app/finances", label: t.nav.finances, icon: "finances" },
    { href: "/app/assistant", label: t.nav.assistant, icon: "assistant" },
    { href: "/app/settings", label: t.nav.settings, icon: "settings" },
    { href: "/", label: t.nav.publicSite, icon: "external" },
  ];
  return (
    <>
      <PageHeader title={t.nav.more} />
      <Card>
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.href}>
              <Link href={item.href} className="flex min-h-14 items-center gap-3 px-4 font-medium text-ink hover:bg-paper-2">
                <Icon name={item.icon} className="text-muted" />
                <span className="flex-1">{item.label}</span>
                <Icon name="arrow" className="text-muted rtl:-scale-x-100" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <div className="mt-6 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle lang={lang} />
        </div>
        <form action={signOutAction}>
          <button type="submit" className="min-h-11 rounded-full border border-line-strong px-4 text-sm font-semibold text-ink-2">
            {t.common.signOut}
          </button>
        </form>
      </div>
    </>
  );
}
