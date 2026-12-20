import Link from "next/link";
import { UpdateCard } from "@/components/UpdateCard";
import { channelClass, Day, Pill, Progress } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { ROLE_LABEL } from "@/lib/access/viewer";
import { ago, formatDay } from "@/lib/dates";
import { listChannelCover } from "@/lib/data/channels";
import { overviewStats } from "@/lib/data/overview";
import { myOpenDecisions } from "@/lib/data/proposals";
import { today as todayOf } from "@/lib/data/shared";
import { listStrategy, STRATEGY_KIND_SINGULAR } from "@/lib/data/strategy";
import { listTasks, TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { channelFreshness, listUpdates } from "@/lib/data/updates";

type Props = { params: Promise<{ brand: string }> };

export default async function BrandOverview({ params }: Props) {
  const v = await viewerFor((await params).brand);
  const today = todayOf(v);
  const [cover, updates, decisions, myTasks, strategy, freshness, stats] = await Promise.all([
    listChannelCover(v),
    listUpdates(v, { limit: 6 }),
    myOpenDecisions(v),
    listTasks(v, { status: ["todo", "doing"], assigneeId: v.userId }),
    listStrategy(v),
    channelFreshness(v),
    overviewStats(v),
  ]);
  const deliveryShare = stats.delivery.due ? stats.delivery.done / stats.delivery.due : null;
  const b = `/b/${v.brandSlug}`;
  const aims = strategy.filter((s) => s.kind === "goal" || s.kind === "message").slice(0, 4);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{v.brandName}</h1>
          <p className="sub">You&apos;re here as {ROLE_LABEL[v.role].toLowerCase()}{v.agencyName ? ` for ${v.agencyName}` : ""}.</p>
        </div>
        <div className="actions">
          <Link className="btn secondary" href={`${b}/chat`}>Ask the brand</Link>
          <Link className="btn" href={`${b}/updates/new`}>Post an update</Link>
        </div>
      </div>

      <div className="kpis" role="list" aria-label="The brand at a glance">
        <Link role="listitem" className="kpi" href={`${b}/tasks?tab=board`}>
          <span className="kpi-label">Open tasks</span>
          <span className="kpi-value">{stats.openTasks}</span>
          <span className="kpi-note">{stats.lateTasks ? <span className="over">{stats.lateTasks} past due</span> : "None past due"}</span>
        </Link>
        <Link role="listitem" className="kpi" href={`${b}/proposals`}>
          <span className="kpi-label">Waiting for a decision</span>
          <span className="kpi-value">{stats.awaitingDecision}</span>
          <span className="kpi-note">proposals with the brand</span>
        </Link>
        <Link role="listitem" className="kpi" href={`${b}/launches`}>
          <span className="kpi-label">Results to review</span>
          <span className="kpi-value">{stats.reviewsDue}</span>
          <span className="kpi-note">launches past their review date</span>
        </Link>
        <Link role="listitem" className="kpi" href={`${b}/tasks?tab=board`}>
          <span className="kpi-label">This month&apos;s work done</span>
          <span className="kpi-value">{deliveryShare === null ? "–" : `${Math.round(deliveryShare * 100)}%`}</span>
          <Progress value={deliveryShare} label="This month's tasks that are done" />
          <span className="kpi-note">{stats.delivery.done} of {stats.delivery.due} tasks due or finished this month</span>
        </Link>
      </div>

      <div className="cols-2">
        <section className="section" style={{ marginTop: 0 }}>
          <div className="section-head"><h2>Waiting on you</h2><Link href={`${b}/week`}>This week</Link></div>
          <div className="card">
            {decisions.length === 0 && myTasks.length === 0 ? <p className="muted small">Nothing is waiting on you.</p> : (
              <ul className="list-plain">
                {decisions.map((p) => (
                  <li key={p.id}><Pill tone="warn">Decide</Pill> <Link href={`${b}/proposals/${p.id}`}>{p.title}</Link>{p.dueOn && <div className="meta-line">by <Day d={p.dueOn} today={today} /></div>}</li>
                ))}
                {myTasks.slice(0, 6).map((k) => (
                  <li key={k.id}><Pill tone="info">{TASK_STATUS_LABEL[k.status]}</Pill> <Link href={`${b}/tasks/${k.id}`}>{k.title}</Link>{k.dueOn && <div className="meta-line">due <Day d={k.dueOn} today={today} /></div>}</li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="section" style={{ marginTop: 0 }}>
          <div className="section-head"><h2>What we&apos;re aiming for</h2><Link href={`${b}/strategy`}>Strategy and memory</Link></div>
          <div className="card">
            {aims.length === 0 ? <p className="muted small">No goals or approved messages recorded yet.</p> : (
              <ul className="list-plain">
                {aims.map((s) => <li key={s.id}><span className="small muted">{STRATEGY_KIND_SINGULAR[s.kind]}</span><div>{s.title}</div></li>)}
              </ul>
            )}
          </div>
        </section>
      </div>

      <section className="section">
        <div className="section-head"><h2>Who covers what</h2></div>
        <div className="grid">
          {cover.map((c) => {
            const f = freshness.find((x) => x.slug === c.slug);
            return (
              <Link key={c.id} href={`${b}/updates?channel=${c.slug}`} className={`card update channel-card ${channelClass(c.slug)}`}>
                <h3>{c.name}</h3>
                {c.agencies.length > 0 ? (
                  c.agencies.map((a) => (
                    <p key={a.id}><span className="agency">{a.name}</span><span className="muted small"> since {formatDay(a.since, today)}</span></p>
                  ))
                ) : (
                  <p><span className="agency">Brand team</span></p>
                )}
                <p className="meta">{f?.lastSharedOn ? `Last shared ${ago(f.lastSharedOn, today)}` : "No updates yet"}{f && f.state !== "fresh" ? " · gone quiet" : ""}</p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Latest updates</h2>
          <Link href={`${b}/updates`}>See all updates</Link>
        </div>
        {updates.length === 0 ? (
          <div className="card empty">No updates yet. Post the first one.</div>
        ) : (
          <div className="stack">
            {updates.map((u) => <UpdateCard key={u.id} u={u} brandSlug={v.brandSlug} today={today} />)}
          </div>
        )}
      </section>
    </>
  );
}
