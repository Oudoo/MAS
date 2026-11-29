"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useI18n } from "@/components/i18n-provider";
import { Icon, type IconName } from "@/components/icons";
import { cn } from "@/lib/cn";

const ITEMS: Array<{ href: string; key: "today" | "calendar" | "bookings" | "clients" | "bridal" | "finances" | "assistant" | "settings"; icon: IconName }> = [
  { href: "/app/today", key: "today", icon: "today" },
  { href: "/app/calendar", key: "calendar", icon: "calendar" },
  { href: "/app/bookings", key: "bookings", icon: "bookings" },
  { href: "/app/clients", key: "clients", icon: "clients" },
  { href: "/app/bridal", key: "bridal", icon: "bridal" },
  { href: "/app/finances", key: "finances", icon: "finances" },
  { href: "/app/assistant", key: "assistant", icon: "assistant" },
  { href: "/app/settings", key: "settings", icon: "settings" },
];

export function SidebarNav({ pendingCount }: { pendingCount: number }) {
  const pathname = usePathname();
  const { t } = useI18n();
  return (
    <ul className="flex flex-col gap-0.5">
      {ITEMS.map((item) => {
        const active = pathname.startsWith(item.href);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-10 items-center gap-3 rounded-lg px-3 text-[0.92rem] font-medium transition-colors",
                active ? "bg-plum-soft text-plum" : "text-ink-2 hover:bg-paper-2 hover:text-ink",
              )}
            >
              <Icon name={item.icon} className={active ? "text-plum" : "text-muted"} />
              <span className="flex-1">{t.nav[item.key]}</span>
              {item.key === "bookings" && pendingCount > 0 ? (
                <span className="tabular rounded-full bg-warn px-1.5 text-xs font-bold text-paper" aria-label={t.today.pendingCount(pendingCount)}>
                  {pendingCount}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const TABS: Array<{ href: string; key: "today" | "calendar" | "bookings" | "clients" | "more"; icon: IconName; match: string[] }> = [
  { href: "/app/today", key: "today", icon: "today", match: ["/app/today"] },
  { href: "/app/calendar", key: "calendar", icon: "calendar", match: ["/app/calendar"] },
  { href: "/app/bookings", key: "bookings", icon: "bookings", match: ["/app/bookings"] },
  { href: "/app/clients", key: "clients", icon: "clients", match: ["/app/clients"] },
  { href: "/app/more", key: "more", icon: "more", match: ["/app/more", "/app/bridal", "/app/finances", "/app/assistant", "/app/settings"] },
];

export function TabBar({ pendingCount }: { pendingCount: number }) {
  const pathname = usePathname();
  const { t } = useI18n();
  return (
    <nav aria-label={t.nav.workspace} className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {TABS.map((tab) => {
          const active = tab.match.some((m) => pathname.startsWith(m));
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn("relative flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.7rem] font-semibold", active ? "text-plum" : "text-muted")}
              >
                <Icon name={tab.icon} />
                {tab.key === "more" ? t.nav.more : t.nav[tab.key]}
                {tab.key === "bookings" && pendingCount > 0 ? (
                  <span className="tabular absolute top-1.5 start-[55%] rounded-full bg-warn px-1 text-[0.6rem] font-bold text-paper">{pendingCount}</span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
