"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import type { FormState } from "@/lib/forms";

type Action = (prev: FormState, fd: FormData) => Promise<FormState>;

export function InviteForm({ action, agencies }: { action: Action; agencies: { id: string; name: string }[] }) {
  const [state, formAction] = useActionState(action, undefined);
  const [role, setRole] = useState("agency_lead");
  const agencyRole = role === "agency_lead" || role === "agency_member";
  return (
    <form action={formAction} className="fields">
      <div className="row">
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" name="name" type="text" required maxLength={120} />
        </div>
        <div className="field">
          <label htmlFor="email">Work email</label>
          <input id="email" name="email" type="email" required />
        </div>
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="role">Role</label>
          <select id="role" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="agency_lead">Agency lead</option>
            <option value="agency_member">Agency team</option>
            <option value="brand_member">Brand team</option>
            <option value="brand_lead">Brand lead</option>
          </select>
        </div>
        {agencyRole ? (
          <div className="field">
            <label htmlFor="agencyId">Agency</label>
            <select id="agencyId" name="agencyId" defaultValue="" required>
              <option value="" disabled>Choose…</option>
              {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
        ) : (
          <div />
        )}
      </div>
      <div className="field">
        <label htmlFor="financeAccess">Finance (fees, media spend, invoices)</label>
        <select id="financeAccess" name="financeAccess" defaultValue="none">
          <option value="none">No access</option>
          <option value="view">Can view</option>
          <option value="edit">Can view and edit</option>
        </select>
        <span className="hint">Agency people only ever see their own agency&apos;s finance records.</span>
      </div>
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      {state?.done && <p className="notice ok" role="status">{state.done}</p>}
      <div>
        <SubmitButton pendingText="Sending…">Send invitation</SubmitButton>
      </div>
    </form>
  );
}

export function RemoveButton({ action, name }: { action: (prev: FormState) => Promise<FormState>; name: string }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!confirm(`Remove ${name}'s access? They will lose access straight away.`)) e.preventDefault();
      }}
    >
      {state?.error ? <span className="small" style={{ color: "var(--danger)" }}>{state.error}</span> : <SubmitButton className="btn danger" pendingText="Removing…">Remove</SubmitButton>}
    </form>
  );
}
