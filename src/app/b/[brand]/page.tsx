import Link from "next/link";
import { Info } from "lucide-react";
import { ActivityFeed } from "@/components/ActivityFeed";
import { Briefing } from "@/components/Briefing";
import { TargetChart, WeeklyChart } from "@/components/charts";
import { Tip } from "@/components/Tip";
import { UpdateCard } from "@/components/UpdateCard";
import { channelClass, Day, Pill, Progress } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { ROLE_LABEL } from "@/lib/access/viewer";
import { claudeAvailable } from "@/lib/ai/claude";
import { formatValue } from "@/lib/format";
import { ago, formatDay } from "@/lib/dates";
import { getBriefing } from "@/lib/data/assist";
import { calendarEntries } from "@/lib/data/campaigns";
import { listChannelCover } from "@/lib/data/channels";
import { overviewStats } from "@/lib/data/overview";
import { myOpenDecisions } from "@/lib/data/proposals";
import { addDays, today as todayOf } from "@/lib/data/shared";
import { listStrategy, STRATEGY_KIND_SINGULAR } from "@/lib/data/strategy";
import { listTasks, TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { outcomeTrend, recentActivity, weeklyActivity } from "@/lib/data/trends";
import { channelFreshness, listUpdates } from "@/lib/data/updates";
import { writeBriefingAction } from "./assist-actions";

/** "Good morning" in the brand's own time zone. */
function greeting(timeZone: string) {
  const hour = Number(new Intl.DateTimeFormat("en-AU", { timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

type Props = { params: Promise<{ brand: string }> };

export default async function BrandOverview({ params }: Props) {
  const v = await viewerFor((await params).brand);
  const today = todayOf(v);
  const [cover, updates, decisions, myTasks, strategy, freshness, stats, trend, weekly, activity, coming, briefing] = await Promise.all([
    listChannelCover(v),
    listUpdates(v, { limit: 4 }),
    myOpenDecisions(v),
    listTasks(v, { status: ["todo", "doing"], assigneeId: v.userId }),
    listStrategy(v),
    channelFreshness(v),
    overviewStats(v),
    outcomeTrend(v),
    weeklyActivity(v),
    recentActivity(v, 6),
    calendarEntries(v, today, addDays(today, 21)),
    getBriefing(v),
  ]);
  const latest = trend?.points[trend.points.length - 1];
  const weekTotal = weekly.weeks.reduce((n, w) => n + w.total, 0);
  const busiest = weekly.channels
    .map((c) => ({ ...c, n: weekly.weeks.reduce((n, w) => n + Number(w[c.slug] ?? 0), 0) }))
    .sort((a, z) => z.n - a.n)[0];
  const toDecide = decisions.filter((d) => d.status === "pending").length;
  const waiting = [toDecide ? plural(toDecide, "decision") : null, myTasks.length ? plural(myTasks.length, "task") : null].filter(Boolean).join(" and ");
  const deliveryShare = stats.delivery.due ? stats.delivery.done / stats.delivery.due : null;
  const b = `/b/${v.brandSlug}`;
  const aims = strategy.filter((s) => s.kind === "goal" || s.kind === "message").slice(0, 4);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">{v.brandName}{v.agencyName ? ` · ${v.agencyName}` : ""}</p>
          <h1>{greeting(v.brandTimezone)}, {v.userName.split(" ")[0]}</h1>
          <p className="sub">
            You&apos;re here as {ROLE_LABEL[v.role].toLowerCase()}. {waiting ? <>{waiting} {toDecide + myTasks.length === 1 ? "is" : "are"} waiting on you.</> : "Nothing is waiting on you."}
          </p>
        </div>
        <div className="actions">
          <Link className="btn secondary" href={`${b}/chat`}>Ask the brand</Link>
          <Link className="btn" href={`${b}/updates/new`}>Post an update</Link>
        </div>
      </div>

      <div className="kpis" role="list" aria-label="The brand at a glance">
        <Link role="listitem" className="kpi" href={`${b}/tasks?tab=board`}>
          <span className="kpi-label">Open tasks <Tip text="Tasks to do or in progress, across every team."><Info aria-hidden className="kpi-info" /></Tip></span>
          <span className="kpi-value">{stats.openTasks}</span>
          <span className="kpi-note">{stats.lateTasks ? <span className="over">{stats.lateTasks} past due</span> : "None past due"}</span>
        </Link>
        <Link role="listitem" className="kpi" href={`${b}/proposals`}>
          <span className="kpi-label">Waiting for a decision <Tip text="Proposals sent to the brand team that haven't been decided yet."><Info aria-hidden className="kpi-info" /></Tip></span>
          <span className="kpi-value">{stats.awaitingDecision}</span>
          <span className="kpi-note">proposals with the brand</span>
        </Link>
        <Link role="listitem" className="kpi" href={`${b}/launches`}>
          <span className="kpi-label">Results to review <Tip text="Launches past their review date whose result isn't recorded or approved yet."><Info aria-hidden className="kpi-info" /></Tip></span>
          <span className="kpi-value">{stats.reviewsDue}</span>
          <span className="kpi-note">launches past their review date</span>
        </Link>
        <Link role="listitem" className="kpi" href={`${b}/tasks?tab=board`}>
          <span className="kpi-label">This month&apos;s work done <Tip text="Of the tasks due or finished this month, how many are done. Cancelled tasks are left out."><Info aria-hidden className="kpi-info" /></Tip></span>
          <span className="kpi-value">{deliveryShare === null ? "–" : `${Math.round(deliveryShare * 100)}%`}</span>
          <Progress value={deliveryShare} label="This month's tasks that are done" />
          <span className="kpi-note">{stats.delivery.done} of {stats.delivery.due} tasks due or finished this month</span>
        </Link>
      </div>

      <Briefing data={briefing} canWrite={claudeAvailable()} writeAction={writeBriefingAction.bind(null, v.brandSlug)} href={`${b}/week`} />

      <div className="overview-grid">
        <div className="overview-col">
        <section className="card chart-card" aria-labelledby="trend-h">
          <div className="card-head">
            <div>
              <h2 id="trend-h">{trend ? `${trend.metric} against target` : "Business results"}</h2>
              {trend && latest ? (
                <p className="card-sub">
                  {latest.label}{latest.coverage !== "reconciled" ? " so far" : ""}: <strong>{formatValue(latest.observed, trend.unit)}</strong> of {formatValue(latest.target, trend.unit)}
                  {latest.observed !== null && latest.target ? ` (${Math.round((latest.observed / latest.target) * 100)}%)` : ""}
                </p>
              ) : <p className="card-sub">No monthly figures recorded yet.</p>}
            </div>
            <Link className="card-link" href={`${b}/review`}>Account review</Link>
          </div>
          {trend && trend.points.length > 0 ? (
            <TargetChart points={trend.points.map((p) => ({ label: p.label, target: p.target, observed: p.observed, partial: p.coverage !== "reconciled" }))} unit={trend.unit} metric={trend.metric} />
          ) : <p className="muted small">Add the month&apos;s figures on the account review page to see them here.</p>}
        </section>

        <section className="card chart-card" aria-labelledby="weekly-h">
          <div className="card-head">
            <div>
              <h2 id="weekly-h">Updates shared each week</h2>
              <p className="card-sub">{plural(weekTotal, "update")} in the last 12 weeks{busiest && busiest.n > 0 ? `, most from ${busiest.name}` : ""}</p>
            </div>
            <Link className="card-link" href={`${b}/updates`}>All updates</Link>
          </div>
          <WeeklyChart weeks={weekly.weeks} channels={weekly.channels} />
        </section>
        </div>
        <div className="overview-col">
        <section className="card" aria-labelledby="coming-h">
          <div className="card-head">
            <div><h2 id="coming-h">Coming up</h2><p className="card-sub">The next three weeks</p></div>
            <Link className="card-link" href={`${b}/calendar`}>Calendar</Link>
          </div>
          {coming.length === 0 ? <p className="muted small">Nothing dated in the next three weeks.</p> : (
            <ul className="agenda">
              {coming.slice(0, 5).map((c, i) => (
                <li key={i}>
                  <span className="date-chip" aria-hidden><span>{c.on.toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric" })}</span><span>{c.on.toLocaleDateString("en-AU", { timeZone: "UTC", month: "short" })}</span></span>
                  <div>
                    <Link href={c.href}>{c.title}</Link>
                    <div className="meta-line"><span className="sr-only"><Day d={c.on} today={today} /> · </span><Pill tone={c.tone}>{c.kind}</Pill></div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="activity-h">
          <div className="card-head"><div><h2 id="activity-h">Recent activity</h2><p className="card-sub">Across every team</p></div></div>
          <ActivityFeed items={activity} today={today} />
        </section>
        </div>
      </div>

      <div className="cols-2">
        <section className="section">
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

        <section className="section">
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
