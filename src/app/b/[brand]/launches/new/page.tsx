import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Field, PageHead } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { toDay } from "@/lib/dates";
import { listCampaigns } from "@/lib/data/campaigns";
import { brandPeople, today as todayOf } from "@/lib/data/shared";
import { newLaunch } from "../actions";

export const metadata: Metadata = { title: "Record a change" };

export default async function NewLaunchPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const [campaigns, people] = await Promise.all([listCampaigns(v), brandPeople(v)]);
  return (
    <>
      <PageHead title="Record a measurable change" sub="One change you'll measure, such as a new page or a rewritten ad. Several tasks can sit under it." back={{ href: `/b/${v.brandSlug}/launches`, label: "Launches and results" }} />
      <div className="card" style={{ maxWidth: 720 }}>
        <ActionForm action={newLaunch.bind(null, v.brandSlug)} submit="Save">
          <input type="hidden" name="key" value={randomUUID()} />
          <Field label="The change" name="title"><input id="title" name="title" type="text" required maxLength={200} placeholder="e.g. Linen care guide page" /></Field>
          <Field label="What it affects" name="targets" hint="Pages (starting with /), page groups or campaign IDs, one per line."><textarea id="targets" name="targets" required style={{ minHeight: 70 }} placeholder={"/linen-care"} /></Field>
          <div className="row">
            <Field label="Success measure" name="kpi"><input id="kpi" name="kpi" type="text" required maxLength={200} placeholder="e.g. Organic landing-page sessions" /></Field>
            <Field label="Figure to compare" name="metric">
              <select id="metric" name="metric" defaultValue="sessions">
                <option value="sessions">Visits (sessions)</option>
                <option value="conversions">Key events (conversions)</option>
                <option value="clicks">Clicks from Google Search</option>
                <option value="impressions">Appearances in Google Search</option>
              </select>
            </Field>
          </div>
          <div className="row">
            <Field label="Good looks like" name="direction">
              <select id="direction" name="direction" defaultValue="up"><option value="up">The figure going up</option><option value="down">The figure going down</option></select>
            </Field>
            <Field label="How to compare" name="comparison">
              <select id="comparison" name="comparison" defaultValue="before_after"><option value="before_after">Before and after on the same pages</option><option value="new_page">A new page (no before)</option></select>
            </Field>
          </div>
          <div className="row">
            <Field label="Went live on" name="releasedOn" optional hint="Leave empty until it's live."><input id="releasedOn" name="releasedOn" type="date" max={toDay(todayOf(v))} /></Field>
            <Field label="Review on" name="reviewOn" optional hint="Four weeks after release if empty."><input id="reviewOn" name="reviewOn" type="date" /></Field>
          </div>
          <div className="row">
            <Field label="Campaign" name="campaignId" optional>
              <select id="campaignId" name="campaignId" defaultValue=""><option value="">None</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </Field>
            <Field label="Who's making the change" name="implementerId" optional>
              <select id="implementerId" name="implementerId" defaultValue=""><option value="">Not decided</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.agencyName ? ` (${p.agencyName})` : ""}</option>)}</select>
            </Field>
          </div>
        </ActionForm>
      </div>
    </>
  );
}
