import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Day, Field, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { toDay } from "@/lib/dates";
import { listLaunches } from "@/lib/data/launches";
import { brandPeople, namesFor, today as todayOf } from "@/lib/data/shared";
import { getTask, TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { changeTask } from "../actions";
import { statusTone } from "../tone";

export const metadata: Metadata = { title: "Task" };

export default async function TaskPage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const k = await getTask(v, id);
  if (!k) notFound();
  const t = todayOf(v);
  const [names, people, launches] = await Promise.all([namesFor(v, [k.creatorId, k.assigneeId, k.implementerId]), brandPeople(v), listLaunches(v)]);
  const b = `/b/${v.brandSlug}`;
  const blocked = k.dependsOn.filter((d) => d.dependsOn.status !== "done");

  return (
    <>
      <PageHead title={k.title} sub={<><Pill tone={statusTone(k.status)}>{TASK_STATUS_LABEL[k.status]}</Pill> {k.ownerChannel?.name ?? "No channel"}{k.campaign && <> · <Link href={`${b}/campaigns/${k.campaign.id}`}>{k.campaign.name}</Link></>}</>} back={{ href: `${b}/tasks`, label: "Tasks" }}>
        <Link className="btn secondary" href={`${b}/tasks/new?followUp=${k.id}&title=${encodeURIComponent(`Follow-up: ${k.title}`.slice(0, 200))}`}>Add a follow-up</Link>
      </PageHead>
      {blocked.length > 0 && <p className="callout warn" style={{ marginBottom: 16 }}>Waiting on: {blocked.map((d, i) => <span key={d.dependsOn.id}>{i > 0 && ", "}<Link href={`${b}/tasks/${d.dependsOn.id}`}>{d.dependsOn.title}</Link></span>)}</p>}
      <div className="card">
        {k.detail && <p className="pre" style={{ marginBottom: 16 }}>{k.detail}</p>}
        <dl className="kv">
          <dt>Asked by</dt><dd>{names.get(k.creatorId)}</dd>
          <dt>Assigned to</dt><dd>{k.assigneeId ? names.get(k.assigneeId) : <span className="muted">nobody yet</span>}</dd>
          <dt>Done by</dt><dd>{k.implementerId ? names.get(k.implementerId) : <span className="muted">not yet</span>}</dd>
          <dt>Starts</dt><dd><Day d={k.startsOn} today={t} /></dd>
          <dt>Due</dt><dd><Day d={k.dueOn} today={t} /></dd>
          <dt>Completed</dt><dd><Day d={k.completedOn} today={t} /></dd>
          {k.reviewOn && <><dt>Check how it went</dt><dd><Day d={k.reviewOn} today={t} /></dd></>}
          {k.assets && <><dt>Assets</dt><dd>{k.assets}</dd></>}
          <dt>Measurable change</dt>
          <dd>{k.launch ? <><Link href={`${b}/launches/${k.launch.id}`}>{k.launch.title}</Link>{k.launch.releasedOn ? <> · released <Day d={k.launch.releasedOn} today={t} /></> : " · not released yet"}</> : <span className="muted">not linked</span>}</dd>
          {k.proposal && <><dt>From proposal</dt><dd><Link href={`${b}/proposals/${k.proposal.id}`}>{k.proposal.title}</Link></dd></>}
          {k.brief && <><dt>From brief</dt><dd><Link href={`${b}/briefs/${k.brief.id}`}>{k.brief.title}</Link></dd></>}
          {k.plan && <><dt>Plan</dt><dd><Link href={`${b}/plans/${k.plan.id}`}>{k.plan.channel.name} plan</Link></dd></>}
          {k.followUpOf && <><dt>Follows up</dt><dd><Link href={`${b}/tasks/${k.followUpOf.id}`}>{k.followUpOf.title}</Link></dd></>}
          {k.followUps.length > 0 && <><dt>Follow-ups</dt><dd>{k.followUps.map((f, i) => <span key={f.id}>{i > 0 && ", "}<Link href={`${b}/tasks/${f.id}`}>{f.title}</Link></span>)}</dd></>}
          {k.neededBy.length > 0 && <><dt>Others waiting on it</dt><dd>{k.neededBy.map((n, i) => <span key={n.task.id}>{i > 0 && ", "}<Link href={`${b}/tasks/${n.task.id}`}>{n.task.title}</Link></span>)}</dd></>}
        </dl>
        <p className="small muted" style={{ marginTop: 14 }}>Measurement starts from the release date of the change it&apos;s part of, not from the day this task was finished.</p>
      </div>

      <Section title="Update this task">
        <div className="card" style={{ maxWidth: 720 }}>
          <ActionForm action={changeTask.bind(null, v.brandSlug, k.id)} submit="Save">
            <div className="row">
              <Field label="Status" name="status">
                <select id="status" name="status" defaultValue={k.status}>
                  <option value="todo">To do</option>
                  <option value="doing">In progress</option>
                  <option value="done">Done</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </Field>
              <Field label="Completed on" name="completedOn" optional hint="Today if left empty when marking done."><input id="completedOn" name="completedOn" type="date" max={toDay(t)} defaultValue={k.completedOn ? toDay(k.completedOn) : ""} /></Field>
            </div>
            <div className="row">
              <Field label="Assigned to" name="assigneeId">
                <select id="assigneeId" name="assigneeId" defaultValue={k.assigneeId ?? ""}>
                  <option value="">Nobody yet</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.agencyName ? ` (${p.agencyName})` : ""}</option>)}
                </select>
              </Field>
              <Field label="Done by" name="implementerId">
                <select id="implementerId" name="implementerId" defaultValue={k.implementerId ?? ""}>
                  <option value="">Not yet</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.agencyName ? ` (${p.agencyName})` : ""}</option>)}
                </select>
              </Field>
            </div>
            <div className="row">
              <Field label="Due" name="dueOn"><input id="dueOn" name="dueOn" type="date" defaultValue={k.dueOn ? toDay(k.dueOn) : ""} /></Field>
              <Field label="Part of which measurable change" name="launchId">
                <select id="launchId" name="launchId" defaultValue={k.launch?.id ?? ""}>
                  <option value="">None</option>
                  {launches.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                </select>
              </Field>
            </div>
          </ActionForm>
        </div>
      </Section>
    </>
  );
}
