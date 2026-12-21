// "Have we done this before?" Before a task or proposal is saved, look through the same brand's
// open, finished and dismissed work for something similar, and say why each match came up, how old
// it is, its status and what happened last time. Matching combines exact page matches, keyword
// overlap (with simple word stemming) and trigram similarity of titles; when Claude is connected it
// also checks borderline matches for similar meaning. Only the viewer's brand is ever searched.
import { z } from "zod";
import type { Viewer } from "../access/viewer";
import { askStructured } from "../ai/claude";
import { daysBetween } from "../dates";
import { db } from "../db";
import { RESULT_LABEL } from "./launches";
import { PROPOSAL_STATUS_LABEL } from "./proposals";
import { today } from "./shared";
import { TASK_STATUS_LABEL } from "./tasks";
import { claudeAllowed, recordUsage } from "./usage";

const STOP = new Set(
  "a an and are as at be by for from has have in into is it its of on or our that the their this to was we were will with up out new add make do get set write create update review run check test our your about after before more".split(" "),
);
const CANON: Record<string, string> = { sizing: "size", guidance: "guide", guides: "guide", notes: "guide", note: "guide", faqs: "faq", questions: "faq", clip: "video", clips: "video", footage: "video", videos: "video", pages: "page", emails: "email", newsletter: "email", ads: "ad", advert: "ad", adverts: "ad", copywriting: "copy", text: "copy" };

export function words(text: string): string[] {
  const out = new Set<string>();
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOP.has(raw)) continue;
    let w = CANON[raw] ?? raw;
    if (!CANON[raw]) {
      if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
      else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
      else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    }
    w = CANON[w] ?? w;
    if (!STOP.has(w)) out.add(w);
  }
  return [...out];
}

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

type Candidate = { type: Match["type"]; id: string; title: string; text: string; status: string; date: Date; sim: number; prior?: Match["prior"]; samePage?: string; launchId?: string | null };

