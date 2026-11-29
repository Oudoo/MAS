"use client";

import { useActionState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Field, Notice, buttonClass, inputClass } from "@/components/ui";
import { signInAction } from "@/server/actions/owner";

export function LoginForm({ next }: { next: string }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(signInAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <Field label={t.login.passcode} htmlFor="passcode" error={state?.error ? t.login.error : null}>
        <input
          id="passcode"
          name="passcode"
          type="password"
          autoComplete="current-password"
          required
          dir="ltr"
          className={inputClass}
          aria-invalid={state?.error || undefined}
        />
      </Field>
      {state?.error ? <Notice tone="danger">{t.login.error}</Notice> : null}
      <button type="submit" disabled={pending} className={buttonClass("primary", "lg", "w-full")}>
        {pending ? t.common.loading : t.login.submit}
      </button>
    </form>
  );
}
