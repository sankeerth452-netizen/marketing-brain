// Figures for the overview's charts and feeds: the brand's main monthly number against its target,
// how many updates each channel shared each week, and recent activity. Each one shows only what the
// viewer could already see on the page it comes from (account review, updates, tasks, proposals,
// launches), so the overview never reveals more than the rest of the site.
import type { Coverage, OutcomeUnit } from "@prisma/client";
import { proposalWhere, visibleWhere } from "../access/scope";
import type { Viewer } from "../access/viewer";
import { monthStart, shiftMonth, toDay, toMonth } from "../dates";
import { db } from "../db";
import { brandProfile } from "./review";
import { addDays, brandChannels, namesFor, today } from "./shared";

export type TrendPoint = { month: string; label: string; target: number; observed: number | null; coverage: Coverage };
export type OutcomeTrend = { metric: string; unit: OutcomeUnit; points: TrendPoint[] };

const shortMonth = (d: Date) => d.toLocaleDateString("en-AU", { timeZone: "UTC", month: "short" });

/** The brand's headline monthly number (the one it is judged on) for the last few months, oldest first. */
export async function outcomeTrend(v: Viewer, months = 7): Promise<OutcomeTrend | null> {
  const end = monthStart(today(v));
  const start = shiftMonth(end, -(months - 1));
  const [profile, rows] = await Promise.all([
    brandProfile(v),
    db.outcomeScore.findMany({ where: { brandId: v.brandId, month: { gte: start, lte: end } }, orderBy: { month: "asc" } }),
  ]);
  if (rows.length === 0) return null;
  const wanted = profile.outcomeMetric?.trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.metricKey, (counts.get(r.metricKey) ?? 0) + 1);
  const key = wanted && counts.has(wanted) ? wanted : [...counts.entries()].sort((a, z) => z[1] - a[1])[0][0];
  const mine = rows.filter((r) => r.metricKey === key);
  const points: TrendPoint[] = [];
  for (let i = 0; i < months; i++) {
    const m = shiftMonth(start, i);
    const r = mine.find((x) => x.month.getTime() === m.getTime());
    if (r) points.push({ month: toMonth(m), label: shortMonth(m), target: r.target, observed: r.observed, coverage: r.coverage });
  }
  return { metric: mine[0].metric, unit: mine[0].unit, points };
}

export type WeekCount = { week: string; label: string; total: number } & Record<string, number | string>;

/** Updates the viewer can see, counted per week (weeks start on Monday) and per channel, oldest first. */
export async function weeklyActivity(v: Viewer, weeks = 12): Promise<{ weeks: WeekCount[]; channels: { slug: string; name: string }[] }> {
  const t = today(v);
  const monday = addDays(t, -((t.getUTCDay() + 6) % 7));
  const from = addDays(monday, -7 * (weeks - 1));
  const [channels, rows] = await Promise.all([
    brandChannels(v),
    db.update.findMany({ where: { AND: [visibleWhere(v), { observedOn: { gte: from, lte: t } }] }, select: { observedOn: true, channel: { select: { slug: true } } } }),
  ]);
  const out: WeekCount[] = Array.from({ length: weeks }, (_, i) => {
    const w = addDays(from, i * 7);
    const row: WeekCount = { week: toDay(w), label: w.toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric", month: "short" }), total: 0 };
    for (const c of channels) row[c.slug] = 0;
    return row;
  });
  for (const r of rows) {
    const i = Math.floor((r.observedOn.getTime() - from.getTime()) / (7 * 86_400_000));
    const row = out[i];
    if (!row) continue;
    row[r.channel.slug] = Number(row[r.channel.slug] ?? 0) + 1;
    row.total += 1;
  }
  return { weeks: out, channels: channels.map((c) => ({ slug: c.slug, name: c.name })) };
}

export type Activity = { id: string; on: Date; who: string; verb: string; title: string; href: string; channelSlug?: string };

/** The latest things people did on the brand, newest first. */
export async function recentActivity(v: Viewer, limit = 8): Promise<Activity[]> {
  const t = today(v);
  const since = addDays(t, -60);
  const b = `/b/${v.brandSlug}`;
  const [updates, tasks, proposals, outcomes] = await Promise.all([
    db.update.findMany({ where: { AND: [visibleWhere(v), { observedOn: { gte: since, lte: t } }] }, orderBy: [{ observedOn: "desc" }, { createdAt: "desc" }], take: limit, select: { id: true, title: true, observedOn: true, kind: true, owner: { select: { name: true } }, channel: { select: { slug: true } } } }),
    db.task.findMany({ where: { brandId: v.brandId, status: "done", completedOn: { gte: since, lte: t } }, orderBy: { completedOn: "desc" }, take: limit, select: { id: true, title: true, completedOn: true, implementerId: true, assigneeId: true, ownerChannel: { select: { slug: true } } } }),
    db.proposal.findMany({ where: { AND: [proposalWhere(v), { decidedAt: { gte: since } }] }, orderBy: { decidedAt: "desc" }, take: limit, select: { id: true, title: true, status: true, decidedAt: true, decidedById: true } }),
    db.outcome.findMany({ where: { brandId: v.brandId, reviewedOn: { gte: since, lte: t } }, orderBy: { reviewedOn: "desc" }, take: limit, select: { id: true, title: true, reviewedOn: true, reviewedById: true, launchId: true } }),
  ]);
  const ids = [...tasks.flatMap((k) => [k.implementerId, k.assigneeId]), ...proposals.map((p) => p.decidedById), ...outcomes.map((o) => o.reviewedById)].filter((x): x is string => !!x);
  const names = await namesFor(v, ids);
  const name = (id: string | null | undefined) => (id && names.get(id)) || "Someone";
  const VERB: Record<string, string> = { accepted: "accepted", amended: "accepted with changes", dismissed: "dismissed", deferred: "deferred" };
  const items: Activity[] = [
    ...updates.map((u) => ({ id: `u-${u.id}`, on: u.observedOn, who: u.owner?.name ?? "Someone", verb: u.kind === "question" ? "asked" : "shared", title: u.title, href: `${b}/updates/${u.id}`, channelSlug: u.channel.slug })),
    ...tasks.map((k) => ({ id: `t-${k.id}`, on: k.completedOn!, who: name(k.implementerId ?? k.assigneeId), verb: "finished", title: k.title, href: `${b}/tasks/${k.id}`, channelSlug: k.ownerChannel?.slug })),
    ...proposals.filter((p) => VERB[p.status]).map((p) => ({ id: `p-${p.id}`, on: p.decidedAt!, who: name(p.decidedById), verb: VERB[p.status], title: p.title, href: `${b}/proposals/${p.id}` })),
    ...outcomes.map((o) => ({ id: `o-${o.id}`, on: o.reviewedOn, who: name(o.reviewedById), verb: "reviewed the result of", title: o.title, href: `${b}/launches/${o.launchId}` })),
  ];
  return items.sort((a, z) => z.on.getTime() - a.on.getTime()).slice(0, limit);
}
