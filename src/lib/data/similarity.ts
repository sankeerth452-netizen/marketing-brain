// "Have we done this before?" Before a task or proposal is saved, look through the same brand's
// open, finished and dismissed work for something similar, and say why each match came up, how old
// it is, its status and what happened last time. Matching combines exact page matches with meaning and
// shared words (lib/ai/rank.ts), so a reworded task is still found; when Claude is connected it also
// checks borderline matches. Only the viewer's brand is ever searched.
import { z } from "zod";
import type { Viewer } from "../access/viewer";
import { askStructured } from "../ai/claude";
import { index } from "../ai/rank";
import { daysBetween } from "../dates";
import { db } from "../db";
import { RESULT_LABEL } from "./launches";
import { PROPOSAL_STATUS_LABEL } from "./proposals";
import { today } from "./shared";
import { TASK_STATUS_LABEL } from "./tasks";
import { claudeAllowed, recordUsage } from "./usage";

export type Match = {
  type: "task" | "outcome" | "proposal";
  id: string;
  /** Where to open it. */
  link: string;
  title: string;
  status: string;
  date: Date;
  ageDays: number;
  why: string[];
  score: number;
  prior?: { result: string; summary: string; caveat: string };
};

/** Clear enough to show. Set from the scored questions in evals/: unrelated work stays under it. */
const LIKELY = 0.42;
/** Worth asking Claude about, when it's connected. */
const POSSIBLE = 0.3;

type Candidate = { type: Match["type"]; id: string; title: string; text: string; status: string; date: Date; prior?: Match["prior"]; samePage?: string; launchId?: string | null };

