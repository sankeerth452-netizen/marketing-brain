"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import type { KeyState } from "./actions";

export function KeyForm({ action, formKey }: { action: (p: KeyState, fd: FormData) => Promise<KeyState>; formKey: string }) {
  const [state, run] = useActionState(action, undefined);
  if (state?.key) {
    return (
      <div className="keybox">
        <p><strong>Copy this key now.</strong> It won&apos;t be shown again.</p>
        <code className="code" style={{ display: "block", margin: "8px 0", userSelect: "all", wordBreak: "break-all" }}>{state.key}</code>
        <p className="small muted">Send it in the Authorization header: Bearer followed by the key. Reload the page to make another.</p>
      </div>
    );
  }
  return (
    <form action={run} className="fields">
      <input type="hidden" name="formKey" value={formKey} />
      <div className="field">
        <label htmlFor="name">What it&apos;s for</label>
        <input id="name" name="name" type="text" required maxLength={80} placeholder="e.g. Our reporting tool" />
      </div>
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      {state?.done && <p className="notice">{state.done}</p>}
      <div className="actions"><SubmitButton pendingText="Making…">Make a key</SubmitButton></div>
    </form>
  );
}
