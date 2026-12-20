import type { Metadata } from "next";
import Link from "next/link";
import { Empty, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { isBrandStaff } from "@/lib/access/viewer";
import { listCampaigns } from "@/lib/data/campaigns";
import { findOpportunities, OPPORTUNITY_LABEL, proposeLink, type OpportunityKind } from "@/lib/data/opportunities";

export const metadata: Metadata = { title: "Opportunities" };

const TONE: Record<OpportunityKind, "info" | "good" | "warn" | "bad"> = { test_finding: "info", reuse_asset: "good", coordinate_audience: "warn", resolve_conflict: "bad" };

export default async function OpportunitiesPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ campaign?: string; kind?: string }> }) {
  const v = await viewerFor((await params).brand);
  const q = await searchParams;
  const campaigns = (await listCampaigns(v)).filter((c) => c.status !== "reviewed");
  const campaignId = campaigns.find((c) => c.id === q.campaign)?.id;
  const all = await findOpportunities(v, { campaignId, limit: 60 });
  const kind = (Object.keys(OPPORTUNITY_LABEL) as OpportunityKind[]).find((k) => k === q.kind);
  const list = kind ? all.filter((o) => o.kind === kind) : all;
  const b = `/b/${v.brandSlug}`;
  const link = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ campaign: campaignId, kind, ...o }).filter(([, x]) => x) as [string, string][]);
    return p.size ? `${b}/opportunities?${p}` : `${b}/opportunities`;
  };
  return (
    <>
      <PageHead title="Opportunities" sub={isBrandStaff(v) ? "Ideas worked out from what every team has shared: findings another channel could try, work that could be reused, teams reaching the same people, and clashes to sort out. Save one as a proposal to put it to a decision." : `Ideas for ${v.agencyName}'s plans, worked out from what the other teams have shared. Save one as a proposal to put it to a decision.`} />
      <nav className="chips" aria-label="Filter by kind">
        <Link className="chip" href={link({ kind: "" })} aria-current={!kind ? "true" : undefined}>All ({all.length})</Link>
        {(Object.keys(OPPORTUNITY_LABEL) as OpportunityKind[]).map((k) => (
          <Link key={k} className="chip" href={link({ kind: k })} aria-current={kind === k ? "true" : undefined}>{OPPORTUNITY_LABEL[k]} ({all.filter((o) => o.kind === k).length})</Link>
        ))}
      </nav>
      {campaigns.length > 1 && (
        <form method="get" className="actions" style={{ marginBottom: 16 }}>
          {kind && <input type="hidden" name="kind" value={kind} />}
          <select name="campaign" defaultValue={campaignId ?? ""} aria-label="Campaign" style={{ width: 260 }}>
            <option value="">Every live campaign</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn secondary" type="submit">Show</button>
        </form>
      )}
      {list.length === 0 ? (
        <Empty>No suggestions right now. They appear as teams share findings and plans.</Empty>
      ) : (
        <div className="stack">
          {list.map((o) => (
            <div key={o.key} className="card">
              <div className="meta-line" style={{ marginTop: 0 }}>
                <Pill tone={TONE[o.kind]}>{OPPORTUNITY_LABEL[o.kind]}</Pill>
                <span>for {o.plan.channel}: <Link href={`${b}/plans/${o.plan.id}`}>{o.plan.title}</Link></span>
                <span>· <Link href={`${b}/campaigns/${o.campaign.id}`}>{o.campaign.name}</Link></span>
              </div>
              <h3 style={{ margin: "8px 0 4px", fontSize: 16 }}>{o.title}</h3>
              <p className="small">{o.why}</p>
              <div className="actions" style={{ marginTop: 10 }}>
                <Link className="btn secondary" href={proposeLink(v.brandSlug, o)}>Save as a proposal</Link>
                {o.sourceIds[0] && <Link href={`${b}/updates/${o.sourceIds[0]}`} className="small">Open the finding</Link>}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="small muted" style={{ marginTop: 18 }}>Suggestions are worked out with simple matching on the words records share, so check them before you act. Once saved as a proposal, a suggestion isn&apos;t shown again.</p>
    </>
  );
}
