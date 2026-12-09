import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LanguageToggle } from "@/components/language-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import { DemoBadge, Wordmark } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { getSession } from "@/server/auth/session";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.login.title };
}

export default async function LoginPage(props: PageProps<"/login">) {
  const { lang, t } = await getI18n();
  const sp = await props.searchParams;
  const nextParam = typeof sp.next === "string" && sp.next.startsWith("/app") ? sp.next : "/app/today";
  if (await getSession()) redirect(nextParam);
  // Local demo: the passcode hint is shown unless explicitly hidden (e.g. for a shared environment).
  const demoPasscode = process.env.HIDE_DEMO_PASSCODE === "true" ? null : process.env.DEMO_OWNER_PASSCODE ?? "sheko-demo";

  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-between">
          <Link href="/" className="text-lg">
            <Wordmark lang={lang} compact />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle lang={lang} />
          </div>
        </div>
        <div className="book-page rounded-[18px] border border-line p-6 ps-16 shadow-[var(--shadow-pop)]">
          <h1 className="font-display text-4xl text-ink">{t.login.title}</h1>
          <p className="mt-1 mb-5 text-sm text-ink-2">{t.login.body}</p>
          <LoginForm next={nextParam} />
          {demoPasscode ? (
            <div className="mt-5 rounded-lg border border-dashed border-brass/60 bg-brass-soft p-3 text-sm text-brass-ink">
              <p className="flex items-center gap-2 font-semibold">
                {t.login.demoAccess} <DemoBadge label={t.common.demo} />
              </p>
              <p className="mt-1">
                {t.login.demoHint("")}
                <bdi dir="ltr" className="font-mono font-semibold text-ink" data-testid="demo-passcode">
                  {demoPasscode}
                </bdi>
              </p>
            </div>
          ) : null}
        </div>
        <Link href="/" className="mt-5 inline-block text-sm text-ink-2 underline decoration-line-strong underline-offset-4 hover:text-plum">
          {t.login.backToSite}
        </Link>
      </div>
    </main>
  );
}
