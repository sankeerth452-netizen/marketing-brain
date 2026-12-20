// The brand's shared strategy and decision log (brand memory). Everyone on the brand can read it;
// only the brand lead changes it. A change never overwrites: it closes the current version and adds
// a new one, so the strategy on any past date can be shown with the reason it changed.
import { randomUUID } from "node:crypto";
import type { DecisionOutcome, StrategyItem, StrategyKind } from "@prisma/client";
import { z } from "zod";
import { can, type Viewer } from "../access/viewer";
import { parseDay } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { addDays, createOnce, dayField, optionalDay, optionalText, parseInput, today, validFormKey } from "./shared";

export const STRATEGY_KINDS: StrategyKind[] = ["goal", "audience", "positioning", "message", "moment", "measure"];
export const STRATEGY_KIND_LABEL: Record<StrategyKind, string> = {
  goal: "Goals",
  audience: "Priority audiences",
  positioning: "Positioning",
  message: "Approved messages",
  moment: "Commercial moments",
  measure: "Success measures",
};
export const STRATEGY_KIND_SINGULAR: Record<StrategyKind, string> = {
  goal: "Goal",
  audience: "Priority audience",
  positioning: "Positioning",
  message: "Approved message",
  moment: "Commercial moment",
  measure: "Success measure",
};

/** Items in effect on a given day (default: today), grouped later by kind. */
export async function listStrategy(v: Viewer, asOf?: Date): Promise<StrategyItem[]> {
  const day = asOf ?? today(v);
  return db.strategyItem.findMany({
    where: { brandId: v.brandId, effectiveFrom: { lte: day }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: day } }] },
    orderBy: [{ kind: "asc" }, { effectiveFrom: "asc" }],
  });
}

/** Every version of every item, newest first: the brand's memory of what it aimed for and why. */
export async function listStrategyVersions(v: Viewer): Promise<StrategyItem[]> {
  return db.strategyItem.findMany({ where: { brandId: v.brandId }, orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }] });
}

/** All versions of one item, newest first, or null if it isn't on this brand. */
export async function strategyHistory(v: Viewer, lineageId: string): Promise<StrategyItem[] | null> {
  const rows = await db.strategyItem.findMany({ where: { brandId: v.brandId, lineageId }, orderBy: { version: "desc" } });
  return rows.length ? rows : null;
}

/** The brand's approved messages right now. */
export async function approvedMessages(v: Viewer): Promise<StrategyItem[]> {
  return (await listStrategy(v)).filter((s) => s.kind === "message");
}

/** Is this message lineage an approved message today? */
export async function isApprovedMessage(v: Viewer, lineageId: string | null | undefined) {
  if (!lineageId) return false;
  return (await approvedMessages(v)).some((m) => m.lineageId === lineageId);
}

const itemInput = z.object({
  kind: z.enum(STRATEGY_KINDS as [StrategyKind, ...StrategyKind[]], { error: "Choose what kind of item this is." }),
  title: z.string().trim().min(2, "Add a title.").max(200, "Keep the title under 200 characters."),
  body: z.string().trim().max(3000).default(""),
  metric: optionalText(200),
  baseline: optionalText(100),
  target: optionalText(100),
  happensOn: optionalDay("Enter the date it happens."),
  effectiveFrom: optionalDay("Enter the date this takes effect."),
  reason: z.string().trim().min(3, "Say why, so the team can see the reasoning later.").max(1000),
});

function itemData(input: z.output<typeof itemInput>) {
  return {
    kind: input.kind,
    title: input.title,
    body: input.body,
    metric: input.metric ?? null,
    baseline: input.baseline ?? null,
    target: input.target ?? null,
    happensOn: input.happensOn ? parseDay(input.happensOn) : null,
    reason: input.reason,
  };
}

/** Add a new strategy item (brand lead). */
export async function createStrategyItem(v: Viewer, raw: unknown, key: string): Promise<Result<{ lineageId: string }>> {
  if (!can(v, "edit_strategy")) return fail("Only the brand lead can change the strategy.");
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(itemInput, raw);
  if (!p.ok) return fail(p.error);
  const from = p.data.effectiveFrom ? parseDay(p.data.effectiveFrom)! : today(v);
  const row = await createOnce(
    () => db.strategyItem.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key } }),
    () =>
      db.$transaction(async (tx) => {
        const created = await tx.strategyItem.create({
          data: { ...itemData(p.data), brandId: v.brandId, lineageId: randomUUID(), version: 1, effectiveFrom: from, ownerId: v.userId, createdById: v.userId, formKey: key },
        });
        await recordAudit({ brandId: v.brandId, userId: v.userId, action: "strategy.created", recordType: "StrategyItem", recordId: created.id }, tx);
        return created;
      }),
  );
  return ok({ lineageId: row.lineageId });
}

/**
 * Change an item: the current version ends the day before the new one takes effect. `baseVersion` is
 * the version the editor started from; if someone else changed it meanwhile, nothing is overwritten.
 */
