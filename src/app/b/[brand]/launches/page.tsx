import type { Metadata } from "next";
import Link from "next/link";
import { Day, Empty, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { listLaunches, RESULT_LABEL } from "@/lib/data/launches";
import { today as todayOf } from "@/lib/data/shared";

export const metadata: Metadata = { title: "Launches and results" };

export default async function LaunchesPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const launches = await listLaunches(v);
  const b = `/b/${v.brandSlug}`;
  const state = (l: (typeof launches)[number]) =>
    l.outcome ? <Pill tone={l.outcome.result === "gain" ? "good" : l.outcome.result === "decline" ? "bad" : "warn"}>{RESULT_LABEL[l.outcome.result]}</Pill>
    : !l.releasedOn ? <Pill>Not released</Pill>
    : l.reviewOn && l.reviewOn <= t ? <Pill tone="bad">Review due</Pill>
    : <Pill tone="info">Measuring</Pill>;
  return (
    <>
      <PageHead title="Launches and results" sub="Each measurable change: what it affects, how it's measured, when it went live and what happened.">
        <Link className="btn" href={`${b}/launches/new`}>Record a change</Link>
      </PageHead>
      {launches.length === 0 ? <Empty>No launches yet.</Empty> : (
        <table className="list">
          <thead><tr><th style={{ width: "38%" }}>Change</th><th>Measured by</th><th>Released</th><th>Review</th><th>Result</th></tr></thead>
          <tbody>
            {launches.map((l) => (
              <tr key={l.id}>
                <td><Link href={`${b}/launches/${l.id}`}>{l.title}</Link><div className="small muted">{l.targets.join(", ")}</div></td>
                <td className="small">{l.kpi}</td>
                <td><Day d={l.releasedOn} today={t} /></td>
                <td><Day d={l.reviewOn} today={t} /></td>
                <td>{state(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