/** Find similar work on this brand. `targets` are pages or campaign IDs the new work affects. */
export async function findSimilar(v: Viewer, draft: { title: string; detail?: string; targets?: string[] }, opts: { excludeTaskId?: string; useClaude?: boolean } = {}): Promise<Match[]> {
  const title = draft.title.trim();
  if (title.length < 4) return [];
  const t = today(v);

  // Every earlier piece of work on this brand is compared, newest first if there is a great deal of it.
  const [tasks, outcomes, proposals] = await Promise.all([
    db.task.findMany({ where: { brandId: v.brandId, id: { not: opts.excludeTaskId ?? "" } }, orderBy: { createdAt: "desc" }, take: 3000, select: { id: true, title: true, detail: true, status: true, createdAt: true, launchId: true } }),
    db.outcome.findMany({ where: { brandId: v.brandId }, orderBy: { reviewedOn: "desc" }, take: 1000, select: { id: true, title: true, summary: true, caveat: true, result: true, reviewedOn: true, launchId: true } }),
    db.proposal.findMany({ where: { brandId: v.brandId, status: { not: "draft" } }, orderBy: { createdAt: "desc" }, take: 1000, select: { id: true, title: true, change: true, status: true, createdAt: true, decisionNote: true } }),
  ]);

  // Exact page or campaign matches through launches.
  const targets = (draft.targets ?? []).map((x) => x.trim()).filter(Boolean);
  const samePage = targets.length
    ? await db.launch.findMany({ where: { brandId: v.brandId, targets: { hasSome: targets } }, select: { id: true, targets: true, tasks: { select: { id: true } }, outcome: { select: { id: true } } } })
    : [];
  const pageFor = new Map<string, string>();
  for (const l of samePage) {
    const hit = l.targets.find((x) => targets.includes(x))!;
    for (const tk of l.tasks) pageFor.set(`task:${tk.id}`, hit);
    if (l.outcome) pageFor.set(`outcome:${l.outcome.id}`, hit);
  }
  const launchOutcomes = new Map(
    (await db.outcome.findMany({ where: { brandId: v.brandId, launchId: { not: null } }, select: { launchId: true, result: true, summary: true, caveat: true } })).map((o) => [o.launchId!, o]),
  );

  const candidates: Candidate[] = [
    ...tasks.map((x) => {
      const o = x.launchId ? launchOutcomes.get(x.launchId) : undefined;
      return {
        type: "task" as const,
        id: x.id,
        title: x.title,
        text: `${x.title} ${x.detail}`,
        status: TASK_STATUS_LABEL[x.status],
        date: x.createdAt,
        prior: o ? { result: RESULT_LABEL[o.result], summary: o.summary, caveat: o.caveat } : undefined,
        samePage: pageFor.get(`task:${x.id}`),
      };
    }),
    ...outcomes.map((x) => ({
      type: "outcome" as const,
      id: x.id,
      title: x.title,
      text: `${x.title} ${x.summary}`,
      status: `Reviewed: ${RESULT_LABEL[x.result]}`,
      date: x.reviewedOn,
      prior: { result: RESULT_LABEL[x.result], summary: x.summary, caveat: x.caveat },
      samePage: pageFor.get(`outcome:${x.id}`),
      launchId: x.launchId,
    })),
    ...proposals.map((x) => ({
      type: "proposal" as const,
      id: x.id,
      title: x.title,
      text: `${x.title} ${x.change}`,
      status: `Proposal: ${PROPOSAL_STATUS_LABEL[x.status]}${x.status === "dismissed" && x.decisionNote ? ` (${x.decisionNote})` : ""}`,
      date: x.createdAt,
    })),
  ];

  // Titles say what the work is; the details of the new work only add to it.
  const ix = index(candidates.map((c) => ({ item: c, title: c.title, text: c.type === "task" ? "" : c.text })));
  const byDetail = draft.detail?.trim() ? new Map(ix.search(`${title}. ${draft.detail.slice(0, 600)}`).map((r) => [r.item, r.score])) : null;
  const ranked = ix
    .search(title)
    .map((r) => ({ ...r, score: Math.max(r.score, 0.6 * r.score + 0.4 * (byDetail?.get(r.item) ?? 0)) }))
    .filter((r) => r.item.samePage || r.score >= POSSIBLE);

  // How often has each match been marked "different work"? Noisy matches are pushed down.
  const dismissals = await db.similarityDecision.groupBy({
    by: ["matchType", "matchId"],
    where: { brandId: v.brandId, choice: "dismissed", matchId: { in: ranked.map((r) => r.item.id) } },
    _count: true,
  });
  const dismissedCount = new Map(dismissals.map((d) => [`${d.matchType}:${d.matchId}`, d._count]));

  const scored: (Match & { borderline: boolean; text: string })[] = [];
  for (const { item: c, score: raw, meaning, shared } of ranked) {
    let score = Math.min(1, raw);
    const why: string[] = [];
    if (c.samePage) {
      why.push(`Same page or campaign: ${c.samePage}`);
      score = Math.max(score, 0.8);
    }
    if (meaning >= 0.85) why.push("Almost the same title");
    else if (shared.length >= 2) why.push(`Both are about: ${shared.slice(0, 4).join(", ")}`);
    else if (score >= LIKELY) why.push(shared.length ? `A similar piece of work (${shared[0]})` : "A similar piece of work, worded differently");
    const n = dismissedCount.get(`${c.type}:${c.id}`) ?? 0;
    if (n >= 3) {
      score *= 0.7;
      why.push(`Marked as different work ${n} times before`);
    }
    if (c.prior?.result === RESULT_LABEL.inconclusive) why.push("Tried before: the result was inconclusive");
    const base = `/b/${v.brandSlug}`;
    const link = c.type === "task" ? `${base}/tasks/${c.id}` : c.type === "proposal" ? `${base}/proposals/${c.id}` : c.launchId ? `${base}/launches/${c.launchId}` : `${base}/launches`;
    scored.push({ type: c.type, id: c.id, link, title: c.title, status: c.status, date: c.date, ageDays: daysBetween(c.date, t), why, score, prior: c.prior, borderline: !c.samePage && raw < LIKELY, text: c.text });
  }

  let keep = scored.filter((m) => !m.borderline);
  const borderline = scored.filter((m) => m.borderline).sort((a, b) => b.score - a.score).slice(0, 8);
  if (borderline.length && (opts.useClaude ?? true) && (await claudeAllowed(v.brandId))) {
    try {
      const { value, usage } = await askStructured({
        system:
          "You compare a new piece of marketing work with earlier work from the same brand. For each earlier item, decide whether it is the same or a closely related piece of work (for example a reworded version of the same task), not merely on a similar topic. Give a short plain-English reason.",
        prompt: `New work: ${title}\n${draft.detail ?? ""}\n\nEarlier items:\n${borderline.map((b, i) => `${i + 1}. [${b.type}] ${b.text}`).join("\n")}`,
        schema: z.object({ items: z.array(z.object({ index: z.number().int(), related: z.boolean(), reason: z.string() })) }),
        effort: "low",
        maxTokens: 2000,
      });
      await recordUsage(v.brandId, v.userId, "similar_work", usage);
      for (const it of value.items) {
        const b = borderline[it.index - 1];
        if (b && it.related) {
          b.why.unshift(`Similar meaning: ${it.reason}`);
          b.score = Math.max(b.score, 0.5);
          keep.push(b);
        }
      }
    } catch {
      // If Claude is unavailable, keep only the clear matches.
    }
  }
  keep = keep.sort((a, b) => b.score - a.score).slice(0, 5);
  return keep.map(({ borderline: _b, text: _t, ...m }) => m);
}

/** Remember what someone did with a match: opened it, linked as follow-up, or marked it as different work. */
export async function recordSimilarityChoice(v: Viewer, raw: { draftTitle: string; matchType: string; matchId: string; choice: string }) {
  if (!["task", "outcome", "proposal"].includes(raw.matchType) || !["opened", "follow_up", "dismissed"].includes(raw.choice)) return;
  await db.similarityDecision.create({
    data: { brandId: v.brandId, userId: v.userId, draftTitle: raw.draftTitle.slice(0, 200), matchType: raw.matchType, matchId: raw.matchId, choice: raw.choice },
  });
}

/** Which matches are most often dismissed: shown to the brand team to tune noisy alerts. */
export async function noisyMatches(v: Viewer) {
  const rows = await db.similarityDecision.groupBy({ by: ["matchType", "matchId", "choice"], where: { brandId: v.brandId }, _count: true });
  const byMatch = new Map<string, { matchType: string; matchId: string; dismissed: number; used: number }>();
  for (const r of rows) {
    const k = `${r.matchType}:${r.matchId}`;
    const m = byMatch.get(k) ?? { matchType: r.matchType, matchId: r.matchId, dismissed: 0, used: 0 };
    if (r.choice === "dismissed") m.dismissed += r._count;
    else m.used += r._count;
    byMatch.set(k, m);
  }
  return [...byMatch.values()].sort((a, b) => b.dismissed - a.dismissed).slice(0, 10);
}
