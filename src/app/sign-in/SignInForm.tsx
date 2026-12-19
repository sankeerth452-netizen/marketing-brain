"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { requestLink } from "./actions";

export function SignInForm() {
  const [state, action] = useActionState(requestLink, undefined);
  if (state?.done) return <p className="notice ok" role="status">{state.done}</p>;
  return (
    <form action={action} className="fields">
      <div className="field">
        <label htmlFor="email">Work email</label>
        <input id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </div>
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      <SubmitButton className="btn wide" pendingText="Sending…">Email me a sign-in link</SubmitButton>
    </form>
  );
}
