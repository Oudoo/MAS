import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardHeader, EmptyState } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { formatDateTime } from "@/lib/time";
import { requireOwnerPage } from "@/server/auth/session";
import { db } from "@/server/db";
import { AssistantComposer } from "./composer";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.assistant.title };
}

export default async function AssistantPage() {
  await requireOwnerPage("/app/assistant");
  const { lang, t } = await getI18n();
  const [samples, drafts] = await Promise.all([
    db.sampleInquiry.findMany({ orderBy: { sortOrder: "asc" } }),
    db.communicationDraft.findMany({ orderBy: { updatedAt: "desc" }, take: 6 }),
  ]);
  return (
    <>
      <PageHeader title={t.assistant.title} description={t.assistant.intro} />
      <AssistantComposer samples={samples.map((s) => ({ id: s.id, label: s.label, text: s.text, language: s.language }))} />
      <Card className="mt-6" aria-labelledby="history-title">
        <CardHeader id="history-title" title={t.assistant.history} />
        {drafts.length ? (
          <ul className="divide-y divide-line">
            {drafts.map((d) => (
              <li key={d.id} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[1fr_1.4fr_auto] sm:gap-4 sm:px-5">
                <p className="text-ink-2" dir="auto">“{d.inquiry}”</p>
                <p className="line-clamp-2 text-ink" dir="auto">{d.finalText}</p>
                <p className="text-xs text-muted">
                  {d.status === "COPIED" ? t.assistant.copiedStatus : t.assistant.generated}
                  {d.finalText !== d.generatedText ? ` · ${t.assistant.edited}` : ""}
                  <span className="block"><bdi>{formatDateTime(d.updatedAt, lang)}</bdi></span>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>{t.assistant.empty}</EmptyState>
        )}
      </Card>
    </>
  );
}
