import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Day, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { canEditPlan, getPlan, PLAN_STATUS_LABEL } from "@/lib/data/campaigns";
import { brandPeople, namesFor, today as todayOf, dayOf } from "@/lib/data/shared";
import { approvedMessages } from "@/lib/data/strategy";
import { editPlan, sharePlanWithBrand } from "../../campaigns/actions";
import { PlanFields } from "../PlanFields";

export const metadata: Metadata = { title: "Channel plan" };

export default async function PlanPage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const p = await getPlan(v, id);
  if (!p) notFound();
  const t = todayOf(v);
  const [messages, people] = await Promise.all([approvedMessages(v), brandPeople(v)]);
  const names = await namesFor(v, [...p.versions.map((x) => x.createdById), p.current.ownerId]);
  const cur = p.current;
  const b = `/b/${v.brandSlug}`;
  const editable = canEditPlan(v, p) && p.campaign.status !== "reviewed";
  const approved = messages.some((m) => m.lineageId === cur.messageLineageId);

  return (
    <>
      <PageHead title={cur.title} sub={<>{p.channel.name} · {p.agency?.name ?? "Brand team"} · {p.campaign.name} · version {p.currentVersion}</>} back={{ href: `${b}/campaigns/${p.campaign.id}`, label: p.campaign.name }}>
        {p.scope === "brand_shared" && p.campaign.status !== "reviewed" && <Link className="btn secondary" href={`${b}/proposals/new?plan=${p.id}`}>Propose a change</Link>}
      </PageHead>
      {p.scope === "agency_private" && (
        <div className="callout warn" style={{ marginBottom: 16 }}>
          A draft: only {p.agency?.name} can see it.
          {v.agencyId === p.agencyId && (
            <div style={{ marginTop: 8 }}><ActionForm action={sharePlanWithBrand.bind(null, v.brandSlug, p.id)} submit={`Share with everyone on ${v.brandName}`} buttonClass="btn secondary" className="actions" /></div>
          )}
        </div>
      )}
      <div className="card">
        <dl className="kv">
          <dt>Status</dt><dd><Pill tone={cur.status === "live" ? "good" : undefined}>{PLAN_STATUS_LABEL[cur.status]}</Pill></dd>
          <dt>Objective</dt><dd>{cur.objective}</dd>
          <dt>Who it&apos;s for</dt><dd>{cur.audience}</dd>
          <dt>Message</dt><dd>{cur.message} {approved ? <Pill tone="good">Approved brand message</Pill> : <Pill tone="warn">Not an approved message</Pill>}</dd>
          <dt>Runs</dt><dd><Day d={cur.startsOn} today={t} /> to <Day d={cur.endsOn} today={t} /></dd>
          <dt>Launch</dt><dd><Day d={cur.launchOn} today={t} />{p.campaign.launchOn && cur.launchOn && cur.launchOn.getTime() !== p.campaign.launchOn.getTime() && <> <Pill tone="bad">Campaign launches <Day d={p.campaign.launchOn} today={t} /></Pill></>}</dd>
          <dt>Assets</dt><dd>{cur.assets || <span className="muted">none listed</span>}</dd>
          <dt>Owner</dt><dd>{names.get(cur.ownerId) ?? "Unknown"}</dd>
        </dl>
        {cur.brief && <><h3 style={{ marginTop: 18 }}>Brief</h3><p className="pre" style={{ marginTop: 6 }}>{cur.brief}</p></>}
      </div>

      <Section title="History">
        <ol className="timeline">
          {p.versions.map((x) => (
            <li key={x.id}>
              <div className="item-title">Version {x.version}: {x.changeNote} {x.version === p.currentVersion && <Pill tone="good">Current</Pill>}</div>
              <div className="meta-line">
                {names.get(x.createdById) ?? "Someone"} · <Day d={dayOf(v, x.createdAt)} today={t} />
                {x.proposalId && <Link href={`${b}/proposals/${x.proposalId}`}>From an approved proposal</Link>}
              </div>
            </li>
          ))}
        </ol>
      </Section>

      {editable && (
        <Section title="Change this plan">
          <details className="card more">
            <summary>Edit and save as a new version</summary>
            <ActionForm action={editPlan.bind(null, v.brandSlug, p.id, p.currentVersion)} submit="Save new version">
              <PlanFields current={cur} messages={messages} people={people} requireNote />
            </ActionForm>
          </details>
        </Section>
      )}
    </>
  );
}
