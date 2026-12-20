import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, Empty, Field, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { toDay } from "@/lib/dates";
import { CAMPAIGN_STATUS_LABEL, listCampaigns } from "@/lib/data/campaigns";
import { today as todayOf } from "@/lib/data/shared";
import { newCampaign } from "./actions";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const campaigns = await listCampaigns(v);
  return (
    <>
      <PageHead title="Campaigns" sub="Each campaign shows every channel's plan side by side, what each one needs from the others, and anything that clashes." />
      {campaigns.length === 0 ? (
        <Empty>No campaigns yet.</Empty>
      ) : (
        <div className="stack">
          {campaigns.map((c) => (
            <Link key={c.id} href={`/b/${v.brandSlug}/campaigns/${c.id}`} className="card update">
              <div className="top">
                <Pill tone={c.status === "live" ? "good" : c.status === "planning" ? "info" : undefined}>{CAMPAIGN_STATUS_LABEL[c.status]}</Pill>
                <span><Day d={c.startsOn} today={t} /> to <Day d={c.endsOn} today={t} /></span>
                {c.launchOn && <span>· launches <Day d={c.launchOn} today={t} /></span>}
              </div>
              <h3>{c.name}</h3>
              {c.summary && <p className="excerpt">{c.summary}</p>}
              <p className="by">{c.plans.length ? `Plans: ${[...new Set(c.plans.map((p) => p.channel.name))].join(", ")}` : "No channel plans yet"}</p>
            </Link>
          ))}
        </div>
      )}
      {can(v, "manage_campaigns") && (
        <Section title="Start a campaign">
          <div className="card" style={{ maxWidth: 720 }}>
            <ActionForm action={newCampaign.bind(null, v.brandSlug)} submit="Start campaign">
              <input type="hidden" name="key" value={randomUUID()} />
              <Field label="Name" name="name"><input id="name" name="name" type="text" required maxLength={140} /></Field>
              <Field label="What it's for" name="summary" optional><textarea id="summary" name="summary" maxLength={2000} style={{ minHeight: 80 }} /></Field>
              <div className="row">
                <Field label="Starts" name="startsOn"><input id="startsOn" name="startsOn" type="date" defaultValue={toDay(t)} required /></Field>
                <Field label="Ends" name="endsOn"><input id="endsOn" name="endsOn" type="date" required /></Field>
              </div>
              <Field label="Launch date" name="launchOn" optional hint="Channel plans are checked against this date."><input id="launchOn" name="launchOn" type="date" /></Field>
            </ActionForm>
          </div>
        </Section>
      )}
    </>
  );
}
