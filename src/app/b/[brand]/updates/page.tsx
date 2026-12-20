import type { Metadata } from "next";
import Link from "next/link";
import { UpdateCard } from "@/components/UpdateCard";
import { Day } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { todayIn } from "@/lib/dates";
import { listCampaigns } from "@/lib/data/campaigns";
import { listChannelCover } from "@/lib/data/channels";
import { channelFreshness, listUpdates } from "@/lib/data/updates";

export const metadata: Metadata = { title: "Updates" };

type Props = { params: Promise<{ brand: string }>; searchParams: Promise<{ channel?: string; campaign?: string; q?: string }> };

export default async function UpdatesPage({ params, searchParams }: Props) {
  const v = await viewerFor((await params).brand);
  const { channel, campaign, q } = await searchParams;
  const [channels, campaigns, freshness] = await Promise.all([listChannelCover(v), listCampaigns(v), channelFreshness(v)]);
  const active = channels.find((c) => c.slug === channel)?.slug;
  const activeCampaign = campaigns.find((c) => c.id === campaign)?.id;
  const updates = await listUpdates(v, { channel: active, campaignId: activeCampaign, q: q?.slice(0, 100) });
  const today = todayIn(v.brandTimezone);
  const base = `/b/${v.brandSlug}/updates`;
  const quiet = freshness.filter((f) => f.state !== "fresh" || f.quietPlans.length);
  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ channel: active, campaign: activeCampaign, q, ...o }).filter(([, x]) => x) as [string, string][]);
    return p.size ? `${base}?${p}` : base;
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Updates</h1>
          <p className="sub">What each channel is seeing, newest first. You only see what has been shared with you.</p>
        </div>
        <Link className="btn" href={`${base}/new`}>Post an update</Link>
      </div>

      {quiet.length > 0 && (
        <div className="callout warn" style={{ marginBottom: 18 }}>
          <strong>Gone quiet</strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {quiet.map((f) => (
              <li key={f.channelId}>
                {f.state === "missing" ? <>{f.channelName} ({f.team}) hasn&apos;t shared an update yet.</> : f.state === "stale" ? <>{f.channelName} ({f.team}) last shared <Day d={f.lastSharedOn} today={today} withAgo />.</> : <>{f.channelName} ({f.team}):</>}
                {f.quietPlans.map((p) => <span key={p.planId}> No update since &quot;<Link href={`/b/${v.brandSlug}/plans/${p.planId}`}>{p.title}</Link>&quot; started.</span>)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <nav className="chips" aria-label="Filter by channel">
        <Link className="chip" href={qs({ channel: "" })} aria-current={!active ? "true" : undefined}>All channels</Link>
        {channels.map((c) => {
          const f = freshness.find((x) => x.slug === c.slug);
          return (
            <Link key={c.id} className="chip" href={qs({ channel: c.slug })} aria-current={active === c.slug ? "true" : undefined}>
              {c.name}{f && f.state !== "fresh" ? " · quiet" : ""}
            </Link>
          );
        })}
      </nav>
      <form method="get" className="actions" style={{ marginBottom: 18 }}>
        {active && <input type="hidden" name="channel" value={active} />}
        <select name="campaign" defaultValue={activeCampaign ?? ""} aria-label="Campaign" style={{ width: 240 }}>
          <option value="">Any campaign</option>
          {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input type="search" name="q" defaultValue={q} placeholder="Search titles and details" aria-label="Search" style={{ width: 260 }} />
        <button className="btn secondary" type="submit">Filter</button>
        {(activeCampaign || q) && <Link href={qs({ campaign: "", q: "" })} className="small">Clear</Link>}
      </form>
      {updates.length === 0 ? (
        <div className="card empty">Nothing here yet.</div>
      ) : (
        <div className="stack">
          {updates.map((u) => (
            <UpdateCard key={u.id} u={u} brandSlug={v.brandSlug} today={today} />
          ))}
        </div>
      )}
    </>
  );
}
