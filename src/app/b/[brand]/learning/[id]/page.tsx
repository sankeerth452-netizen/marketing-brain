import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Channel, Day, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { RESULT_LABEL, traceUse } from "@/lib/data/launches";
import { PROPOSAL_STATUS_LABEL } from "@/lib/data/proposals";
import { today as todayOf, dayOf } from "@/lib/data/shared";
import { TASK_STATUS_LABEL } from "@/lib/data/tasks";

export const metadata: Metadata = { title: "Trail" };

export default async function TracePage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const tr = await traceUse(v, id);
  if (!tr) notFound();
  const t = todayOf(v);
  const b = `/b/${v.brandSlug}`;
  return (
    <>
      <PageHead title="From finding to result" sub={`How ${tr.channel.name} used a finding from ${tr.update.channel.name}.`} back={{ href: `${b}/learning`, label: "Who learned from whom" }} />
      <ol className="timeline card" style={{ paddingTop: 18, paddingBottom: 4 }}>
        <li>
          <div className="item-title">The finding</div>
          <div><Link href={`${b}/updates/${tr.update.id}`}>{tr.update.title}</Link></div>
          <div className="meta-line"><Channel name={tr.update.channel.name} />{tr.update.agency ? `, ${tr.update.agency.name}` : ", brand team"} · seen <Day d={tr.update.observedOn} today={t} /> · {tr.update.sourceRef}</div>
        </li>
        <li>
          <div className="item-title">What {tr.channel.name} did</div>
          <div>{tr.action}</div>
          <div className="meta-line"><Day d={tr.usedOn} today={t} /></div>
        </li>
        {tr.proposal && (
          <li>
            <div className="item-title">The proposal</div>
            <div><Link href={`${b}/proposals/${tr.proposal.id}`}>{tr.proposal.title}</Link></div>
            <div className="meta-line">{PROPOSAL_STATUS_LABEL[tr.proposal.status]}</div>
          </li>
        )}
        {tr.planVersion && (
          <li>
            <div className="item-title">The plan change</div>
            <div><Link href={`${b}/plans/${tr.planVersion.planId}`}>Version {tr.planVersion.version}</Link>: {tr.planVersion.changeNote}</div>
            <div className="meta-line"><Day d={dayOf(v, tr.planVersion.createdAt)} today={t} /></div>
          </li>
        )}
        {tr.proposal?.task && (
          <li>
            <div className="item-title">The work</div>
            <div><Link href={`${b}/tasks/${tr.proposal.task.id}`}>{tr.proposal.task.title}</Link></div>
            <div className="meta-line">{TASK_STATUS_LABEL[tr.proposal.task.status]}</div>
          </li>
        )}
        {tr.launch && (
          <li>
            <div className="item-title">The release</div>
            <div><Link href={`${b}/launches/${tr.launch.id}`}>{tr.launch.title}</Link></div>
            <div className="meta-line">{tr.launch.releasedOn ? <>Live <Day d={tr.launch.releasedOn} today={t} /></> : "Not released yet"}</div>
          </li>
        )}
        <li>
          <div className="item-title">What happened</div>
          {tr.outcome ? (
            <>
              <div><Pill tone={tr.outcome.result === "gain" ? "good" : tr.outcome.result === "decline" ? "bad" : "warn"}>{RESULT_LABEL[tr.outcome.result]}</Pill> {tr.outcome.summary}</div>
              {tr.outcome.caveat && <div className="meta-line">Caveat: {tr.outcome.caveat}</div>}
            </>
          ) : <div className="muted">No reviewed result yet.</div>}
        </li>
      </ol>
    </>
  );
}
