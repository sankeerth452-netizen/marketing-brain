// The brand lead's weekly view: what launches soon, what is blocked or unowned, which channels have
// gone quiet, what is waiting on a decision, what one team learned from another, which results are
// due for review, and earlier inconclusive results that bear on work in progress.
import type { Viewer } from "../access/viewer";
import { daysBetween } from "../dates";
import { db } from "../db";
import { campaignBoard, listPlans, type Conflict } from "./campaigns";
import { crossChannelUses } from "./launches";
import { listProposals, OPEN_STATUSES } from "./proposals";
import { addDays, today } from "./shared";
import { words } from "./similarity";
import { channelFreshness } from "./updates";

export async function weeklyView(v: Viewer) {
  const t = today(v);
  const soon = addDays(t, 14);
  const [plans, campaigns, deps, freshness, proposals, uses, monthUses, reviews, inconclusive, openTasks] = await Promise.all([
    listPlans(v, { activeOnly: true }),
    db.campaign.findMany({ where: { brandId: v.brandId, status: { not: "reviewed" } }, orderBy: { startsOn: "asc" } }),
    db.dependency.findMany({
      where: { brandId: v.brandId, status: "open" },
      include: { ownerChannel: { select: { name: true } }, campaign: { select: { id: true, name: true } }, neededByPlan: { select: { channel: { select: { name: true } } } } },
      orderBy: [{ neededOn: "asc" }],
    }),
    channelFreshness(v),
    listProposals(v, { status: OPEN_STATUSES }),
    crossChannelUses(v, addDays(t, -7), t),
    crossChannelUses(v, new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1)), t),
    db.launch.findMany({ where: { brandId: v.brandId, outcome: null, releasedOn: { not: null }, reviewOn: { lte: addDays(t, 7) } }, orderBy: { reviewOn: "asc" } }),
    db.outcome.findMany({ where: { brandId: v.brandId, result: "inconclusive" }, include: { launch: { select: { id: true } } } }),
    db.task.findMany({ where: { brandId: v.brandId, status: { in: ["todo", "doing"] } }, select: { id: true, title: true, detail: true } }),
  ]);

  const launches = [
    ...plans.filter((p) => p.scope === "brand_shared" && p.current.launchOn && p.current.launchOn >= t && p.current.launchOn <= soon).map((p) => ({ kind: "plan" as const, id: p.id, title: p.current.title, channel: p.channel.name, on: p.current.launchOn! })),
    ...campaigns.filter((c) => c.launchOn && c.launchOn >= t && c.launchOn <= soon).map((c) => ({ kind: "campaign" as const, id: c.id, title: c.name, channel: "Whole campaign", on: c.launchOn! })),
  ].sort((a, b) => a.on.getTime() - b.on.getTime());

  const conflicts: (Conflict & { campaignId: string; campaignName: string })[] = [];
  for (const c of campaigns) {
    const board = await campaignBoard(v, c.id);
    for (const x of board?.conflicts ?? []) conflicts.push({ ...x, campaignId: c.id, campaignName: c.name });
  }

  // Earlier inconclusive results that share words with work in progress.
  const live = [...openTasks.map((x) => ({ id: x.id, title: x.title, text: `${x.title} ${x.detail}`, kind: "task" as const })), ...plans.filter((p) => p.scope === "brand_shared").map((p) => ({ id: p.id, title: p.current.title, text: `${p.current.title} ${p.current.brief}`, kind: "plan" as const }))];
  const resurfaced = inconclusive
    .map((o) => {
      const ow = new Set(words(`${o.title} ${o.summary}`));
      const related = live.filter((l) => words(l.text).filter((w) => ow.has(w)).length >= 2);
      return { outcome: o, related };
    })
    .filter((x) => x.related.length);

  return {
    today: t,
    launches,
    dependencies: deps.map((d) => ({ ...d, overdue: !!d.neededOn && d.neededOn < t, unassigned: !d.ownerChannelId })),
    conflicts,
    quiet: freshness.filter((f) => f.state !== "fresh" || f.quietPlans.length),
    decisions: proposals.map((p) => ({ ...p, overdue: !!p.dueOn && p.dueOn < t, waitingDays: daysBetween(p.routedAt ?? p.createdAt, t) })),
    learning: uses,
    learningThisMonth: monthUses,
    reviews: reviews.map((l) => ({ ...l, overdue: !!l.reviewOn && l.reviewOn < t })),
    resurfaced,
  };
}
export type Weekly = Awaited<ReturnType<typeof weeklyView>>;
