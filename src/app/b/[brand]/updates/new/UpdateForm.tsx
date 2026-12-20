"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import type { FormState } from "@/lib/forms";

type Option = { value: string; label: string };
type Props = {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  idempotencyKey: string;
  channels: { id: string; name: string }[];
  kinds: Option[];
  scopes: (Option & { hint: string })[];
  today: string;
  campaigns: { id: string; name: string }[];
};

export function UpdateForm({ action, idempotencyKey, channels, kinds, scopes, today, campaigns }: Props) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="fields">
      <input type="hidden" name="key" value={idempotencyKey} />
      <div className="row">
        <div className="field">
          <label htmlFor="channelId">Channel</label>
          <select id="channelId" name="channelId" defaultValue={channels.length === 1 ? channels[0].id : ""} required>
            {channels.length > 1 && <option value="" disabled>Choose…</option>}
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="kind">What kind of update</label>
          <select id="kind" name="kind" defaultValue="" required>
            <option value="" disabled>Choose…</option>
            {kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="title">Title</label>
        <input id="title" name="title" type="text" maxLength={140} required placeholder="e.g. Shoppers keep asking if the cushions are waterproof" />
      </div>
      <div className="field">
        <label htmlFor="body">Details</label>
        <textarea id="body" name="body" maxLength={5000} required placeholder="What you saw, how sure you are, and what it might mean for other channels." />
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="observedOn">Date you saw it</label>
          <input id="observedOn" name="observedOn" type="date" max={today} defaultValue={today} required />
        </div>
        <div className="field">
          <label htmlFor="sourceRef">Where it came from</label>
          <input id="sourceRef" name="sourceRef" type="text" maxLength={200} required placeholder="e.g. Search Console, top queries" />
        </div>
      </div>
      <div className="field">
        <label htmlFor="sourceUrl">Link to the source <span className="muted">(optional)</span></label>
        <input id="sourceUrl" name="sourceUrl" type="url" placeholder="https://" />
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="campaignId">Campaign <span className="muted">(optional)</span></label>
          <select id="campaignId" name="campaignId" defaultValue="">
            <option value="">Not about one campaign</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="audience">Who it&apos;s about <span className="muted">(optional)</span></label>
          <input id="audience" name="audience" type="text" maxLength={300} placeholder="e.g. Women shopping for summer workwear" />
        </div>
      </div>
      <fieldset className="field">
        <legend>Who can see it</legend>
        {scopes.map((s, i) => (
          <label key={s.value} className="choice">
            <input type="radio" name="scope" value={s.value} defaultChecked={i === 0} required />
            <span>
              {s.label}
              <small>{s.hint}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      <div>
        <SubmitButton pendingText="Posting…">Post update</SubmitButton>
      </div>
    </form>
  );
}
