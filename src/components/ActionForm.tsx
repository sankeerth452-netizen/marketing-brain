"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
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

/** A form that runs a server action: errors show under the fields, confirmations as a short toast. */
export function ActionForm({ action, children, submit, pending = "Saving…", className = "fields", buttonClass = "btn", extra }: Props) {
  const [state, formAction] = useActionState(action, undefined);
  useEffect(() => {
    if (state?.done) toast.success(state.done);
  }, [state]);
  return (
    <form action={formAction} className={className}>
      {children}
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      <div className="actions">
        <SubmitButton className={buttonClass} pendingText={pending}>{submit}</SubmitButton>
        {extra}
      </div>
    </form>
  );
}
