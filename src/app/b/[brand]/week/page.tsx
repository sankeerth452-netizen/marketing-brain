import type { Metadata } from "next";
import Link from "next/link";
import { Briefing } from "@/components/Briefing";
import { Channel, Day, PageHead, Pill, Section } from "@/components/ui";
import { claudeAvailable } from "@/lib/ai/claude";
import { viewerFor } from "@/lib/access/page";
import { RESULT_LABEL } from "@/lib/data/launches";
import { getBriefing } from "@/lib/data/assist";
import { weeklyView } from "@/lib/data/weekly";
import { writeBriefingAction } from "../assist-actions";

export const metadata: Metadata = { title: "This week" };

function Block({ title, empty, n, children, href }: { title: string; empty: string; n: number; children: React.ReactNode; href?: string }) {
  return (
    <Section title={`${title}${n ? ` (${n})` : ""}`} action={href ? <Link href={href}>See all</Link> : undefined}>
      <div className="card">{n === 0 ? <p className="muted small">{empty}</p> : <ul className="list-plain">{children}</ul>}</div>
    </Section>
  );
}

export default async function WeekPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const [w, briefing] = await Promise.all([weeklyView(v), getBriefing(v)]);
  const t = w.today;
  const b = `/b/${v.brandSlug}`;
  const crossChannels = new Set(w.learningThisMonth.map((u) => u.channel.name));
  return (
    <>
      <PageHead title="This week" sub="One page for the weekly meeting: what's launching, what's blocked, what needs deciding, who's gone quiet and what the teams learned from each other." />
      <Briefing data={briefing} canWrite={claudeAvailable()} writeAction={writeBriefingAction.bind(null, v.brandSlug)} />
      <div className="stats card">
        <div><div className="stat-label">Launching in the next 2 weeks</div><div className="stat">{w.launches.length}</div></div>
        <div><div className="stat-label">Decisions waiting</div><div className="stat">{w.decisions.length}</div><div className="small muted">{w.decisions.filter((d) => d.overdue).length} overdue</div></div>
        <div><div className="stat-label">Blocked or unowned needs</div><div className="stat">{w.dependencies.filter((d) => d.overdue || d.unassigned).length}</div></div>
        <div><div className="stat-label">Channels that learned from another this month</div><div className="stat">{crossChannels.size}</div></div>
      </div>

      <div className="cols-2">
        <Block title="Launching soon" empty="Nothing launches in the next two weeks." n={w.launches.length} href={`${b}/calendar`}>
          {w.launches.map((l) => (
            <li key={`${l.kind}${l.id}`}>
              <Link href={l.kind === "plan" ? `${b}/plans/${l.id}` : `${b}/campaigns/${l.id}`}>{l.title}</Link>
              <div className="meta-line"><Day d={l.on} today={t} withAgo /> · <Channel name={l.channel} /></div>
            </li>
          ))}
        </Block>

        <Block title="Decisions waiting" empty="No proposals are waiting." n={w.decisions.length} href={`${b}/proposals`}>
          {w.decisions.map((p) => (
            <li key={p.id}>
              <Link href={`${b}/proposals/${p.id}`}>{p.title}</Link>
              <div className="meta-line">waiting {p.waitingDays} day{p.waitingDays === 1 ? "" : "s"}{p.dueOn && <> · decide by <Day d={p.dueOn} today={t} /></>}{p.overdue && <Pill tone="bad">Overdue</Pill>}</div>
            </li>
          ))}
        </Block>
      </div>

      <Block title="Clashes to sort out" empty="No clashing dates, missing owners or off-message plans." n={w.conflicts.length}>
        {w.conflicts.map((c, i) => (
          <li key={i}>
            {c.text}
            <div className="meta-line"><Link href={`${b}/campaigns/${c.campaignId}`}>{c.campaignName}</Link></div>
          </li>
        ))}
      </Block>

      <div className="cols-2">
        <Block title="Needs between teams" empty="Nothing open." n={w.dependencies.length}>
          {w.dependencies.slice(0, 12).map((d) => (
            <li key={d.id}>
              {d.title}
              <div className="meta-line">
                <Link href={`${b}/campaigns/${d.campaign.id}`}>{d.campaign.name}</Link>
                {d.ownerChannel ? <span>owned by {d.ownerChannel.name}</span> : <Pill tone="bad">No owner</Pill>}
                {d.neededOn && <span>needed <Day d={d.neededOn} today={t} /></span>}
                {d.overdue && <Pill tone="bad">Late</Pill>}
              </div>
            </li>
          ))}
        </Block>

        <Block title="Gone quiet" empty="Every channel has shared recently." n={w.quiet.length} href={`${b}/updates`}>
          {w.quiet.map((f) => (
            <li key={f.channelId}>
              {f.channelName} <span className="muted small">({f.team})</span>
              <div className="meta-line">{f.state === "missing" ? "No updates yet" : f.lastSharedOn ? <>last shared <Day d={f.lastSharedOn} today={t} withAgo /></> : "quiet"}{f.quietPlans.length > 0 && <span>{f.quietPlans.length} live plan{f.quietPlans.length === 1 ? "" : "s"} with no update since starting</span>}</div>
            </li>
          ))}
        </Block>
      </div>

      <div className="cols-2">
        <Block title="Results to review" empty="No reviews due this week." n={w.reviews.length} href={`${b}/launches`}>
          {w.reviews.map((l) => (
            <li key={l.id}>
              <Link href={`${b}/launches/${l.id}`}>{l.title}</Link>
              <div className="meta-line">review <Day d={l.reviewOn} today={t} />{l.overdue && <Pill tone="bad">Overdue</Pill>}</div>
            </li>
          ))}
        </Block>

        <Block title="Learned from another team this week" empty="No team recorded using another's finding this week." n={w.learning.length} href={`${b}/learning`}>
          {w.learning.map((u) => (
            <li key={u.id}>
              {u.channel.name} used {u.update.channel.name}&apos;s finding: <Link href={`${b}/learning/${u.id}`}>{u.action}</Link>
              <div className="meta-line"><Day d={u.usedOn} today={t} />{u.outcome && <span>{RESULT_LABEL[u.outcome.result]}</span>}</div>
            </li>
          ))}
        </Block>
      </div>

      {w.resurfaced.length > 0 && (
        <Block title="Tried before and unclear" empty="" n={w.resurfaced.length}>
          {w.resurfaced.map((r) => (
            <li key={r.outcome.id}>
              &quot;{r.outcome.title}&quot; was inconclusive{r.outcome.launch && <> (<Link href={`${b}/launches/${r.outcome.launch.id}`}>see the result</Link>)</>}. It looks related to:{" "}
              {r.related.slice(0, 3).map((x, i) => <span key={x.id}>{i > 0 && ", "}<Link href={x.kind === "task" ? `${b}/tasks/${x.id}` : `${b}/plans/${x.id}`}>{x.title}</Link></span>)}
            </li>
          ))}
        </Block>
      )}
    </>
  );
}