/** Find similar work on this brand. `targets` are pages or campaign IDs the new work affects. */
export async function findSimilar(v: Viewer, draft: { title: string; detail?: string; targets?: string[] }, opts: { excludeTaskId?: string; useClaude?: boolean } = {}): Promise<Match[]> {
  const title = draft.title.trim();
  if (title.length < 4) return [];
  const qWords = words(`${title} ${draft.detail ?? ""}`);
  const titleWords = words(title);
  const orQuery = qWords.map((w) => w.replace(/[^a-z0-9]/g, "")).filter(Boolean).join(" | ");
  const t = today(v);

  const tasks = await db.$queryRaw<{ id: string; title: string; detail: string; status: string; createdAt: Date; launchId: string | null; sim: number }[]>`
    SELECT id, title, detail, status::text AS status, "createdAt", "launchId", similarity(title, ${title}) AS sim
    FROM "Task"
    WHERE "brandId" = ${v.brandId}
      AND id <> ${opts.excludeTaskId ?? ""}
      AND (similarity(title, ${title}) > 0.15 OR (${orQuery} <> '' AND to_tsvector('english', title || ' ' || detail) @@ to_tsquery('english', ${orQuery || "x"})))
    ORDER BY sim DESC LIMIT 40`;
  const outcomes = await db.$queryRaw<{ id: string; title: string; summary: string; caveat: string; result: string; reviewedOn: Date; launchId: string | null; sim: number }[]>`
    SELECT id, title, summary, caveat, result::text AS result, "reviewedOn", "launchId", similarity(title, ${title}) AS sim
    FROM "Outcome"
    WHERE "brandId" = ${v.brandId}
      AND (similarity(title, ${title}) > 0.15 OR (${orQuery} <> '' AND to_tsvector('english', title || ' ' || summary) @@ to_tsquery('english', ${orQuery || "x"})))
    ORDER BY sim DESC LIMIT 20`;
  const proposals = await db.$queryRaw<{ id: string; title: string; change: string; status: string; createdAt: Date; decisionNote: string | null; sim: number }[]>`
    SELECT id, title, change, status::text AS status, "createdAt", "decisionNote", similarity(title, ${title}) AS sim
    FROM "Proposal"
    WHERE "brandId" = ${v.brandId} AND status <> 'draft'
      AND (similarity(title, ${title}) > 0.15 OR (${orQuery} <> '' AND to_tsvector('english', title || ' ' || change) @@ to_tsquery('english', ${orQuery || "x"})))
    ORDER BY sim DESC LIMIT 20`;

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
  const extraTaskIds = [...pageFor.keys()].filter((k) => k.startsWith("task:")).map((k) => k.slice(5)).filter((id) => !tasks.some((x) => x.id === id) && id !== opts.excludeTaskId);
  const extraTasks = extraTaskIds.length
    ? (await db.task.findMany({ where: { id: { in: extraTaskIds }, brandId: v.brandId }, select: { id: true, title: true, detail: true, status: true, createdAt: true, launchId: true } })).map((x) => ({ ...x, status: x.status as string, sim: 0 }))
    : [];

  const launchOutcomes = new Map(
    (await db.outcome.findMany({ where: { brandId: v.brandId, launchId: { in: [...tasks, ...extraTasks].map((x) => x.launchId).filter((x): x is string => !!x) } }, select: { launchId: true, result: true, summary: true, caveat: true } })).map((o) => [o.launchId!, o]),
  );

  const candidates: Candidate[] = [
    ...[...tasks, ...extraTasks].map((x) => {
      const o = x.launchId ? launchOutcomes.get(x.launchId) : undefined;
      return {
        type: "task" as const,
        id: x.id,
        title: x.title,
        text: `${x.title} ${x.detail}`,
        status: TASK_STATUS_LABEL[x.status as keyof typeof TASK_STATUS_LABEL] ?? x.status,
        date: x.createdAt,
        sim: Number(x.sim),
        prior: o ? { result: RESULT_LABEL[o.result], summary: o.summary, caveat: o.caveat } : undefined,
        samePage: pageFor.get(`task:${x.id}`),
      };
    }),
    ...outcomes.map((x) => ({
      type: "outcome" as const,
      id: x.id,
      title: x.title,
      text: `${x.title} ${x.summary}`,
      status: `Reviewed: ${RESULT_LABEL[x.result as keyof typeof RESULT_LABEL]}`,
      date: x.reviewedOn,
      sim: Number(x.sim),
      prior: { result: RESULT_LABEL[x.result as keyof typeof RESULT_LABEL], summary: x.summary, caveat: x.caveat },
      samePage: pageFor.get(`outcome:${x.id}`),
      launchId: x.launchId,
    })),
    ...proposals.map((x) => ({
      type: "proposal" as const,
      id: x.id,
      title: x.title,
      text: `${x.title} ${x.change}`,
      status: `Proposal: ${PROPOSAL_STATUS_LABEL[x.status as keyof typeof PROPOSAL_STATUS_LABEL]}${x.status === "dismissed" && x.decisionNote ? ` (${x.decisionNote})` : ""}`,
      date: x.createdAt,
      sim: Number(x.sim),
    })),
  ];

  // How often has each match been marked "different work"? Noisy matches are pushed down.
  const dismissals = await db.similarityDecision.groupBy({
    by: ["matchType", "matchId"],
    where: { brandId: v.brandId, choice: "dismissed", matchId: { in: candidates.map((c) => c.id) } },
    _count: true,
  });
  const dismissedCount = new Map(dismissals.map((d) => [`${d.matchType}:${d.matchId}`, d._count]));

  const scored: (Match & { borderline: boolean; text: string })[] = [];
  for (const c of candidates) {
    const cWords = words(c.text);
    const cTitleWords = words(c.title);
    const shared = titleWords.filter((w) => cTitleWords.includes(w));
    const sharedAll = qWords.filter((w) => cWords.includes(w));
    const overlap = shared.length / Math.max(1, Math.min(titleWords.length, cTitleWords.length));
    let score = Math.max(c.sim, overlap * 0.9);
    const why: string[] = [];
    if (c.samePage) {
      why.push(`Same page or campaign: ${c.samePage}`);
      score = Math.max(score, 0.8);
    }
    if (c.sim >= 0.6) why.push("Almost the same title");
    else if (shared.length >= 2) why.push(`Shares the words: ${shared.join(", ")}`);
    else if (sharedAll.length >= 3) why.push(`Similar details: ${sharedAll.slice(0, 4).join(", ")}`);
    const strong = c.samePage || c.sim >= 0.45 || (shared.length >= 2 && overlap >= 0.5) || (shared.length >= 3);
    const borderline = !strong && (c.sim >= 0.25 || shared.length >= 1 || sharedAll.length >= 3);
    if (!strong && !borderline) continue;
    const n = dismissedCount.get(`${c.type}:${c.id}`) ?? 0;
    if (n >= 3) {
      score *= 0.7;
      why.push(`Marked as different work ${n} times before`);
    }
    if (c.prior?.result === RESULT_LABEL.inconclusive) why.push("Tried before: the result was inconclusive");
    const base = `/b/${v.brandSlug}`;
    const link = c.type === "task" ? `${base}/tasks/${c.id}` : c.type === "proposal" ? `${base}/proposals/${c.id}` : c.launchId ? `${base}/launches/${c.launchId}` : `${base}/launches`;
    scored.push({ type: c.type, id: c.id, link, title: c.title, status: c.status, date: c.date, ageDays: daysBetween(c.date, t), why, score, prior: c.prior, borderline, text: c.text });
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
