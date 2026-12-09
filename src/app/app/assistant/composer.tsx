"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n-provider";
import { DemoBadge, Field, Notice, buttonClass, inputClass } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ReplyDraft } from "@/server/assistant/types";
import { draftReplyAction, saveReplyAction } from "@/server/actions/owner";

const KIND_STYLE: Record<string, string> = {
  service: "bg-plum-soft text-plum",
  policy: "bg-brass-soft text-brass-ink",
  availability: "bg-ok-soft text-ok",
  settings: "bg-info-soft text-info",
  interpretation: "bg-paper-2 text-ink-2",
  guardrail: "bg-warn-soft text-warn",
};

export function AssistantComposer({ samples }: { samples: Array<{ id: string; label: string; text: string; language: string }> }) {
  const { t } = useI18n();
  const router = useRouter();
  const [inquiry, setInquiry] = useState("");
  const [language, setLanguage] = useState<"auto" | "en" | "ar">("auto");
  const [result, setResult] = useState<{ id: string; draft: ReplyDraft } | null>(null);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "danger" | "warn"; text: string } | null>(null);

  function generate() {
    setNotice(null);
    start(async () => {
      const r = await draftReplyAction({ inquiry, language });
      if (r.ok) {
        setResult(r.data);
        setText(r.data.draft.text);
      } else setNotice({ tone: "danger", text: t.errors[r.code] ?? r.message });
    });
  }

  async function copy() {
    if (!result) return;
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = false;
    }
    start(async () => {
      const r = await saveReplyAction(result.id, text, "COPIED");
      if (!r.ok) setNotice({ tone: "danger", text: t.errors[r.code] ?? r.message });
      else {
        setNotice(copied ? { tone: "ok", text: t.assistant.copiedSaved } : { tone: "warn", text: t.assistant.copyFailed });
        router.refresh();
      }
    });
  }

  const draft = result?.draft;
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_1.15fr]">
      <section aria-labelledby="inq-title" className="rounded-[var(--radius-card)] border border-line bg-card p-4 shadow-[var(--shadow-card)] sm:p-5">
        <h2 id="inq-title" className="mb-3 font-semibold text-ink">{t.assistant.inquiry}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            generate();
          }}
          className="flex flex-col gap-4"
        >
          <Field label={<span className="sr-only">{t.assistant.inquiry}</span>} htmlFor="inquiry">
            <textarea
              id="inquiry"
              dir="auto"
              rows={5}
              value={inquiry}
              onChange={(e) => setInquiry(e.target.value)}
              placeholder={t.assistant.inquiryPlaceholder}
              className={cn(inputClass, "py-2.5 text-base")}
            />
          </Field>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-muted">{t.assistant.samples}</p>
            <ul className="flex flex-wrap gap-1.5">
              {samples.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setInquiry(s.text)}
                    lang={s.language}
                    className="min-h-9 rounded-full border border-line-strong bg-field px-3 text-sm text-ink-2 hover:border-plum hover:text-plum"
                    title={s.text}
                  >
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t.assistant.replyLanguage} htmlFor="rlang" className="min-w-44">
              <select id="rlang" value={language} onChange={(e) => setLanguage(e.target.value as typeof language)} className={inputClass}>
                <option value="auto">{t.assistant.auto}</option>
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </Field>
            <button type="submit" disabled={pending || inquiry.trim().length < 3} className={buttonClass("primary")}>
              {pending && !result ? t.assistant.generating : t.assistant.generate}
            </button>
          </div>
          <p className="rounded-lg bg-paper-2 p-3 text-xs text-ink-2">
            <DemoBadge label={t.assistant.simulatedBadge} className="me-2" />
            {t.assistant.simulatedNote}
          </p>
        </form>
      </section>

      <section aria-labelledby="draft-title" aria-live="polite" className="rounded-[var(--radius-card)] border border-plum/25 bg-card p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="draft-title" className="font-semibold text-ink">{t.assistant.draft}</h2>
          <span className="rounded-full bg-plum px-2.5 py-0.5 text-xs font-bold text-paper" data-testid="simulated-badge">{t.assistant.simulatedBadge}</span>
        </div>
        {draft ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-1.5 text-xs" aria-label={t.assistant.intents}>
              <span className="font-semibold text-muted">{t.assistant.intents}:</span>
              {draft.intents.map((i) => (
                <span key={i} className="rounded-full bg-paper-2 px-2 py-0.5 font-semibold text-ink-2">{t.assistant.intentLabels[i] ?? i.toLowerCase()}</span>
              ))}
            </div>
            <Field label={<span className="sr-only">{t.assistant.draft}</span>} htmlFor="draft" hint={t.assistant.draftHint}>
              <textarea
                id="draft"
                dir={draft.language === "ar" ? "rtl" : "ltr"}
                lang={draft.language}
                rows={12}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className={cn(inputClass, "py-3 leading-relaxed")}
                data-testid="draft-text"
              />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={copy} disabled={pending || !text.trim()} className={buttonClass("primary")} data-testid="copy-reply">
                {t.assistant.copy}
              </button>
              {text !== draft.text ? <span className="text-xs font-semibold text-warn">{t.assistant.edited}</span> : null}
            </div>
            {notice ? <Notice tone={notice.tone === "warn" ? "warn" : notice.tone}>{notice.text}</Notice> : null}

            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">{t.assistant.sources}</h3>
              {draft.sources.length ? (
                <ul className="space-y-1.5" data-testid="sources">
                  {draft.sources.map((s, i) => (
                    <li key={i} className="flex flex-wrap items-start gap-2 text-sm">
                      <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[0.68rem] font-bold", KIND_STYLE[s.kind])}>{t.assistant.sourceKinds[s.kind] ?? s.kind}</span>
                      <span className="min-w-0">
                        <span className="font-semibold text-ink">{s.label}</span>
                        <span className="block text-xs text-ink-2">{s.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">{t.assistant.noSources}</p>
              )}
            </div>
            {draft.clarifications.length ? (
              <div>
                <h3 className="mb-1 text-sm font-semibold text-ink">{t.assistant.clarifications}</h3>
                <ul className="list-disc space-y-0.5 ps-5 text-sm text-ink-2" dir="auto">
                  {draft.clarifications.map((c) => <li key={c}>{c}</li>)}
                </ul>
              </div>
            ) : null}
            {draft.guardrails.length ? (
              <div>
                <h3 className="mb-1 text-sm font-semibold text-ink">{t.assistant.guardrails}</h3>
                <ul className="space-y-0.5 text-sm text-warn" data-testid="guardrails">
                  {draft.guardrails.map((g) => <li key={g}>⚑ {g}</li>)}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <p className="py-10 text-center text-sm text-muted">{notice ? <span className="text-danger">{notice.text}</span> : t.assistant.empty}</p>
        )}
      </section>
    </div>
  );
}
