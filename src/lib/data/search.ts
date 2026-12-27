// Search across the brand for the command palette (Cmd+K). Records containing exactly what was typed
// come first, then ones that mean the same thing ("influencers" finds the creator test), ranked by
// lib/ai/rank.ts inside the app. Each kind of record uses the same
// visibility rule as its own page: findings by sharing scope, proposals with drafts kept to their
// authors, plans by scope. Tasks, campaigns and launches are shared with everyone on the brand.
import { planWhere, proposalWhere, visibleWhere } from "../access/scope";
import type { Viewer } from "../access/viewer";
import { index } from "../ai/rank";
import { db } from "../db";
import { CAMPAIGN_STATUS_LABEL } from "./campaigns";
import { PROPOSAL_STATUS_LABEL } from "./proposals";
import { today } from "./shared";
import { STRATEGY_KIND_SINGULAR } from "./strategy";
import { TASK_STATUS_LABEL } from "./tasks";
import { KIND_LABEL } from "./updates";

export type SearchHit = { id: string; group: "Updates" | "Tasks" | "Proposals" | "Campaigns" | "Plans" | "Launches" | "Strategy and decisions"; title: string; sub: string; href: string; channelSlug?: string };

type Entry = SearchHit & { text: string; date: Date };

/** Under this, a record isn't really about what was typed. */
const RELATED = 0.4;
/** Looser matches, used only to fill a short list. */
const LOOSE = 0.32;

export async function searchRecords(v: Viewer, raw: string): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, 100);
  if (q.length < 2) return [];
  const b = `/b/${v.brandSlug}`;
  const [updates, tasks, proposals, campaigns, plans, launches, strategy, decisions] = await Promise.all([
    db.update.findMany({ where: visibleWhere(v), orderBy: { observedOn: "desc" }, take: 1000, select: { id: true, title: true, body: true, sourceRef: true, observedOn: true, kind: true, channel: { select: { name: true, slug: true } } } }),
    db.task.findMany({ where: { brandId: v.brandId }, orderBy: { updatedAt: "desc" }, take: 1000, select: { id: true, title: true, detail: true, status: true, updatedAt: true } }),
    db.proposal.findMany({ where: proposalWhere(v), orderBy: { updatedAt: "desc" }, take: 500, select: { id: true, title: true, change: true, status: true, updatedAt: true } }),
    db.campaign.findMany({ where: { brandId: v.brandId }, orderBy: { startsOn: "desc" }, take: 200, select: { id: true, name: true, summary: true, status: true, startsOn: true } }),
    db.channelPlan.findMany({ where: planWhere(v), take: 500, select: { id: true, channel: { select: { name: true, slug: true } }, versions: { orderBy: { version: "desc" }, take: 1, select: { title: true, objective: true, brief: true, createdAt: true } } } }),
    db.launch.findMany({ where: { brandId: v.brandId }, orderBy: { createdAt: "desc" }, take: 500, select: { id: true, title: true, kpi: true, createdAt: true } }),
    db.strategyItem.findMany({ where: { brandId: v.brandId, OR: [{ effectiveTo: null }, { effectiveTo: { gte: today(v) } }] }, take: 200, select: { id: true, lineageId: true, title: true, body: true, kind: true, effectiveFrom: true } }),
    db.decision.findMany({ where: { brandId: v.brandId }, orderBy: { decidedOn: "desc" }, take: 500, select: { id: true, title: true, reason: true, outcome: true, decidedOn: true } }),
  ]);
  const all: Entry[] = [
    ...updates.map((u) => ({ id: u.id, group: "Updates" as const, title: u.title, sub: `${KIND_LABEL[u.kind]} · ${u.channel.name}`, href: `${b}/updates/${u.id}`, channelSlug: u.channel.slug, text: `${u.body} ${u.sourceRef}`, date: u.observedOn })),
    ...tasks.map((k) => ({ id: k.id, group: "Tasks" as const, title: k.title, sub: TASK_STATUS_LABEL[k.status], href: `${b}/tasks/${k.id}`, text: k.detail, date: k.updatedAt })),
    ...proposals.map((p) => ({ id: p.id, group: "Proposals" as const, title: p.title, sub: PROPOSAL_STATUS_LABEL[p.status], href: `${b}/proposals/${p.id}`, text: p.change, date: p.updatedAt })),
    ...campaigns.map((c) => ({ id: c.id, group: "Campaigns" as const, title: c.name, sub: CAMPAIGN_STATUS_LABEL[c.status], href: `${b}/campaigns/${c.id}`, text: c.summary, date: c.startsOn })),
    ...plans.filter((p) => p.versions[0]).map((p) => ({ id: p.id, group: "Plans" as const, title: p.versions[0].title, sub: `${p.channel.name} plan`, href: `${b}/plans/${p.id}`, channelSlug: p.channel.slug, text: `${p.versions[0].objective} ${p.versions[0].brief}`, date: p.versions[0].createdAt })),
    ...launches.map((l) => ({ id: l.id, group: "Launches" as const, title: l.title, sub: l.kpi, href: `${b}/launches/${l.id}`, text: "", date: l.createdAt })),
    ...strategy.map((s) => ({ id: s.id, group: "Strategy and decisions" as const, title: s.title, sub: STRATEGY_KIND_SINGULAR[s.kind], href: `${b}/strategy/${s.lineageId}`, text: s.body, date: s.effectiveFrom })),
    ...decisions.map((d) => ({ id: d.id, group: "Strategy and decisions" as const, title: d.title, sub: d.outcome === "rejected" ? "Turned down" : "Decision", href: `${b}/strategy#decisions`, text: d.reason, date: d.decidedOn })),
  ];
  const typed = q.toLowerCase();
  const meant = new Map(index(all.map((e) => ({ item: e, title: e.title, text: `${e.text} ${e.sub}` }))).search(q, { min: LOOSE }).filter((r, i) => r.score >= RELATED || i < 5).map((r) => [r.item, r.score]));
  const newest = Math.max(1, ...all.map((e) => e.date.getTime()));
  return all
    .map((e) => {
      const at = e.title.toLowerCase().indexOf(typed);
      // What was typed, as typed: at the start of a word counts most, then anywhere in the title, then in the text.
      const exact = at >= 0 ? (at === 0 || /\W/.test(e.title[at - 1]) ? 1.2 : 0.9) : e.text.toLowerCase().includes(typed) ? 0.5 : 0;
      return { e, score: exact + (meant.get(e) ?? 0) + 0.05 * (e.date.getTime() / newest) * Number(exact > 0) };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.e.date.getTime() - a.e.date.getTime())
    .slice(0, 14)
    .map(({ e: { text: _t, date: _d, ...hit } }) => hit);
}