export async function reviseStrategyItem(v: Viewer, lineageId: string, raw: unknown, baseVersion: number): Promise<Result<{ version: number }>> {
  if (!can(v, "edit_strategy")) return fail("Only the brand lead can change the strategy.");
  const p = parseInput(itemInput, raw);
  if (!p.ok) return fail(p.error);
  const history = await strategyHistory(v, lineageId);
  if (!history) return missing();
  const current = history[0];
  if (current.version !== baseVersion) {
    // A repeat of this same edit (double click, retried request) is not a conflict.
    if (current.version === baseVersion + 1 && current.createdById === v.userId && current.title === p.data.title && current.reason === p.data.reason) {
      return ok({ version: current.version });
    }
    return fail("Someone changed this item while you were editing. Reload to see the latest version.");
  }
  if (current.effectiveTo && current.effectiveTo < today(v)) return fail("This item has been retired. Add it again as a new item.");
  const from = p.data.effectiveFrom ? parseDay(p.data.effectiveFrom)! : today(v);
  if (from <= current.effectiveFrom) return fail("The change must take effect after the current version started.");
  if (p.data.kind !== current.kind) return fail("An item can't change kind. Add a new item instead.");
  try {
    const created = await db.$transaction(async (tx) => {
      await tx.strategyItem.update({ where: { id: current.id }, data: { effectiveTo: addDays(from, -1) } });
      const next = await tx.strategyItem.create({
        data: { ...itemData(p.data), brandId: v.brandId, lineageId, version: current.version + 1, effectiveFrom: from, ownerId: current.ownerId, createdById: v.userId },
      });
      await recordAudit({ brandId: v.brandId, userId: v.userId, action: "strategy.revised", recordType: "StrategyItem", recordId: next.id, detail: { from: current.version, to: next.version } }, tx);
      return next;
    });
    return ok({ version: created.version });
  } catch (e) {
    const latest = (await strategyHistory(v, lineageId))![0];
    if (latest.version === baseVersion + 1 && latest.createdById === v.userId) return ok({ version: latest.version });
    throw e;
  }
}

/** Stop an item applying from today (it stays in the history with the reason). */
export async function retireStrategyItem(v: Viewer, lineageId: string, reason: string): Promise<Result> {
  if (!can(v, "edit_strategy")) return fail("Only the brand lead can change the strategy.");
  if (reason.trim().length < 3) return fail("Say why it no longer applies.");
  const history = await strategyHistory(v, lineageId);
  if (!history) return missing();
  const current = history[0];
  if (current.effectiveTo && current.effectiveTo < today(v)) return ok(undefined);
  const yesterday = addDays(today(v), -1);
  const end = yesterday < current.effectiveFrom ? current.effectiveFrom : yesterday;
  await db.$transaction(async (tx) => {
    await tx.strategyItem.update({ where: { id: current.id }, data: { effectiveTo: end, reason: `${current.reason}\nRetired: ${reason.trim()}` } });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "strategy.retired", recordType: "StrategyItem", recordId: current.id, detail: { reason } }, tx);
  });
  return ok(undefined);
}

// ---------- decisions ----------

export const DECISION_LABEL: Record<DecisionOutcome, string> = { approved: "Approved", rejected: "Rejected", superseded: "Superseded" };

export async function listDecisions(v: Viewer, limit = 100) {
  return db.decision.findMany({
    where: { brandId: v.brandId },
    orderBy: [{ decidedOn: "desc" }, { createdAt: "desc" }],
    take: limit,
    include: { proposal: { select: { id: true, title: true } } },
  });
}

const decisionInput = z.object({
  title: z.string().trim().min(3, "Add what was decided.").max(200),
  outcome: z.enum(["approved", "rejected", "superseded"], { error: "Choose the outcome." }),
  reason: z.string().trim().min(3, "Say why.").max(2000),
  decidedOn: dayField("Enter the date it was decided."),
  sourceUrl: z.preprocess((x) => (x === "" ? undefined : x), z.url({ protocol: /^https?$/, error: "Enter a full web address, starting with https://" }).optional()),
});

/** Record a decision and its reason (brand lead). */
export async function recordDecision(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!can(v, "decide")) return fail("Only the brand lead can record decisions.");
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(decisionInput, raw);
  if (!p.ok) return fail(p.error);
  const decidedOn = parseDay(p.data.decidedOn)!;
  if (decidedOn > today(v)) return fail("The date can't be in the future.");
  const row = await createOnce(
    () => db.decision.findFirst({ where: { brandId: v.brandId, decidedById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.decision.create({
        data: { brandId: v.brandId, title: p.data.title, outcome: p.data.outcome, reason: p.data.reason, decidedOn, decidedById: v.userId, sourceUrl: p.data.sourceUrl ?? null, formKey: key },
        select: { id: true },
      }),
  );
  return ok(row);
}
