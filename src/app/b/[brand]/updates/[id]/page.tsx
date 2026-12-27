import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Channel, Day, Field, Section } from "@/components/ui";
import { ScopeTag, scopeExplainer } from "@/components/UpdateCard";
import { postableChannels } from "@/lib/data/channels";
import { RESULT_LABEL, usesOfUpdate } from "@/lib/data/launches";
import { whoItMattersTo } from "@/lib/data/opportunities";
import { proposablePlans } from "@/lib/data/proposals";
import { viewerFor } from "@/lib/access/page";
import { dayOf } from "@/lib/data/shared";
import { ago, formatDay, todayIn } from "@/lib/dates";
import { KIND_LABEL, getUpdate } from "@/lib/data/updates";
import { recordUse, shareWithBrand } from "../actions";

export const metadata: Metadata = { title: "Update" };

type Props = { params: Promise<{ brand: string; id: string }> };

const safeHref = (url: string) => /^https?:\/\//i.test(url);

export default async function UpdatePage({ params }: Props) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const u = await getUpdate(v, id);
  if (!u) notFound();
  const today = todayIn(v.brandTimezone);
  const canShare = u.scope === "agency_private" && u.agencyId !== null && u.agencyId === v.agencyId;
  const shared = u.scope === "brand_shared";
  const [uses, mine, plans, matters] = shared ? await Promise.all([usesOfUpdate(v, u.id), postableChannels(v), proposablePlans(v), whoItMattersTo(v, u)]) : [[], [], [], []];
  const myPlans = plans.filter((p) => mine.some((m) => m.name === p.channel.name));
  const b = `/b/${v.brandSlug}`;

  return (
    <article className="record">
      <Link href={`/b/${v.brandSlug}/updates`} className="small">All updates</Link>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="update">
          <div className="top">
            <Channel name={u.channel.name} slug={u.channel.slug} />
            <span aria-hidden>·</span>
            <span>{KIND_LABEL[u.kind]}</span>
            <span className="spacer" />
            <ScopeTag scope={u.scope} agencyName={u.agency?.name ?? null} />
          </div>
        </div>
        <h1>{u.title}</h1>
        <p className="muted small">{scopeExplainer(u.scope, u.agency?.name ?? null, v.brandName)}</p>
        <p className="body">{u.body}</p>
        <dl>
          <dt>Posted by</dt>
          <dd>{u.owner.name}{u.agency ? `, ${u.agency.name}` : ", brand team"}</dd>
          <dt>Seen on</dt>
          <dd>{formatDay(u.observedOn, today)} ({ago(u.observedOn, today)})</dd>
          {u.campaign && (
            <>
              <dt>Campaign</dt>
              <dd><Link href={`${b}/campaigns/${u.campaign.id}`}>{u.campaign.name}</Link></dd>
            </>
          )}
          {u.audience && (
            <>
              <dt>Who it&apos;s about</dt>
              <dd>{u.audience}</dd>
            </>
          )}
          {u.datasetVersion && (
            <>
              <dt>Dataset version</dt>
              <dd>{u.datasetVersion}</dd>
            </>
          )}
          <dt>Last updated</dt>
          <dd><Day d={dayOf(v, u.updatedAt)} today={today} /></dd>
          <dt>Source</dt>
          <dd>
            {u.sourceRef}
            {u.sourceUrl && safeHref(u.sourceUrl) && (
              <>
                {" · "}
                <a href={u.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">Open source</a>
              </>
            )}
          </dd>
        </dl>
        {canShare && (
          <form action={shareWithBrand.bind(null, v.brandSlug, u.id)} style={{ marginTop: 22 }}>
            <SubmitButton className="btn secondary" pendingText="Sharing…">Share with everyone on {v.brandName}</SubmitButton>
          </form>
        )}
        {shared && myPlans.length > 0 && (
          <div className="actions" style={{ marginTop: 18 }}>
            <Link className="btn secondary" href={`${b}/proposals/new?plan=${myPlans[0].id}&sources=${u.id}&title=${encodeURIComponent(`Act on: ${u.title}`.slice(0, 140))}`}>Propose a change to my plan based on this</Link>
          </div>
        )}
      </div>

      {shared && u.kind !== "planned" && (
        <Section title="Who this matters to">
          <div className="card">
            {matters.length === 0 ? <p className="muted small">It doesn&apos;t touch another team&apos;s current plans.</p> : (
              <ul className="list-plain">
                {matters.map((m) => (
                  <li key={m.planId}>
                    <div className="item-title"><Channel name={m.channel} slug={m.channelSlug} /> <Link href={`${b}/plans/${m.planId}`}>{m.title}</Link></div>
                    <div className="meta-line">
                      <span>{m.part ? <>It touches this part of the plan: &quot;{m.part}&quot;</> : "It touches what this plan is about"}</span>
                      {m.mine && <Link href={`${b}/proposals/new?plan=${m.planId}&sources=${u.id}&title=${encodeURIComponent(`Act on: ${u.title}`.slice(0, 140))}`}>Propose a change</Link>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="small muted" style={{ marginTop: 10 }}>Worked out from what the update and each plan say, so check before you act.</p>
          </div>
        </Section>
      )}

      {shared && (
        <Section title="Who has used this">
          <div className="card">
            {uses.length === 0 ? (
              <p className="muted small">No team has recorded using this yet.</p>
            ) : (
              <ul className="list-plain">
                {uses.map((x) => (
                  <li key={x.id}>
                    <div className="item-title">{x.channel.name}: {x.action}</div>
                    <div className="meta-line">
                      <Day d={x.usedOn} today={today} />
                      {x.proposal && <Link href={`${b}/proposals/${x.proposal.id}`}>Proposal: {x.proposal.title}</Link>}
                      {x.outcome ? <span>Result: {RESULT_LABEL[x.outcome.result]}</span> : <span>No reviewed result yet</span>}
                      <Link href={`${b}/learning/${x.id}`}>Full trail</Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {mine.length > 0 && (
              <details className="more" style={{ marginTop: 14 }}>
                <summary>Record that your team used this</summary>
                <ActionForm action={recordUse.bind(null, v.brandSlug, u.id)} submit="Record">
                  <input type="hidden" name="key" value={randomUUID()} />
                  <div className="row">
                    <Field label="Your channel" name="channelId">
                      <select id="channelId" name="channelId" defaultValue={mine.length === 1 ? mine[0].id : ""} required>
                        {mine.length > 1 && <option value="" disabled>Choose…</option>}
                        {mine.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </Field>
                    <Field label="Which plan" name="planId" optional>
                      <select id="planId" name="planId" defaultValue="">
                        <option value="">Not a plan</option>
                        {myPlans.map((p) => <option key={p.id} value={p.id}>{p.channel.name}: {p.versions[0]?.title}</option>)}
                      </select>
                    </Field>
                  </div>
                  <Field label="What you did with it" name="action"><textarea id="action" name="action" required maxLength={1000} style={{ minHeight: 70 }} /></Field>
                </ActionForm>
              </details>
            )}
          </div>
        </Section>
      )}
    </article>
  );
}
