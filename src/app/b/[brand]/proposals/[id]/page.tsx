import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Channel, Day, Field, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { formatDay, toDay } from "@/lib/dates";
import { canEdit, decisionOwners, getProposal, mayDecide, OPEN_STATUSES, planChangesSchema, proposablePlans, PROPOSAL_STATUS_LABEL } from "@/lib/data/proposals";
import { addDays, brandChannels, brandPeople, namesFor, today as todayOf } from "@/lib/data/shared";
import { approvedMessages } from "@/lib/data/strategy";
import { TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { listUpdates } from "@/lib/data/updates";
import { decide, saveProposal, sendProposal } from "../actions";
import { tone } from "../tone";
import { ProposalFields } from "../ProposalFields";

export const metadata: Metadata = { title: "Proposal" };

export default async function ProposalPage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const p = await getProposal(v, id);
  if (!p) notFound();
  const t = todayOf(v);
  const b = `/b/${v.brandSlug}`;
  const changes = planChangesSchema.safeParse(p.planChanges ?? {}).data ?? {};
  const names = await namesFor(v, [p.createdById, p.decisionOwnerId, p.decidedById, p.task?.assigneeId]);
  const editable = canEdit(v, p);
  const deciding = mayDecide(v, p) && OPEN_STATUSES.includes(p.status);
  const [plans, channels, owners, messages, updates, people] = editable || deciding ? await Promise.all([proposablePlans(v), brandChannels(v), decisionOwners(v), approvedMessages(v), listUpdates(v, { limit: 80 }), brandPeople(v)]) : [[], [], [], [], [], []];
  const messageTitle = changes.messageLineageId ? (messages.find((m) => m.lineageId === changes.messageLineageId)?.title ?? "an approved message") : null;

  return (
    <>
      <PageHead title={p.title} sub={<><Pill tone={tone(p.status)}>{PROPOSAL_STATUS_LABEL[p.status]}</Pill> From {names.get(p.createdById) ?? "someone"}{p.agency ? `, ${p.agency.name}` : ", brand team"}{p.campaign && <> · <Link href={`${b}/campaigns/${p.campaign.id}`}>{p.campaign.name}</Link></>}</>} back={{ href: `${b}/proposals`, label: "Proposals" }} />

      <div className="card">
        <dl className="kv">
          <dt>Why</dt><dd className="pre">{p.rationale}</dd>
          <dt>What would change</dt><dd className="pre">{p.change}</dd>
          <dt>Decision owner</dt><dd>{names.get(p.decisionOwnerId) ?? "Unknown"}</dd>
          <dt>Decide by</dt><dd><Day d={p.dueOn} today={t} />{p.dueOn && p.dueOn < t && OPEN_STATUSES.includes(p.status) && <> <Pill tone="bad">Overdue</Pill></>}</dd>
          <dt>Tells</dt><dd>{p.receiving.map((r) => r.channel.name).join(", ") || "No channel"}</dd>
          {p.targetDependency && <><dt>About</dt><dd>{p.targetDependency.title}</dd></>}
        </dl>
      </div>

      <Section title="Findings it's based on">
        <div className="card">
          {p.sourceUpdates.length === 0 && p.hiddenSources === 0 ? <p className="muted small">None attached.</p> : (
            <ul className="list-plain">
              {p.sourceUpdates.map((u) => (
                <li key={u.id}>
                  <Link href={`${b}/updates/${u.id}`}>{u.title}</Link>
                  <div className="meta-line"><Channel name={u.channel.name} /> · {u.owner.name}{u.agency ? `, ${u.agency.name}` : ""} · seen <Day d={u.observedOn} today={t} /> · {u.sourceRef}</div>
                </li>
              ))}
            </ul>
          )}
          {p.hiddenSources > 0 && <p className="small muted" style={{ marginTop: 8 }}>{p.hiddenSources} more finding{p.hiddenSources === 1 ? " is" : "s are"} attached that you don&apos;t have access to.</p>}
        </div>
      </Section>

      {p.targetPlan && (
        <Section title={`The plan: ${p.targetPlan.channel.name}, ${p.targetPlan.current.title}`} action={<Link href={`${b}/plans/${p.targetPlan.id}`}>Open the plan</Link>}>
          {changes.brief ? (
            <div className="diff">
              <div><div className="label">{p.planVersion ? `Before (version ${p.planVersion.version - 1})` : `Now (version ${p.targetPlan.currentVersion})`}</div>{p.planVersion ? p.targetPlan.versions.find((x) => x.version === p.planVersion!.version - 1)?.brief : p.targetPlan.current.brief}</div>
              <div><div className="label">{p.planVersion ? `Agreed (version ${p.planVersion.version})` : "Proposed"}</div>{changes.brief}</div>
            </div>
          ) : <p className="muted small">No new brief proposed.</p>}
          {(changes.launchOn || messageTitle) && (
            <p className="small" style={{ marginTop: 10 }}>
              {changes.launchOn && <>New launch date: {formatDay(new Date(`${changes.launchOn}T00:00:00Z`), t)}. </>}
              {messageTitle && <>Message: {messageTitle}.</>}
            </p>
          )}
        </Section>
      )}

      {(p.decision || p.decisionNote || p.task) && (
        <Section title="Decision">
          <div className="card">
            <dl className="kv">
              <dt>Decided</dt><dd>{PROPOSAL_STATUS_LABEL[p.status]} by {p.decidedById ? names.get(p.decidedById) : "the decision owner"}{p.decidedAt && <> on <Day d={p.decidedAt} today={t} /></>}</dd>
              {p.decisionNote && <><dt>Note</dt><dd className="pre">{p.decisionNote}</dd></>}
              {p.planVersion && <><dt>Plan</dt><dd>Now version {p.planVersion.version}, which both teams see</dd></>}
              {p.task && <><dt>Follow-up task</dt><dd><Link href={`${b}/tasks/${p.task.id}`}>{p.task.title}</Link> · {TASK_STATUS_LABEL[p.task.status]} · {p.task.assigneeId ? names.get(p.task.assigneeId) : "unassigned"}{p.task.reviewOn && <> · review <Day d={p.task.reviewOn} today={t} /></>}</dd></>}
              {p.reviewOn && <><dt>Look again on</dt><dd><Day d={p.reviewOn} today={t} /></dd></>}
            </dl>
          </div>
        </Section>
      )}

      {p.status === "draft" && editable && (
        <Section title="Send it">
          <div className="card actions">
            <p className="small muted" style={{ flex: 1 }}>Only your team can see this draft. Sending it tells {names.get(p.decisionOwnerId)}.</p>
            <ActionForm action={sendProposal.bind(null, v.brandSlug, p.id)} submit="Send for a decision" className="actions" />
          </div>
        </Section>
      )}

      {deciding && (
        <Section title="Decide">
          <div className="card">
            <p className="small muted" style={{ marginBottom: 12 }}>To approve with changes, edit the proposal below first, then choose &quot;Approve with changes&quot;.</p>
            <ActionForm action={decide.bind(null, v.brandSlug, p.id)} submit="Record decision">
              <fieldset className="field">
                <legend>Decision</legend>
                <label className="choice"><input type="radio" name="decision" value="accept" defaultChecked /><span>Approve<small>The plan gets a new version and a follow-up task is created.</small></span></label>
                <label className="choice"><input type="radio" name="decision" value="amend" /><span>Approve with changes<small>Uses your edited wording.</small></span></label>
                <label className="choice"><input type="radio" name="decision" value="defer" /><span>Look again later<small>Pick a new date below.</small></span></label>
                <label className="choice"><input type="radio" name="decision" value="dismiss" /><span>Dismiss<small>Needs a reason. It stays visible so the idea isn&apos;t lost.</small></span></label>
              </fieldset>
              <Field label="Note to the teams" name="note" optional hint="Required when dismissing."><textarea id="note" name="note" maxLength={2000} style={{ minHeight: 70 }} /></Field>
              <div className="row">
                <Field label="Who does the work" name="assigneeId" optional hint="Defaults to the person who proposed it.">
                  <select id="assigneeId" name="assigneeId" defaultValue="">
                    <option value="">The proposer</option>
                    {people.map((x) => <option key={x.id} value={x.id}>{x.name}{x.agencyName ? ` (${x.agencyName})` : ""}</option>)}
                  </select>
                </Field>
                <Field label="Review the result on" name="reviewOn" optional hint="Four weeks from now if empty."><input id="reviewOn" name="reviewOn" type="date" defaultValue={toDay(addDays(t, 28))} /></Field>
              </div>
              <Field label="Look again on (when deferring)" name="dueOn" optional><input id="dueOn" name="dueOn" type="date" /></Field>
            </ActionForm>
          </div>
        </Section>
      )}

      {editable && (
        <Section title="Edit">
          <details className="card more">
            <summary>Edit the wording or the proposed plan change</summary>
            <ActionForm action={saveProposal.bind(null, v.brandSlug, p.id)} submit="Save changes">
              <ProposalFields
                plans={plans.map((x) => ({ id: x.id, label: `${x.campaign.name} · ${x.channel.name}: ${x.versions[0]?.title ?? ""}`, brief: x.versions[0]?.brief ?? "" }))}
                channels={channels}
                owners={owners}
                messages={messages}
                sources={updates.filter((u) => u.scope === "brand_shared").map((u) => ({ id: u.id, title: u.title, channel: u.channel.name, date: formatDay(u.observedOn, t) }))}
                values={{ title: p.title, rationale: p.rationale, change: p.change, targetPlanId: p.targetPlanId ?? undefined, newBrief: changes.brief, newLaunchOn: changes.launchOn, newMessageLineageId: changes.messageLineageId, dueOn: p.dueOn ? toDay(p.dueOn) : undefined, decisionOwnerId: p.decisionOwnerId, sourceIds: p.sources.map((s) => s.updateId), receivingChannelIds: p.receiving.map((r) => r.channelId) }}
                lockPlan
                showOwner={p.status === "draft"}
              />
            </ActionForm>
          </details>
        </Section>
      )}
    </>
  );
}
