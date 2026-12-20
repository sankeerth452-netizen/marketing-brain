import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Channel, channelClass, Day, Empty, Field, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can, isBrandStaff } from "@/lib/access/viewer";
import { toDay } from "@/lib/dates";
import { CAMPAIGN_STATUS_LABEL, campaignBoard, PLAN_STATUS_LABEL } from "@/lib/data/campaigns";
import { postableChannels } from "@/lib/data/channels";
import { findOpportunities, OPPORTUNITY_LABEL, proposeLink } from "@/lib/data/opportunities";
import { PROPOSAL_STATUS_LABEL } from "@/lib/data/proposals";
import { brandChannels, today as todayOf } from "@/lib/data/shared";
import { TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { addDependency, changeCampaign, changeDependency } from "../actions";

export const metadata: Metadata = { title: "Campaign" };

export default async function CampaignPage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const board = await campaignBoard(v, id);
  if (!board) notFound();
  const t = todayOf(v);
  const { campaign: c, plans, dependencies, updates, proposals, tasks, conflicts, messages } = board;
  const [channels, mine, ideas] = await Promise.all([brandChannels(v), postableChannels(v), c.status === "reviewed" ? Promise.resolve([]) : findOpportunities(v, { campaignId: c.id })]);
  const otherIdeas = ideas.filter((o) => o.kind !== "resolve_conflict");
  // A clash's fix opens a proposal pre-filled from its suggestion, so the suggestion is then marked as taken.
  const fixLink = (x: (typeof conflicts)[number]) => {
    const o = ideas.find((i) => i.key === `conflict:${x.kind}:${x.dependencyId ?? x.planIds.slice().sort().join(":")}`);
    if (o) return proposeLink(v.brandSlug, o);
    const title = x.kind === "launch_dates" ? "Line up the launch date with the campaign" : x.kind === "message" ? "Use an approved brand message" : "Sort out the timing";
    return `/b/${v.brandSlug}/proposals/new?plan=${x.planIds[0]}&title=${encodeURIComponent(title)}`;
  };
  const approved = new Set(messages.map((m) => m.lineageId));
  const b = `/b/${v.brandSlug}`;

  return (
    <>
      <PageHead title={c.name} sub={<><Pill tone={c.status === "live" ? "good" : "info"}>{CAMPAIGN_STATUS_LABEL[c.status]}</Pill> <Day d={c.startsOn} today={t} /> to <Day d={c.endsOn} today={t} />{c.launchOn && <> · campaign launch <Day d={c.launchOn} today={t} /></>}</>} back={{ href: `${b}/campaigns`, label: "Campaigns" }}>
        {mine.length > 0 && c.status !== "reviewed" && <Link className="btn" href={`${b}/plans/new?campaign=${c.id}`}>Add a channel plan</Link>}
      </PageHead>
      {c.summary && <p className="pre" style={{ marginBottom: 12 }}>{c.summary}</p>}

      {conflicts.length > 0 && (
        <div className="callout bad" role="status" style={{ marginBottom: 8 }}>
          <strong>{conflicts.length} thing{conflicts.length === 1 ? "" : "s"} to sort out</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {conflicts.map((x, i) => (
              <li key={i}>
                {x.text}{" "}
                {x.planIds.length > 0 && x.kind !== "unassigned" && (
                  <Link href={fixLink(x)}>Propose a fix</Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Section title="Channel plans">
        {plans.length === 0 ? (
          <Empty>No channel plans yet.</Empty>
        ) : (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
            {plans.map((p) => (
              <Link key={p.id} href={`${b}/plans/${p.id}`} className={`card update channel-card ${channelClass(p.channel.name)}`}>
                <div className="top">
                  <Channel name={p.channel.name} />
                  <span>{p.agency?.name ?? "Brand team"}</span>
                  <span className="spacer" />
                  {p.scope === "agency_private" ? <span className="tag private">Draft</span> : <Pill tone={p.current.status === "live" ? "good" : undefined}>{PLAN_STATUS_LABEL[p.current.status]}</Pill>}
                </div>
                <h3>{p.current.title}</h3>
                <dl className="kv small" style={{ gridTemplateColumns: "90px 1fr", marginTop: 8 }}>
                  <dt>Objective</dt><dd>{p.current.objective}</dd>
                  <dt>For</dt><dd>{p.current.audience}</dd>
                  <dt>Message</dt><dd>{p.current.message} {p.current.messageLineageId && approved.has(p.current.messageLineageId) ? <Pill tone="good">Approved</Pill> : <Pill tone="warn">Not approved</Pill>}</dd>
                  <dt>Launch</dt><dd><Day d={p.current.launchOn} today={t} /></dd>
                  {p.current.assets && <><dt>Assets</dt><dd>{p.current.assets}</dd></>}
                </dl>
                <p className="by">Version {p.currentVersion}</p>
              </Link>
            ))}
          </div>
        )}
      </Section>

      {otherIdeas.length > 0 && (
        <Section title="Opportunities" action={<Link href={`${b}/opportunities?campaign=${c.id}`}>See all</Link>}>
          <div className="card">
            <ul className="list-plain">
              {otherIdeas.slice(0, 4).map((o) => (
                <li key={o.key}>
                  <div className="item-title">{o.title}</div>
                  <div className="meta-line"><Pill tone="info">{OPPORTUNITY_LABEL[o.kind]}</Pill><span>for {o.plan.channel}</span><Link href={proposeLink(v.brandSlug, o)}>Save as a proposal</Link></div>
                </li>
              ))}
            </ul>
          </div>
        </Section>
      )}

      <Section title="What the plans need from each other">
        <div className="card">
          {dependencies.length === 0 ? (
            <p className="muted small">Nothing recorded.</p>
          ) : (
            <ul className="list-plain">
              {dependencies.map((d) => (
                <li key={d.id}>
                  <div className="item-title">{d.title} {d.status === "done" ? <Pill tone="good">Done</Pill> : !d.ownerChannelId ? <Pill tone="bad">No owner</Pill> : null}</div>
                  <div className="meta-line">
                    <span>Owner: {d.ownerChannel?.name ?? "nobody yet"}</span>
                    {d.neededOn && <span>· needed by <Day d={d.neededOn} today={t} /></span>}
                    {d.neededByPlanId && <span>· for {plans.find((p) => p.id === d.neededByPlanId)?.channel.name ?? "a plan"}</span>}
                  </div>
                  {d.status === "open" && (
                    <div className="actions" style={{ marginTop: 8 }}>
                      {isBrandStaff(v) && (
                        <ActionForm action={changeDependency.bind(null, v.brandSlug, d.id)} submit="Assign" className="actions" buttonClass="btn secondary">
                          <select name="ownerChannelId" defaultValue={d.ownerChannelId ?? ""} aria-label="Owning channel" style={{ width: 180 }}>
                            <option value="">Nobody yet</option>
                            {channels.map((ch) => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
                          </select>
                        </ActionForm>
                      )}
                      {(isBrandStaff(v) || mine.some((m) => m.id === d.ownerChannelId)) && (
                        <ActionForm action={changeDependency.bind(null, v.brandSlug, d.id)} submit="Mark done" className="actions" buttonClass="btn quiet">
                          <input type="hidden" name="status" value="done" />
                        </ActionForm>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <details className="more" style={{ marginTop: 14 }}>
            <summary>Add something a plan needs</summary>
            <ActionForm action={addDependency.bind(null, v.brandSlug, c.id)} submit="Add">
              <input type="hidden" name="key" value={randomUUID()} />
              <Field label="What's needed" name="title"><input id="title" name="title" type="text" required maxLength={200} /></Field>
              <div className="row">
                <Field label="Needed by" name="neededOn" optional><input id="neededOn" name="neededOn" type="date" /></Field>
                <Field label="For which plan" name="neededByPlanId" optional>
                  <select id="neededByPlanId" name="neededByPlanId" defaultValue="">
                    <option value="">Not one plan</option>
                    {plans.map((p) => <option key={p.id} value={p.id}>{p.channel.name}: {p.current.title}</option>)}
                  </select>
                </Field>
              </div>
              {isBrandStaff(v) && (
                <Field label="Owner" name="ownerChannelId" optional hint="Leave empty to flag it as unassigned.">
                  <select id="ownerChannelId" name="ownerChannelId" defaultValue="">
                    <option value="">Nobody yet</option>
                    {channels.map((ch) => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
                  </select>
                </Field>
              )}
            </ActionForm>
          </details>
        </div>
      </Section>

      <div className="cols-2">
        <Section title="Proposals">
          <div className="card">
            {proposals.length === 0 ? <p className="muted small">None yet.</p> : (
              <ul className="list-plain">
                {proposals.map((p) => <li key={p.id}><Link href={`${b}/proposals/${p.id}`}>{p.title}</Link><div className="meta-line">{PROPOSAL_STATUS_LABEL[p.status]}{p.dueOn && <> · decide by <Day d={p.dueOn} today={t} /></>}</div></li>)}
              </ul>
            )}
          </div>
        </Section>
        <Section title="Tasks">
          <div className="card">
            {tasks.length === 0 ? <p className="muted small">None yet.</p> : (
              <ul className="list-plain">
                {tasks.map((k) => <li key={k.id}><Link href={`${b}/tasks/${k.id}`}>{k.title}</Link><div className="meta-line">{TASK_STATUS_LABEL[k.status]}{k.dueOn && <> · due <Day d={k.dueOn} today={t} /></>}</div></li>)}
              </ul>
            )}
          </div>
        </Section>
      </div>

      <Section title="Updates about this campaign">
        <div className="card">
          {updates.length === 0 ? <p className="muted small">No updates tagged to this campaign.</p> : (
            <ul className="list-plain">
              {updates.map((u) => <li key={u.id}><Link href={`${b}/updates/${u.id}`}>{u.title}</Link><div className="meta-line"><Channel name={u.channel.name} /> · {u.owner.name}{u.agency ? `, ${u.agency.name}` : ""} · <Day d={u.observedOn} today={t} /></div></li>)}
            </ul>
          )}
        </div>
      </Section>

      {can(v, "manage_campaigns") && (
        <Section title="Campaign settings">
          <div className="card" style={{ maxWidth: 560 }}>
            <ActionForm action={changeCampaign.bind(null, v.brandSlug, c.id)} submit="Save">
              <div className="row">
                <Field label="Status" name="status">
                  <select id="status" name="status" defaultValue={c.status}>
                    <option value="planning">Planning</option>
                    <option value="live">Live</option>
                    <option value="reviewed">Reviewed</option>
                  </select>
                </Field>
                <Field label="Launch date" name="launchOn"><input id="launchOn" name="launchOn" type="date" defaultValue={c.launchOn ? toDay(c.launchOn) : ""} /></Field>
              </div>
            </ActionForm>
          </div>
        </Section>
      )}
    </>
  );
}
