"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import type { FormState } from "@/lib/forms";
import type { Match } from "@/lib/data/similarity";

type Opt = { id: string; name: string };
type Props = {
  action: (prev: FormState, fd: FormData) => Promise<FormState>;
  check: (draft: { title: string; detail?: string; targets?: string }) => Promise<Match[]>;
  note: (c: { draftTitle: string; matchType: string; matchId: string; choice: string }) => Promise<void>;
  formKey: string;
  channels: Opt[];
  campaigns: Opt[];
  launches: Opt[];
  people: Opt[];
  tasks: Opt[];
  defaults: { title?: string; campaignId?: string; channelId?: string; followUpOfId?: string };
};

const age = (days: number) => (days < 1 ? "today" : days < 14 ? `${days} days ago` : days < 60 ? `${Math.round(days / 7)} weeks ago` : `${Math.round(days / 30)} months ago`);
const TYPE: Record<Match["type"], string> = { task: "Task", outcome: "Reviewed result", proposal: "Proposal" };

export function TaskForm({ action, check, note, formKey, channels, campaigns, launches, people, tasks, defaults }: Props) {
  const [state, formAction] = useActionState(action, undefined);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [checking, startCheck] = useTransition();
  const [followUp, setFollowUp] = useState(defaults.followUpOfId ?? "");
  const [hidden, setHidden] = useState<string[]>([]);
  const [title, setTitle] = useState(defaults.title ?? "");
  const [detail, setDetail] = useState("");
  const [targets, setTargets] = useState("");

  const runCheck = () => startCheck(async () => setMatches(await check({ title, detail, targets })));
  const choose = (m: Match, choice: "opened" | "follow_up" | "dismissed") => {
    void note({ draftTitle: title, matchType: m.type, matchId: m.id, choice });
    if (choice === "follow_up" && m.type === "task") setFollowUp(m.id);
    if (choice === "dismissed") setHidden((h) => [...h, m.id]);
  };
  const shown = (matches ?? []).filter((m) => !hidden.includes(m.id));
  const checked = matches !== null;

  return (
    <form action={formAction} className="fields">
      <input type="hidden" name="key" value={formKey} />
      <input type="hidden" name="followUpOfId" value={followUp} />
      <div className="field">
        <label htmlFor="title">What needs doing</label>
        <input id="title" name="title" type="text" required maxLength={200} value={title} onChange={(e) => { setTitle(e.target.value); setMatches(null); }} />
      </div>
      <div className="field">
        <label htmlFor="detail">Details <span className="muted">(optional)</span></label>
        <textarea id="detail" name="detail" maxLength={5000} value={detail} onChange={(e) => setDetail(e.target.value)} style={{ minHeight: 80 }} />
      </div>
      <div className="field">
        <label htmlFor="targets">Pages or campaign IDs it affects <span className="muted">(optional)</span></label>
        <input id="targets" type="text" value={targets} onChange={(e) => { setTargets(e.target.value); setMatches(null); }} placeholder="e.g. /dresses, /size-guide" />
        <span className="hint">Used to spot earlier work on the same pages.</span>
      </div>

      <div className="card" style={{ background: "var(--paper)" }}>
        <div className="actions" style={{ justifyContent: "space-between" }}>
          <strong>Have we done this before?</strong>
          <button type="button" className="btn secondary" onClick={runCheck} disabled={checking || title.trim().length < 4}>{checking ? "Checking…" : checked ? "Check again" : "Check for similar work"}</button>
        </div>
        {checked && shown.length === 0 && <p className="small muted" style={{ marginTop: 10 }}>Nothing similar found on this brand.</p>}
        {shown.length > 0 && (
          <ul className="list-plain" style={{ marginTop: 6 }}>
            {shown.map((m) => (
              <li key={m.id}>
                <div className="item-title">{TYPE[m.type]}: {m.title}</div>
                <div className="meta-line">{m.status} · {age(m.ageDays)} · {m.why.join(" · ")}</div>
                {m.prior && <p className="small" style={{ marginTop: 4 }}>Last time: {m.prior.result}. {m.prior.summary}{m.prior.caveat ? ` Caveat: ${m.prior.caveat}` : ""}</p>}
                <div className="actions" style={{ marginTop: 6 }}>
                  <Link href={m.link} target="_blank" className="btn quiet" onClick={() => choose(m, "opened")}>Open</Link>
                  {m.type === "task" && <button type="button" className="btn quiet" onClick={() => choose(m, "follow_up")} disabled={followUp === m.id}>{followUp === m.id ? "Linked as a follow-up" : "Link as a follow-up"}</button>}
                  <button type="button" className="btn quiet" onClick={() => choose(m, "dismissed")}>Different work</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="row">
        <div className="field">
          <label htmlFor="ownerChannelId">Channel</label>
          <select id="ownerChannelId" name="ownerChannelId" defaultValue={defaults.channelId ?? ""}>
            <option value="">No channel</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="assigneeId">Assigned to</label>
          <select id="assigneeId" name="assigneeId" defaultValue="">
            <option value="">Nobody yet</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      </div>
      <div className="row">
        <div className="field">
          <label htmlFor="campaignId">Campaign</label>
          <select id="campaignId" name="campaignId" defaultValue={defaults.campaignId ?? ""}>
            <option value="">None</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="launchId">Part of which measurable change</label>
          <select id="launchId" name="launchId" defaultValue="">
            <option value="">None yet</option>
            {launches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <div className="row">
        <div className="field"><label htmlFor="startsOn">Starts</label><input id="startsOn" name="startsOn" type="date" /></div>
        <div className="field"><label htmlFor="dueOn">Due</label><input id="dueOn" name="dueOn" type="date" /></div>
      </div>
      <div className="field">
        <label htmlFor="assets">Assets or links <span className="muted">(optional)</span></label>
        <input id="assets" name="assets" type="text" maxLength={1000} />
      </div>
      {tasks.length > 0 && (
        <div className="field">
          <label htmlFor="dependsOnIds">Can&apos;t start until these are done <span className="muted">(optional)</span></label>
          <select id="dependsOnIds" name="dependsOnIds" multiple size={Math.min(5, tasks.length)}>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      )}
      {state?.error && <p className="notice error" role="alert">{state.error}</p>}
      <div className="actions">
        <SubmitButton pendingText="Creating…">{checked ? (shown.length ? "Create anyway" : "Create task") : "Create task"}</SubmitButton>
        {!checked && <span className="small muted">Tip: check for similar work first.</span>}
      </div>
    </form>
  );
}
