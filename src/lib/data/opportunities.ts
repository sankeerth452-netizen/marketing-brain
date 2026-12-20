// Opportunities: suggestions for joint planning, worked out from the records each person can see.
// Four kinds, as the brief asks: test another channel's finding, reuse another team's assets, line up
// teams reaching the same audience, and sort out clashes (unowned needs, launch dates, unapproved
// messages). Each one can be saved to the shared campaign as a proposal, pre-filled with its source
// and receiving channels; once that proposal exists the suggestion isn't offered again.
//
// Matching is plain rules: words two records share, weighted so that words every record uses (the
// product name, say) count for nothing. It never sees anything the viewer can't.
import type { Viewer } from "../access/viewer";
import { isBrandStaff } from "../access/viewer";
import { proposalWhere, visibleWhere } from "../access/scope";
import { daysBetween, formatDay, toDay } from "../dates";
import { db } from "../db";
import { campaignBoard, listPlans, type PlanView } from "./campaigns";
import { addDays, today } from "./shared";
import { words } from "./similarity";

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

// Words that say nothing about the topic in short marketing notes.
const FILLER = new Set(
  "one two three four five six seven eight nine ten first last next week weeks day days month months year ago time times about most many much some any every each other than also only just now still like whether which what when where who how why say says said nothing something keep keeps come comes need needs want go goes around over under per vs versus illustrative figure figures number numbers percent brand team channel campaign plan launch launches live planned shopper shoppers customer customers people show bring short long way".split(" "),
);

// Retail topics that are worded many ways: a question about sizing and a plan about fit are the same topic.
const TOPIC: Record<string, string> = {
  fit: "fit", size: "fit", stretch: "fit", tight: "fit", loose: "fit",
  fabric: "fabric", material: "fabric", seethrough: "fabric", sheer: "fabric", transparent: "fabric", transparency: "fabric", lining: "fabric", opaque: "fabric", texture: "fabric", weave: "fabric",
  price: "price", discount: "price", sale: "price", promotion: "price", promo: "price", offer: "price",
  delivery: "delivery", shipping: "delivery", returns: "delivery", return: "delivery",
};

function topicWords(text: string) {
  return words(text.replace(/see[-\s]through/gi, "seethrough").replace(/\blinings?\b/gi, "sheer"))
    .map((w) => (/(ch|sh|x)e$/.test(w) ? w.slice(0, -1) : w))
    .map((w) => TOPIC[w] ?? w)
    .filter((w) => !FILLER.has(w) && !/^\d+$/.test(w));
}

// What a plan is about, for matching findings and work: not its audience, which most plans share.
const planText = (p: PlanView) => `${p.current.title} ${p.current.objective} ${p.current.message} ${p.current.brief} ${p.current.assets}`;
/** Wrap in quotes unless the text already starts with one. */
const quoted = (s: string) => (/^["“]/.test(s) ? s : `"${s}"`);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
/** Lower-case the first letter for use mid-sentence, leaving acronyms such as "FAQ" alone. */
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** Inverse document frequency over a set of texts: words in most of them count for nothing. */
function weigher(texts: string[][]) {
  const df = new Map<string, number>();
  for (const t of texts) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1);
  const n = Math.max(texts.length, 1);
  return (w: string) => {
    const f = df.get(w) ?? 0;
    if (!f || f / n > 0.45) return 0;
    return Math.log(1 + n / f);
  };
}

function overlap(a: string[], b: string[], weight: (w: string) => number) {
  const bs = new Set(b);
  const shared = [...new Set(a)].filter((w) => bs.has(w) && weight(w) > 0);
  return { shared, score: shared.reduce((n, w) => n + weight(w), 0) };
}

const jaccard = (a: string[], b: string[]) => {
  const A = new Set(a);
  const B = new Set(b);
  const inter = [...A].filter((x) => B.has(x)).length;
  return A.size + B.size ? inter / (A.size + B.size - inter) : 0;
};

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

  const planWords = new Map(plans.map((p) => [p.id, topicWords(planText(p))]));
  const findingWords = new Map(findings.map((u) => [u.id, topicWords(`${u.title} ${u.body}`)]));
  const weight = weigher([...planWords.values(), ...findingWords.values()]);
  const out: Opportunity[] = [];
  const campaignOf = (p: PlanView) => ({ id: p.campaign.id, name: p.campaign.name });
  const planRef = (p: PlanView) => ({ id: p.id, title: p.current.title, channel: p.channel.name, channelId: p.channel.id });

  // 1. Another channel's finding that bears on one of my plans.
  for (const p of mine) {
    const candidates = findings
      .filter((u) => u.channelId !== p.channelId && !usedBy.has(`${u.id}:${p.channelId}`) && !cited.has(`${u.id}:${p.id}`))
      .map((u) => ({ u, ...overlap(findingWords.get(u.id)!, planWords.get(p.id)!, weight) }))
      .filter((x) => x.shared.length >= 1 && x.score >= 1.0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
    for (const { u, shared, score } of candidates) {
      const age = daysBetween(u.observedOn, t);
      out.push({
        key: `test:${u.id}:${p.id}`,
        kind: "test_finding",
        title: `${u.channel.name}: ${quoted(clip(u.title, 90))}`,
        why: `${u.channel.name} saw this ${age === 0 ? "today" : age === 1 ? "yesterday" : `${age} days ago`}. It touches ${p.channel.name}'s plan "${p.current.title}" (${shared.slice(0, 4).join(", ")}).`,
        shared,
        campaign: campaignOf(p),
        plan: planRef(p),
        sourceIds: [u.id],
        receivingChannelIds: [p.channelId],
        draft: {
          title: clip(`Act on ${u.channel.name}'s finding in "${p.current.title}"`, 160),
          change: `Change "${p.current.title}" to respond to what ${u.channel.name} saw: ${clip(u.title, 200)}`,
          rationale: `${u.channel.name} found (${formatDay(u.observedOn, t)}): ${clip(u.body, 600)}`,
          newBrief: p.current.brief || undefined,
        },
        score: 10 + score,
      });
    }
  }

  // 2. Work another team is already making that one of my plans could use.
  for (const p of mine) {
    for (const q of plans) {
      if (q.id === p.id || q.channelId === p.channelId || q.campaignId !== p.campaignId || !q.current.assets.trim()) continue;
      // Already arranged between the two teams, either way round.
      if (deps.some((d) => (d.neededByPlanId === p.id && d.ownerChannelId === q.channelId) || (d.neededByPlanId === q.id && d.ownerChannelId === p.channelId))) continue;
      const assetWords = new Set(topicWords(q.current.assets));
      const { shared, score } = overlap(topicWords(`${q.current.assets} ${q.current.brief}`), planWords.get(p.id)!, weight);
      // One shared word is enough only when it names the asset itself or a shopper topic (fit, fabric…).
      if (!shared.length || score < 1.0 || (shared.length < 2 && !shared.some((w) => assetWords.has(w) || Object.values(TOPIC).includes(w)))) continue;
      out.push({
        key: `reuse:${q.id}:${p.id}`,
        kind: "reuse_asset",
        title: `Reuse ${q.channel.name}'s ${lower(clip(q.current.assets, 80))} in "${p.current.title}"`,
        why: `${q.channel.name} is already making ${lower(clip(q.current.assets, 120))} for "${q.current.title}". It overlaps with ${p.channel.name}'s plan (${shared.slice(0, 4).join(", ")}).`,
        shared,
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
        score: 6 + score,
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
