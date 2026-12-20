import type { Metadata } from "next";
import Link from "next/link";
import type { ProposalStatus } from "@prisma/client";
import { Day, Empty, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { listProposals, myOpenDecisions, PROPOSAL_STATUS_LABEL } from "@/lib/data/proposals";
import { tone } from "./tone";
import { today as todayOf } from "@/lib/data/shared";

export const metadata: Metadata = { title: "Proposals" };

const TABS: { key: string; label: string; status: ProposalStatus[] }[] = [
  { key: "open", label: "Waiting for a decision", status: ["pending", "deferred"] },
  { key: "draft", label: "Drafts", status: ["draft"] },
  { key: "agreed", label: "Agreed", status: ["accepted", "amended"] },
  { key: "dismissed", label: "Dismissed", status: ["dismissed"] },
];

export default async function ProposalsPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ tab?: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const wanted = (await searchParams).tab;
  const tab = TABS.find((x) => x.key === wanted) ?? TABS[0];
  const [list, mine] = await Promise.all([listProposals(v, { status: tab.status }), myOpenDecisions(v)]);
  const b = `/b/${v.brandSlug}`;
  return (
    <>
      <PageHead title="Proposals" sub="Suggested changes to a plan, with the findings behind them. The decision owner accepts, amends, defers or dismisses; dismissed ideas stay visible.">
        <Link className="btn" href={`${b}/proposals/new`}>Propose a change</Link>
      </PageHead>
      {mine.length > 0 && <p className="callout" style={{ marginBottom: 16 }}>{mine.length} proposal{mine.length === 1 ? " is" : "s are"} waiting for your decision.</p>}
      <nav className="tabs">
        {TABS.map((x) => <Link key={x.key} href={`${b}/proposals?tab=${x.key}`} aria-current={x.key === tab.key ? "true" : undefined}>{x.label}</Link>)}
      </nav>
      {list.length === 0 ? (
        <Empty>Nothing here.</Empty>
      ) : (
        <div className="stack">
          {list.map((p) => (
            <Link key={p.id} href={`${b}/proposals/${p.id}`} className="card update">
              <div className="top">
                <Pill tone={tone(p.status)}>{PROPOSAL_STATUS_LABEL[p.status]}</Pill>
                {p.campaign && <span>{p.campaign.name}</span>}
                <span>· from {p.agency?.name ?? "the brand team"}</span>
                {p.dueOn && p.status !== "draft" && !["accepted", "amended", "dismissed"].includes(p.status) && <span>· decide by <Day d={p.dueOn} today={t} /></span>}
                {mine.some((m) => m.id === p.id) && <Pill tone="info">Your decision</Pill>}
              </div>
              <h3>{p.title}</h3>
              <p className="excerpt">{p.rationale}</p>
              <p className="by">{p.sources.length} finding{p.sources.length === 1 ? "" : "s"} attached · tells {p.receiving.map((r) => r.channel.name).join(", ") || "no channel"}</p>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
