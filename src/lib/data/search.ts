// Search across the brand for the command palette (Cmd+K). Each kind of record uses the same
// visibility rule as its own page: findings by sharing scope, proposals with drafts kept to their
// authors, plans by scope. Tasks, campaigns and launches are shared with everyone on the brand.
import { planWhere, proposalWhere, visibleWhere } from "../access/scope";
import type { Viewer } from "../access/viewer";
import { db } from "../db";
import { CAMPAIGN_STATUS_LABEL } from "./campaigns";
import { PROPOSAL_STATUS_LABEL } from "./proposals";
import { TASK_STATUS_LABEL } from "./tasks";
import { KIND_LABEL } from "./updates";

export type SearchHit = { id: string; group: "Updates" | "Tasks" | "Proposals" | "Campaigns" | "Plans" | "Launches"; title: string; sub: string; href: string; channelSlug?: string };

export async function searchRecords(v: Viewer, raw: string): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, 100);
  if (q.length < 2) return [];
  const has = { contains: q, mode: "insensitive" as const };
  const b = `/b/${v.brandSlug}`;
  const [updates, tasks, proposals, campaigns, plans, launches] = await Promise.all([
    db.update.findMany({ where: { AND: [visibleWhere(v), { OR: [{ title: has }, { body: has }, { sourceRef: has }] }] }, orderBy: [{ observedOn: "desc" }], take: 6, select: { id: true, title: true, kind: true, channel: { select: { name: true, slug: true } } } }),
    db.task.findMany({ where: { brandId: v.brandId, OR: [{ title: has }, { detail: has }] }, orderBy: { updatedAt: "desc" }, take: 5, select: { id: true, title: true, status: true } }),
    db.proposal.findMany({ where: { AND: [proposalWhere(v), { OR: [{ title: has }, { change: has }] }] }, orderBy: { updatedAt: "desc" }, take: 4, select: { id: true, title: true, status: true } }),
    db.campaign.findMany({ where: { brandId: v.brandId, OR: [{ name: has }, { summary: has }] }, orderBy: { startsOn: "desc" }, take: 4, select: { id: true, name: true, status: true } }),
    db.channelPlan.findMany({ where: { AND: [planWhere(v), { versions: { some: { title: has } } }] }, take: 4, select: { id: true, channel: { select: { name: true, slug: true } }, versions: { orderBy: { version: "desc" }, take: 1, select: { title: true } } } }),
    db.launch.findMany({ where: { brandId: v.brandId, title: has }, orderBy: { createdAt: "desc" }, take: 4, select: { id: true, title: true, kpi: true } }),
  ]);
  return [
    ...updates.map((u) => ({ id: u.id, group: "Updates" as const, title: u.title, sub: `${KIND_LABEL[u.kind]} · ${u.channel.name}`, href: `${b}/updates/${u.id}`, channelSlug: u.channel.slug })),
    ...tasks.map((k) => ({ id: k.id, group: "Tasks" as const, title: k.title, sub: TASK_STATUS_LABEL[k.status], href: `${b}/tasks/${k.id}` })),
    ...proposals.map((p) => ({ id: p.id, group: "Proposals" as const, title: p.title, sub: PROPOSAL_STATUS_LABEL[p.status], href: `${b}/proposals/${p.id}` })),
    ...campaigns.map((c) => ({ id: c.id, group: "Campaigns" as const, title: c.name, sub: CAMPAIGN_STATUS_LABEL[c.status], href: `${b}/campaigns/${c.id}` })),
    ...plans.map((p) => ({ id: p.id, group: "Plans" as const, title: p.versions[0]?.title ?? "Plan", sub: `${p.channel.name} plan`, href: `${b}/plans/${p.id}`, channelSlug: p.channel.slug })),
    ...launches.map((l) => ({ id: l.id, group: "Launches" as const, title: l.title, sub: l.kpi, href: `${b}/launches/${l.id}` })),
  ];
}
