import type { Metadata } from "next";
import Link from "next/link";
import { Day, Empty, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { parseDay, toDay } from "@/lib/dates";
import { crossChannelUses, RESULT_LABEL } from "@/lib/data/launches";
import { addDays, today as todayOf } from "@/lib/data/shared";

export const metadata: Metadata = { title: "Who learned from whom" };

export default async function LearningPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const q = await searchParams;
  const monthStart = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1));
  const from = parseDay(q.from ?? "") ?? monthStart;
  const to = parseDay(q.to ?? "") ?? t;
  const uses = await crossChannelUses(v, from, to);
  const b = `/b/${v.brandSlug}`;
  const byChannel = new Map<string, number>();
  for (const u of uses) byChannel.set(u.channel.name, (byChannel.get(u.channel.name) ?? 0) + 1);
  return (
    <>
      <PageHead title="Who learned from whom" sub="Which channels changed their plans because of another team's finding, with the trail back to the original finding and what happened." />
      <form method="get" className="card actions" style={{ marginBottom: 18 }}>
        <label className="small" htmlFor="from" style={{ fontWeight: 600 }}>From</label>
        <input id="from" name="from" type="date" defaultValue={toDay(from)} style={{ width: 170 }} />
        <label className="small" htmlFor="to" style={{ fontWeight: 600 }}>to</label>
        <input id="to" name="to" type="date" defaultValue={toDay(to)} style={{ width: 170 }} />
        <button className="btn secondary" type="submit">Show</button>
        <Link className="small" href={`${b}/learning`}>This month</Link>
        <Link className="small" href={`${b}/learning?from=${toDay(addDays(t, -90))}`}>Last 90 days</Link>
      </form>
      {uses.length === 0 ? (
        <Empty>No team recorded using another team&apos;s finding in this period.</Empty>
      ) : (
        <>
          <p style={{ marginBottom: 14 }}>
            <strong>{byChannel.size} channel{byChannel.size === 1 ? "" : "s"}</strong> changed plans because of another team&apos;s finding: {[...byChannel.entries()].map(([c, k]) => `${c} (${k})`).join(", ")}.
          </p>
          <div className="stack">
            {uses.map((u) => (
              <div key={u.id} className="card">
                <div className="meta-line"><Day d={u.usedOn} today={t} /> · {u.channel.name} used a finding from {u.update.channel.name}{u.update.agency ? ` (${u.update.agency.name})` : ""}</div>
                <div className="item-title" style={{ marginTop: 4 }}>{u.action}</div>
                <div className="meta-line">
                  Finding: <Link href={`${b}/updates/${u.update.id}`}>{u.update.title}</Link> (seen <Day d={u.update.observedOn} today={t} />)
                </div>
                <div className="actions" style={{ marginTop: 8 }}>
                  {u.outcome ? <Pill tone={u.outcome.result === "gain" ? "good" : u.outcome.result === "decline" ? "bad" : "warn"}>{RESULT_LABEL[u.outcome.result]}</Pill> : <Pill>No result yet</Pill>}
                  <Link href={`${b}/learning/${u.id}`}>See the full trail</Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
