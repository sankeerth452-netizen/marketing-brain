import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ArrowUpRight } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Channel, Day, Empty, Field, PageHead, Pill, safeHref, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { allowedScopes } from "@/lib/access/viewer";
import { ago, toDay } from "@/lib/dates";
import { listCampaigns } from "@/lib/data/campaigns";
import { postableChannels } from "@/lib/data/channels";
import { today as todayOf } from "@/lib/data/shared";
import { listInsights } from "@/lib/data/updates";
import { addInsight } from "./actions";

export const metadata: Metadata = { title: "Market insights" };

export default async function InsightsPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const [insights, channels, campaigns] = await Promise.all([listInsights(v), postableChannels(v), listCampaigns(v)]);
  const scopes = allowedScopes(v).filter((s) => s !== "finance_restricted");
  const b = `/b/${v.brandSlug}`;

  return (
    <>
      <PageHead title="Market insights" sub="Dated evidence from the market, where it came from, and what the brand could do about it." />

      {insights.length === 0 ? (
        <Empty>No market insights yet. Add one below, or connect the Brand Assistant feed on the Data sources page.</Empty>
      ) : (
        <div className="stack-cards">
          {insights.map((i) => (
            <article key={i.id} className="card insight">
              <div className="insight-meta">
                <Channel name={i.channel.name} slug={i.channel.slug} />
                <span aria-hidden>·</span>
                <span><Day d={i.observedOn} today={t} /> <span className="muted">({ago(i.observedOn, t)})</span></span>
                {i.origin === "brand_assistant" && <Pill tone="info">From Brand Assistant</Pill>}
                {i.scope === "agency_private" && <Pill tone="warn">Draft, only {i.agency?.name}</Pill>}
              </div>
              <h3><Link href={`${b}/updates/${i.id}`}>{i.title}</Link></h3>
              <p className="pre">{i.body}</p>
              {i.response && (
                <div className="response">
                  <span className="label-inline">Suggested response</span>
                  <p>{i.response}</p>
                </div>
              )}
              <p className="by">
                {i.sourceRef}
                {i.datasetVersion && <> · dataset {i.datasetVersion}</>}
                {safeHref(i.sourceUrl) && (<> · <a href={i.sourceUrl!} target="_blank" rel="noopener noreferrer nofollow">See the evidence<ArrowUpRight aria-hidden className="inline-icon" /></a></>)}
                {i.campaign && (<> · <Link href={`${b}/campaigns/${i.campaign.id}`}>{i.campaign.name}</Link></>)}
                {" · "}{i.agency?.name ?? "Brand team"}, {i.owner.name}
              </p>
            </article>
          ))}
        </div>
      )}

      {channels.length > 0 && (
        <Section title="Add a market insight">
          <details className="card more">
            <summary>Record something you saw in the market</summary>
            <ActionForm action={addInsight.bind(null, v.brandSlug)} submit="Add insight">
              <input type="hidden" name="key" value={randomUUID()} />
              <div className="row">
                <Field label="Your channel" name="in-channel">
                  <select id="in-channel" name="channelId" required defaultValue={v.defaultChannelId && channels.some((c) => c.id === v.defaultChannelId) ? v.defaultChannelId : channels[0].id}>
                    {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label="Seen on" name="in-date"><input id="in-date" name="observedOn" type="date" required max={toDay(t)} defaultValue={toDay(t)} /></Field>
              </div>
              <Field label="What you saw, in a line" name="in-title"><input id="in-title" name="title" type="text" required maxLength={140} placeholder="e.g. Searches for linen shirts are rising early" /></Field>
              <Field label="The detail, and what you compared it with" name="in-body" hint="Say the period you compared, so others can judge it."><textarea id="in-body" name="body" required maxLength={5000} /></Field>
              <div className="row">
                <Field label="Source and market" name="in-source"><input id="in-source" name="sourceRef" type="text" required maxLength={200} placeholder="e.g. Google Trends, Australia" /></Field>
                <Field label="Link to the evidence" name="in-url" optional><input id="in-url" name="sourceUrl" type="url" placeholder="https://" /></Field>
              </div>
              <Field label="Suggested response" name="in-response" optional><textarea id="in-response" name="response" maxLength={2000} placeholder="What the brand could do about it" /></Field>
              <div className="row">
                <Field label="Campaign" name="in-campaign" optional>
                  <select id="in-campaign" name="campaignId" defaultValue="">
                    <option value="">Brand-wide</option>
                    {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label="Who can see it" name="in-scope">
                  <select id="in-scope" name="scope" defaultValue="brand_shared">
                    {scopes.map((s) => <option key={s} value={s}>{s === "agency_private" ? `Only ${v.agencyName} (a draft)` : `Everyone on ${v.brandName}`}</option>)}
                  </select>
                </Field>
              </div>
            </ActionForm>
          </details>
        </Section>
      )}
    </>
  );
}
