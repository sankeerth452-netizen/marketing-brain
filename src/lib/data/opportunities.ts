// Opportunities: suggestions for joint planning, worked out from the records each person can see.
// Four kinds, as the brief asks: test another channel's finding, reuse another team's assets, line up
// teams reaching the same audience, and sort out clashes (unowned needs, launch dates, unapproved
// messages). Each one can be saved to the shared campaign as a proposal, pre-filled with its source
// and receiving channels; once that proposal exists the suggestion isn't offered again.
//
// A finding is matched to a plan by meaning and by the words they share (lib/ai/rank.ts), with words
// every plan uses (the product name, say) counting for little. It never sees anything the viewer can't.
import { terms } from "../ai/words";
import type { Viewer } from "../access/viewer";
import { isBrandStaff } from "../access/viewer";
import { proposalWhere, visibleWhere } from "../access/scope";
import { daysBetween, formatDay, toDay } from "../dates";
import { db } from "../db";
import { bearingOn, FITS, actionFor } from "./answers";
import { campaignBoard, listPlans, type PlanView } from "./campaigns";
import { addDays, today } from "./shared";


export type OpportunityKind = "test_finding" | "reuse_asset" | "coordinate_audience" | "resolve_conflict";

export const OPPORTUNITY_LABEL: Record<OpportunityKind, string> = {
  test_finding: "Try another channel's finding",
  reuse_asset: "Reuse another team's work",
  coordinate_audience: "Line up the same audience",
  resolve_conflict: "Sort out a clash",
};

export type Opportunity = {
  key: string;
  kind: OpportunityKind;
  title: string;
  why: string;
  /** The words the two records share, for "why this came up". */
  shared: string[];
  campaign: { id: string; name: string };
  /** The plan the suggestion would change. */
  plan: { id: string; title: string; channel: string; channelId: string };
  sourceIds: string[];
  receivingChannelIds: string[];
  dependencyId?: string;
  /** Pre-filled proposal fields. */
  draft: { title: string; change: string; rationale: string; newBrief?: string; newLaunchOn?: string };
  score: number;
};

const words = (text: string) => terms(text).map((x) => x.key);

