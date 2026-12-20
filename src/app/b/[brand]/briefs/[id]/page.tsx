import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, Field, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { isBrandStaff } from "@/lib/access/viewer";
import { getBrief } from "@/lib/data/briefs";
import { brandChannels, brandPeople, today as todayOf, dayOf } from "@/lib/data/shared";
import { TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { addBrief, decideItem } from "../actions";

export const metadata: Metadata = { title: "Brief" };

type Extracted = { goals?: string[]; deliverables?: string[]; constraints?: string[]; questions?: string[]; note?: string | null };

function List({ title, items }: { title: string; items?: string[] }) {
  return (
    <div>
      <h3 style={{ fontSize: 14, margin: "0 0 6px" }}>{title}</h3>
      {items?.length ? <ul style={{ margin: 0, paddingLeft: 18 }}>{items.map((x, i) => <li key={i} className="small">{x}</li>)}</ul> : <p className="small muted">None found.</p>}
    </div>
  );
}

export default async function BriefPage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  if (!isBrandStaff(v)) notFound();
  const brief = await getBrief(v, id);
  if (!brief) notFound();
  const t = todayOf(v);
  const [channels, people] = await Promise.all([brandChannels(v), brandPeople(v)]);
  const x = (brief.extracted ?? {}) as Extracted;
  const b = `/b/${v.brandSlug}`;
  return (
    <>
      <PageHead title={brief.title} sub={<>Imported <Day d={dayOf(v, brief.createdAt)} today={t} />{brief.version > 1 && ` · version ${brief.version}`}</>} back={{ href: `${b}/briefs`, label: "Briefs" }} />
      {x.note && <p className="callout warn" style={{ marginBottom: 16 }}>{x.note}</p>}
      <div className="card cols-2" style={{ gap: 18 }}>
        <List title="Goals" items={x.goals} />
        <List title="Deliverables" items={x.deliverables} />
        <List title="Constraints" items={x.constraints} />
        <List title="Open questions" items={x.questions} />
      </div>

      <Section title="Suggested tasks">
        <div className="stack">
          {brief.items.map((i) => (
            <div key={i.id} className="card">
              <div className="actions" style={{ justifyContent: "space-between" }}>
                <strong>{i.title}</strong>
                <Pill tone={i.status === "approved" ? "good" : i.status === "rejected" ? "bad" : "warn"}>{i.status === "approved" ? "Approved" : i.status === "rejected" ? "Not going ahead" : "Waiting for a decision"}</Pill>
              </div>
              <p className="small" style={{ marginTop: 6 }}>From the brief: {i.rationale}</p>
              <div className="meta-line">
                {channels.find((c) => c.id === i.suggestedChannelId)?.name ?? "No channel suggested"}
                {i.dependency && <span>Needs first: {i.dependency}</span>}
                {i.kpi && <span>Measure: {i.kpi}</span>}
                <span>Review after {i.reviewAfterDays} days</span>
              </div>
              {i.task && <p className="small" style={{ marginTop: 6 }}>Task: <Link href={`${b}/tasks/${i.task.id}`}>{i.task.title}</Link> · {TASK_STATUS_LABEL[i.task.status]}</p>}
              {i.rejectReason && <p className="small muted" style={{ marginTop: 6 }}>Reason: {i.rejectReason}</p>}
              {i.status === "proposed" && (
                <details className="more" style={{ marginTop: 10 }}>
                  <summary>Decide</summary>
                  <ActionForm action={decideItem.bind(null, v.brandSlug, i.id)} submit="Save decision">
                    <fieldset className="field">
                      <legend>Decision</legend>
                      <label className="choice"><input type="radio" name="decision" value="approve" defaultChecked /><span>Approve<small>Creates the task, with your changes below.</small></span></label>
                      <label className="choice"><input type="radio" name="decision" value="reject" /><span>Not going ahead<small>Needs a reason.</small></span></label>
                    </fieldset>
                    <Field label="Task title" name="title"><input id="title" name="title" type="text" defaultValue={i.title} maxLength={200} /></Field>
                    <div className="row">
                      <Field label="Channel" name="channelId">
                        <select id="channelId" name="channelId" defaultValue={i.suggestedChannelId ?? ""}>
                          <option value="">No channel</option>
                          {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </Field>
                      <Field label="Assigned to" name="assigneeId">
                        <select id="assigneeId" name="assigneeId" defaultValue="">
                          <option value="">Nobody yet</option>
                          {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.agencyName ? ` (${p.agencyName})` : ""}</option>)}
                        </select>
                      </Field>
                    </div>
                    <Field label="Reason (if not going ahead)" name="reason" optional><input id="reason" name="reason" type="text" maxLength={1000} /></Field>
                  </ActionForm>
                </details>
              )}
            </div>
          ))}
          {brief.items.length === 0 && <p className="muted small">No tasks were suggested.</p>}
        </div>
      </Section>

      <Section title="The brief as pasted">
        <details className="card more"><summary>Show the full text</summary><p className="pre small" style={{ marginTop: 10 }}>{brief.body}</p></details>
      </Section>

      <Section title="A revised brief">
        <details className="card more">
          <summary>Import a new version of this brief</summary>
          <ActionForm action={addBrief.bind(null, v.brandSlug)} submit="Read the new version" pending="Reading…">
            <input type="hidden" name="key" value={randomUUID()} />
            <input type="hidden" name="lineageId" value={brief.lineageId} />
            <Field label="Title" name="title"><input id="title" name="title" type="text" required maxLength={200} defaultValue={brief.title} /></Field>
            <Field label="The revised brief" name="body"><textarea id="body" name="body" required maxLength={40000} style={{ minHeight: 200 }} defaultValue={brief.body} /></Field>
          </ActionForm>
        </details>
      </Section>
    </>
  );
}
