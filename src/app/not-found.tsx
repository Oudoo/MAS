import Link from "next/link";
import { buttonClass } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main id="main" className="grid min-h-dvh place-items-center px-4">
      <div className="text-center">
        <p className="font-display text-7xl text-brass">404</p>
        <h1 className="mt-2 text-xl font-semibold text-ink">{t.common.notFound}</h1>
        <Link href="/" className={buttonClass("secondary", "md", "mt-6")}>{t.confirmation.home}</Link>
      </div>
    </main>
  );
}
