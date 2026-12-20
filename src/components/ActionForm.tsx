"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/forms";
import { SubmitButton } from "./SubmitButton";

type Props = {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  children?: React.ReactNode;
  submit: string;
  pending?: string;
  className?: string;
  buttonClass?: string;
  extra?: React.ReactNode;
};

/** A form that runs a server action and shows its error or confirmation under the fields. */
export function ActionForm({ action, children, submit, pending = "Saving…", className = "fields", buttonClass = "btn", extra }: Props) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      {state?.done && <p className="notice ok" role="status">{state.done}</p>}
      <div className="actions">
        <SubmitButton className={buttonClass} pendingText={pending}>{submit}</SubmitButton>
        {extra}
      </div>
    </form>
  );
}
