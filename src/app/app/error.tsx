"use client";

import { useI18n } from "@/components/i18n-provider";
import { Notice, buttonClass } from "@/components/ui";

export default function WorkspaceError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-lg py-16">
      <Notice tone="danger">{t.common.somethingWrong}</Notice>
      <button type="button" onClick={reset} className={buttonClass("primary", "md", "mt-4")}>
        {t.common.tryAgain}
      </button>
    </div>
  );
}