/** Wrap in quotes unless the text already starts with one. */
const quoted = (s: string) => (/^["“]/.test(s) ? s : `"${s}"`);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** Lower-case the first letter for use mid-sentence, leaving acronyms such as "FAQ" alone. */
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

const jaccard = (a: string[], b: string[]) => {
  const A = new Set(a);
  const B = new Set(b);
  const inter = [...A].filter((x) => B.has(x)).length;
  return A.size + B.size ? inter / (A.size + B.size - inter) : 0;
};

/** Which other teams' current plans a shared update bears on, and which part of each. Only plans the viewer can see. */
export async function whoItMattersTo(v: Viewer, u: { title: string; body: string; kind: string; channelId: string; campaignId: string | null }) {
  const plans = (await listPlans(v, { activeOnly: true })).filter((p) => p.scope === "brand_shared" && p.current.status !== "reviewed");
  const byId = new Map(plans.map((p) => [p.id, p]));
  const bears = bearingOn(plans.map((p) => ({ id: p.id, campaign: p.campaignId, title: p.current.title, objective: p.current.objective, message: p.current.message, brief: p.current.brief, assets: p.current.assets })));
  return bears({ ...u, campaign: u.campaignId })
    .filter((x) => x.score >= FITS && byId.get(x.id)!.channelId !== u.channelId)
    .slice(0, 4)
    .map((x) => {
      const p = byId.get(x.id)!;
      const part = x.part === p.current.title || x.part.startsWith(`${p.current.title}. `) ? null : clip(x.part, 110);
      return { planId: p.id, title: p.current.title, channel: p.channel.name, channelSlug: p.channel.slug, part, mine: isBrandStaff(v) || (v.agencyId !== null && p.agencyId === v.agencyId) };
    });
}

/**
 * Suggestions for this viewer. Agency people see the ones that would change their own team's plans;
 * the brand team sees every one. Optionally limited to one campaign.
 */
export async function findOpportunities(v: Viewer, f: { campaignId?: string; limit?: number } = {}): Promise<Opportunity[]> {
  const t = today(v);
  const plans = (await listPlans(v, { campaignId: f.campaignId, activeOnly: true })).filter((p) => p.scope === "brand_shared" && p.current.status !== "reviewed");
  if (!plans.length) return [];
  const mine = plans.filter((p) => isBrandStaff(v) || (v.agencyId !== null && p.agencyId === v.agencyId));
  if (!mine.length) return [];

  const [findings, uses, taken, deps] = await Promise.all([
    db.update.findMany({
      where: { AND: [visibleWhere(v), { scope: "brand_shared", kind: { in: ["question", "test", "result", "caveat", "signal", "live"] }, observedOn: { gte: addDays(t, -60) } }] },
      include: { channel: { select: { id: true, name: true } } },
      orderBy: { observedOn: "desc" },
      take: 200,
    }),
    db.insightUse.findMany({ where: { brandId: v.brandId }, select: { updateId: true, channelId: true } }),
    db.proposal.findMany({ where: { AND: [proposalWhere(v), { OR: [{ opportunityKey: { not: null } }, { targetPlanId: { in: plans.map((p) => p.id) } }] }] }, select: { opportunityKey: true, targetPlanId: true, sources: { select: { updateId: true } } } }),
    db.dependency.findMany({ where: { brandId: v.brandId, status: "open", campaignId: { in: [...new Set(plans.map((p) => p.campaignId))] } }, select: { id: true, neededByPlanId: true, ownerChannelId: true, title: true } }),
  ]);
  const usedBy = new Set(uses.map((u) => `${u.updateId}:${u.channelId}`));
  const takenKeys = new Set(taken.map((p) => p.opportunityKey).filter(Boolean));
  const cited = new Set(taken.flatMap((p) => p.sources.map((s) => `${s.updateId}:${p.targetPlanId}`)));

  const texts = plans.map((p) => ({ id: p.id, campaign: p.campaignId, title: p.current.title, objective: p.current.objective, message: p.current.message, brief: p.current.brief, assets: p.current.assets }));
  const bears = bearingOn(texts);
  /** For each finding: how it fits every plan. */
  const fits = new Map(findings.map((u) => [u.id, new Map(bears({ ...u, campaign: u.campaignId }).map((x) => [x.id, x]))]));
  const out: Opportunity[] = [];
  const campaignOf = (p: PlanView) => ({ id: p.campaign.id, name: p.campaign.name });
  const planRef = (p: PlanView) => ({ id: p.id, campaign: p.campaignId, title: p.current.title, channel: p.channel.name, channelId: p.channel.id });

  // 1. Another channel's finding that bears on one of my plans.
  for (const p of mine) {
    const candidates = findings
      .filter((u) => u.channelId !== p.channelId && !usedBy.has(`${u.id}:${p.channelId}`) && !cited.has(`${u.id}:${p.id}`))
      .map((u) => ({ u, ...fits.get(u.id)!.get(p.id)! }))
      .filter((x) => x.score >= FITS)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    for (const { u, shared, score, part } of candidates) {
      const age = daysBetween(u.observedOn, t);
      out.push({
        key: `test:${u.id}:${p.id}`,
        kind: "test_finding",
        title: `${u.channel.name}: ${quoted(clip(u.title, 90))}`,
        why: `${u.channel.name} saw this ${age === 0 ? "today" : age === 1 ? "yesterday" : `${age} days ago`}. It touches ${part === p.current.title ? `${p.channel.name}'s plan "${p.current.title}"` : `"${clip(part, 90)}" in ${p.channel.name}'s plan "${p.current.title}"`}${shared.length ? ` (${shared.slice(0, 4).join(", ")})` : ""}.`,
        shared,
        campaign: campaignOf(p),
        plan: planRef(p),
        sourceIds: [u.id],
        receivingChannelIds: [p.channelId],
        draft: {
          title: clip(`Act on ${u.channel.name}'s finding in "${p.current.title}"`, 160),
          change: `${clip(actionFor(u.kind, u.title, u.channel.name), 260)}.`,
          rationale: `${u.channel.name} found (${formatDay(u.observedOn, t)}): ${clip(u.body, 600)}`,
          newBrief: p.current.brief || undefined,
        },
        score: 10 + score,
      });
    }
  }

  // 2. Work another team is already making that one of my plans could use.
  // Pictures and footage are useful on nearly any page, ad or email of the same campaign; a guide or an
  // FAQ only where the plan is about the same thing. Ads, posts and emails themselves can't be reused.
  const reuse = (made: { assets: string; brief: string }, mineId: string) => {
    const visual = /\b(videos?|clips?|reels?|stills?|photos?|images?|footage|illustrations?)\b/i.test(made.assets);
    if (!visual && !/\b(guides?|faqs?|quiz|testimonials?|reviews?)\b/i.test(made.assets)) return null;
    const r = bears({ title: made.assets, body: made.brief }).find((x) => x.id === mineId);
    return r && r.score >= (visual ? 0.12 : 0.3) ? r : null;
  };
  for (const p of mine) {
    for (const q of plans) {
      if (q.id === p.id || q.channelId === p.channelId || q.campaignId !== p.campaignId || !q.current.assets.trim()) continue;
      // Already arranged between the two teams, either way round.
      if (deps.some((d) => (d.neededByPlanId === p.id && d.ownerChannelId === q.channelId) || (d.neededByPlanId === q.id && d.ownerChannelId === p.channelId))) continue;
      // Footage from another team's shoot only helps a plan that isn't itself a shoot.
      if (/\bshoot\b/i.test(p.current.title)) continue;
      const fit = reuse(q.current, p.id);
      if (!fit) continue;
      out.push({
        key: `reuse:${q.id}:${p.id}`,
        kind: "reuse_asset",
        title: `Reuse ${q.channel.name}'s ${lower(clip(q.current.assets, 80))} in "${p.current.title}"`,
        why: `${q.channel.name} is already making ${lower(clip(q.current.assets, 120))} for "${q.current.title}", in the same campaign. ${p.channel.name} could use ${/s\b/.test(q.current.assets) ? "them" : "it"} rather than making something similar.`,
        shared: fit.shared,
        campaign: campaignOf(p),
        plan: planRef(p),
        sourceIds: [],
        receivingChannelIds: [p.channelId, q.channelId],
        draft: {
          title: clip(`Reuse ${q.channel.name}'s work in "${p.current.title}"`, 160),
          change: `Use ${q.channel.name}'s ${lower(q.current.assets)} (from "${q.current.title}") in "${p.current.title}", and agree with ${q.channel.name} what's needed and by when.`,
          rationale: `${q.channel.name} is already making this for the same campaign, so reusing it saves making something similar twice and keeps the look consistent.`,
          newBrief: p.current.brief || undefined,
        },
        score: 6 + fit.score,
      });
    }
  }

  // 3. Other teams reaching the same audience around the same time with a different message.
  const sameMessage = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  for (const p of mine) {
    if (!p.current.launchOn) continue;
    const share = (m: string) => plans.filter((x) => x.campaignId === p.campaignId && sameMessage(x.current.message, m)).length;
    const others = plans.filter(
      (q) =>
        q.id !== p.id && q.channelId !== p.channelId && q.campaignId === p.campaignId && !!q.current.launchOn &&
        Math.abs(daysBetween(p.current.launchOn!, q.current.launchOn)) <= 7 &&
        jaccard(words(p.current.audience), words(q.current.audience)) >= 0.6 &&
        !sameMessage(p.current.message, q.current.message) &&
        // Suggest changing the plan whose message fewer plans share.
        share(p.current.message) <= share(q.current.message),
    );
    if (!others.length) continue;
    const names = others.map((q) => q.channel.name).join(" and ");
    const theirs = [...new Set(others.map((q) => `"${q.current.message}"`))].join(" or ");
    out.push({
      key: `audience:${p.id}`,
      kind: "coordinate_audience",
      title: `${p.channel.name} reaches the same people as ${names} in launch week, with a different message`,
      why: `All of them reach "${clip(p.current.audience, 80)}" within a week. ${p.channel.name} says "${p.current.message}"; ${names} ${others.length === 1 ? "says" : "say"} ${theirs}.`,
      shared: [],
      campaign: campaignOf(p),
      plan: planRef(p),
      sourceIds: [],
      receivingChannelIds: [p.channelId, ...others.map((q) => q.channelId)],
      draft: {
        title: clip(`Agree one lead message with ${names} for launch week`, 160),
        change: `Agree which message leads for "${clip(p.current.audience, 80)}" in launch week, and the order the channels reach them.`,
        rationale: `${p.channel.name} ("${p.current.message}") and ${names} (${theirs}) reach the same audience within a week of each other.`,
      },
      score: 5,
    });
  }

  // 4. Clashes on the campaign board that touch my plans.
  const campaignIds = [...new Set(mine.map((p) => p.campaignId))];
  for (const id of campaignIds) {
    const board = await campaignBoard(v, id);
    if (!board) continue;
    for (const c of board.conflicts) {
      const target = mine.find((p) => c.planIds.includes(p.id));
      if (!target) continue;
      const key = `conflict:${c.kind}:${c.dependencyId ?? c.planIds.slice().sort().join(":")}`;
      const launchDay = board.campaign.launchOn ? toDay(board.campaign.launchOn) : undefined;
      out.push({
        key,
        kind: "resolve_conflict",
        title: c.text,
        why: c.kind === "unassigned" ? `${target.channel.name}'s plan depends on it.` : c.kind === "launch_dates" ? `The campaign launches ${board.campaign.launchOn ? formatDay(board.campaign.launchOn, t) : "on a different day"}.` : c.kind === "message" ? "Plans should carry an approved brand message." : "It would arrive too late to use.",
        shared: [],
        campaign: { id: board.campaign.id, name: board.campaign.name },
        plan: planRef(target),
        sourceIds: [],
        receivingChannelIds: [target.channelId],
        dependencyId: c.dependencyId,
        draft: {
          title: clip(c.kind === "launch_dates" ? `Move ${target.channel.name}'s launch to the campaign date` : c.kind === "unassigned" ? `Find an owner: ${c.text.replace(/^Nobody owns "|" yet\.$/g, "")}` : `Fix: ${c.text}`, 160),
          change: c.kind === "launch_dates" ? `Launch "${target.current.title}" on the campaign launch date so every channel goes live together.` : c.text,
          rationale: c.text,
          newLaunchOn: c.kind === "launch_dates" ? launchDay : undefined,
        },
        score: 8,
      });
    }
  }

  const fresh = out.filter((o) => !takenKeys.has(o.key));
  return fresh.sort((a, b) => b.score - a.score).slice(0, f.limit ?? 30);
}

/** The /proposals/new link that saves a suggestion, pre-filled. */
export function proposeLink(brandSlug: string, o: Opportunity) {
  const q = new URLSearchParams({ plan: o.plan.id, title: o.draft.title, change: o.draft.change, rationale: o.draft.rationale, opportunity: o.key, receiving: o.receivingChannelIds.join(",") });
  if (o.sourceIds.length) q.set("sources", o.sourceIds.join(","));
  if (o.draft.newBrief) q.set("brief", o.draft.newBrief.slice(0, 2500));
  if (o.draft.newLaunchOn) q.set("launch", o.draft.newLaunchOn);
  if (o.dependencyId) q.set("dependency", o.dependencyId);
  return `/b/${brandSlug}/proposals/new?${q}`;
}
