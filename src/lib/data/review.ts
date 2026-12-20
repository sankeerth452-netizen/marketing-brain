// The monthly account review: the brand's setup (how it makes money, the number it is judged on),
// business outcomes per month with how complete each figure is, decisions with their follow-up, the
// report's written summary, and the monthly report itself.
//
// The report is material that may be shared outside the workspace, so it only uses records shared with
// the whole brand, and fees and spend appear only when someone with billing access explicitly asks.
import type { Coverage, OutcomeUnit } from "@prisma/client";
import { z } from "zod";
import { visibleWhere } from "../access/scope";
import { can, isBrandStaff, type Viewer } from "../access/viewer";
import { monthEnd, monthStart, parseDay } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { crossChannelUses } from "./launches";
import { listChannelMonths } from "./spend";
import { createOnce, optionalDay, optionalText, parseInput, today, validFormKey } from "./shared";

export const UNIT_LABEL: Record<OutcomeUnit, string> = { money: "Dollars (AUD)", count: "Count", percent: "Percent" };
export const COVERAGE_LABEL: Record<Coverage, string> = { missing: "Not in yet", partial: "Part of the month", reconciled: "Checked against the source" };

/** "A$198,000", "80", "4.5%". */
export function formatOutcome(value: number | null | undefined, unit: OutcomeUnit): string {
  if (value === null || value === undefined) return "Not in yet";
  if (unit === "money") return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }).format(value).replace(/^\$/, "A$");
  if (unit === "percent") return `${value.toLocaleString("en-AU", { maximumFractionDigits: 1 })}%`;
  return value.toLocaleString("en-AU", { maximumFractionDigits: 1 });
}

/** How far the observed figure is from target, as a share of target (null when there is nothing to compare). */
export const progress = (s: { target: number; observed: number | null }) => (s.observed === null || !s.target ? null : s.observed / s.target);

// ---------- account setup ----------

export async function brandProfile(v: Viewer) {
  const [brand, goal] = await Promise.all([
    db.brand.findUniqueOrThrow({ where: { id: v.brandId }, select: { businessModel: true, outcomeMetric: true, outcomeUnit: true, outcomeSource: true, reportingOwner: true } }),
    db.strategyItem.findFirst({ where: { brandId: v.brandId, kind: "goal", effectiveTo: null }, orderBy: { effectiveFrom: "desc" }, select: { title: true, metric: true, target: true, lineageId: true } }),
  ]);
  return { ...brand, goal };
}

const profileInput = z.object({
  businessModel: optionalText(80),
  outcomeMetric: z.string().trim().min(2, "Name the number the brand is judged on, like net sales.").max(80),
  outcomeUnit: z.enum(["money", "count", "percent"], { error: "Choose how it's measured." }),
  outcomeSource: z.string().trim().min(2, "Say where the figure comes from.").max(160),
  reportingOwner: z.string().trim().min(2, "Name who reports it.").max(80),
});

/** Change the account setup (brand team). */
export async function saveProfile(v: Viewer, raw: unknown): Promise<Result> {
  if (!can(v, "review_account")) return fail("Only the brand team can change the account setup.");
  const p = parseInput(profileInput, raw);
  if (!p.ok) return fail(p.error);
  await db.brand.update({ where: { id: v.brandId }, data: { businessModel: p.data.businessModel ?? null, outcomeMetric: p.data.outcomeMetric, outcomeUnit: p.data.outcomeUnit, outcomeSource: p.data.outcomeSource, reportingOwner: p.data.reportingOwner } });
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: "review.profile_saved", recordType: "Brand", recordId: v.brandId });
  return ok(undefined);
}

// ---------- business outcomes ----------

export async function listScores(v: Viewer, month: Date) {
  return db.outcomeScore.findMany({ where: { brandId: v.brandId, month: monthStart(month) }, orderBy: { createdAt: "asc" } });
}

const blank = (x: unknown) => (typeof x === "string" && x.trim() === "" ? undefined : x);
const scoreInput = z.object({
  metric: z.string().trim().min(2, "Name the outcome.").max(80),
  unit: z.enum(["money", "count", "percent"], { error: "Choose how it's measured." }),
  target: z.coerce.number({ error: "Enter the target." }).min(0, "The target can't be negative.").max(1e12),
  observed: z.preprocess(blank, z.coerce.number({ error: "Enter the figure as a number." }).min(0, "The figure can't be negative.").max(1e12).optional()),
  coverage: z.enum(["missing", "partial", "reconciled"], { error: "Choose how complete the figure is." }),
  dataThrough: optionalDay("Enter the last day the figure covers."),
  source: z.string().trim().min(2, "Say where the figure comes from.").max(160),
  dataOwner: z.string().trim().min(2, "Name who owns the figure.").max(80),
});

/** The rules a monthly figure has to meet. Returns a message, or null when it is fine. */
export function scoreProblem(i: { observed?: number; coverage: Coverage; dataThrough?: string }, month: Date, todayDate: Date): string | null {
  if (i.coverage === "missing" && i.observed !== undefined) return "Choose 'Part of the month' or 'Checked against the source' when you enter a figure.";
  if (i.coverage !== "missing" && (i.observed === undefined || !i.dataThrough)) return "Enter the figure and the last day it covers.";
  if (i.dataThrough) {
    const d = parseDay(i.dataThrough)!;
    if (d < monthStart(month) || d > monthEnd(month)) return "The last day covered must fall in the month you're reviewing.";
    if (d > todayDate) return "The last day covered can't be in the future.";
  }
  return null;
}

/** Add or change one month's figure for an outcome (brand team). One outcome per month: a second one is refused. */
export async function saveScore(v: Viewer, month: Date, raw: unknown, key: string, id?: string): Promise<Result<{ id: string }>> {
  if (!can(v, "review_account")) return fail("Only the brand team can record business outcomes.");
  const p = parseInput(scoreInput, raw);
  if (!p.ok) return fail(p.error);
  const m = monthStart(month);
  const problem = scoreProblem(p.data, m, today(v));
  if (problem) return fail(problem);
  if (!id) {
    if (!validFormKey(key)) return fail("Please refresh the page and try again.");
    const repeat = await db.outcomeScore.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } });
    if (repeat) return ok(repeat);
  }
  const metricKey = p.data.metric.toLowerCase();
  const clash = await db.outcomeScore.findFirst({ where: { brandId: v.brandId, month: m, metricKey, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (clash) return fail("This outcome already has a figure for that month. Change that one instead.");
  const data = {
    metric: p.data.metric,
    metricKey,
    unit: p.data.unit,
    target: p.data.target,
    observed: p.data.observed ?? null,
    coverage: p.data.coverage,
    dataThrough: p.data.dataThrough ? parseDay(p.data.dataThrough) : null,
    source: p.data.source,
    dataOwner: p.data.dataOwner,
    updatedById: v.userId,
  };
  if (id) {
    const existing = await db.outcomeScore.findFirst({ where: { id, brandId: v.brandId }, select: { id: true } });
    if (!existing) return missing();
    await db.outcomeScore.update({ where: { id }, data });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "review.score_updated", recordType: "OutcomeScore", recordId: id });
    return ok({ id });
  }
  const row = await createOnce(
    () => db.outcomeScore.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () => db.outcomeScore.create({ data: { ...data, brandId: v.brandId, month: m, createdById: v.userId, formKey: key }, select: { id: true } }),
  );
  return ok(row);
}

// ---------- decisions and follow-up ----------

/** Decisions with a follow-up that was open at some point during the month. */
export async function listFollowUps(v: Viewer, month: Date) {
  const start = monthStart(month);
  const end = monthEnd(month);
  return db.decision.findMany({
    where: { brandId: v.brandId, decidedOn: { lte: end }, OR: [{ owner: { not: null } }, { reviewBy: { not: null } }], AND: [{ OR: [{ doneOn: null }, { doneOn: { gte: start } }] }] },
    orderBy: [{ doneOn: { sort: "asc", nulls: "first" } }, { reviewBy: { sort: "asc", nulls: "last" } }],
    include: { proposal: { select: { id: true, title: true } } },
  });
}

const followUpInput = z.object({
  title: z.string().trim().min(3, "Say what was decided or promised.").max(200),
  owner: z.string().trim().min(2, "Name who follows it up.").max(80),
  decidedOn: z.string().refine((s) => parseDay(s) !== null, "Enter the date it was raised."),
  reviewBy: z.string().refine((s) => parseDay(s) !== null, "Enter the date to check on it."),
  reason: optionalText(2000),
});

/** Record a decision that needs following up (brand lead). */
export async function addFollowUp(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!can(v, "decide")) return fail("Only the brand lead can record decisions.");
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(followUpInput, raw);
  if (!p.ok) return fail(p.error);
  const decidedOn = parseDay(p.data.decidedOn)!;
  const reviewBy = parseDay(p.data.reviewBy)!;
  if (decidedOn > today(v)) return fail("The date it was raised can't be in the future.");
  if (reviewBy < decidedOn) return fail("The check-in date must be on or after the date it was raised.");
  const row = await createOnce(
    () => db.decision.findFirst({ where: { brandId: v.brandId, decidedById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.decision.create({
        data: { brandId: v.brandId, title: p.data.title, outcome: "approved", reason: p.data.reason ?? "", decidedOn, decidedById: v.userId, owner: p.data.owner, reviewBy, formKey: key },
        select: { id: true },
      }),
  );
  return ok(row);
}

const followUpUpdate = z.object({
  owner: z.string().trim().min(2, "Name who follows it up.").max(80),
  reviewBy: z.string().refine((s) => parseDay(s) !== null, "Enter the date to check on it."),
  doneOn: optionalDay("Enter the date it was done."),
  doneNote: optionalText(2000),
});

/** Change who follows a decision up, when to check, or mark it done with what came of it (brand lead). */
export async function updateFollowUp(v: Viewer, id: string, raw: unknown): Promise<Result> {
  const d = await db.decision.findFirst({ where: { id, brandId: v.brandId } });
  if (!d) return missing();
  if (!can(v, "decide")) return fail("Only the brand lead can update decisions.");
  const p = parseInput(followUpUpdate, raw);
  if (!p.ok) return fail(p.error);
  const reviewBy = parseDay(p.data.reviewBy)!;
  const doneOn = p.data.doneOn ? parseDay(p.data.doneOn)! : null;
  if (reviewBy < d.decidedOn) return fail("The check-in date must be on or after the date it was raised.");
  if (doneOn && doneOn < d.decidedOn) return fail("It can't be done before it was raised.");
  if (doneOn && doneOn > today(v)) return fail("The done date can't be in the future.");
  if (doneOn && !p.data.doneNote) return fail("Say what came of it before marking it done.");
  await db.decision.update({ where: { id }, data: { owner: p.data.owner, reviewBy, doneOn, doneNote: p.data.doneNote ?? "" } });
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: doneOn ? "decision.followed_up" : "decision.follow_up_changed", recordType: "Decision", recordId: id });
  return ok(undefined);
}

// ---------- the report ----------

export async function getReportNote(v: Viewer, month: Date) {
  return db.reportNote.findUnique({ where: { brandId_month: { brandId: v.brandId, month: monthStart(month) } } });
}

/** Write or rewrite the month's summary (brand team). Saving the same text twice changes nothing. */
export async function saveReportNote(v: Viewer, month: Date, body: string): Promise<Result> {
  if (!can(v, "review_account")) return fail("Only the brand team can write the report summary.");
  const text = body.trim();
  if (text.length > 6000) return fail("Keep the summary under 6,000 characters.");
  const m = monthStart(month);
  await db.reportNote.upsert({ where: { brandId_month: { brandId: v.brandId, month: m } }, create: { brandId: v.brandId, month: m, body: text, updatedById: v.userId }, update: { body: text, updatedById: v.userId } });
  return ok(undefined);
}

/**
 * Everything in one month's report. Only brand-shared records are used. `finance` is filled only when
 * the viewer has billing access AND asked for it; otherwise it is null.
 */
export async function monthlyReport(v: Viewer, month: Date, opts: { includeFinance?: boolean } = {}) {
  const start = monthStart(month);
  const end = monthEnd(month);
  const shared = { AND: [visibleWhere(v), { scope: "brand_shared" as const }] };
  const [profile, note, scores, followUps, launches, insights, uses] = await Promise.all([
    brandProfile(v),
    getReportNote(v, start),
    listScores(v, start),
    listFollowUps(v, start),
    db.launch.findMany({
      where: { brandId: v.brandId, OR: [{ releasedOn: { gte: start, lte: end } }, { outcome: { reviewedOn: { gte: start, lte: end } } }] },
      include: { outcome: true, campaign: { select: { name: true } } },
      orderBy: { releasedOn: "asc" },
    }),
    db.update.findMany({ where: { ...shared, kind: "signal", observedOn: { gte: start, lte: end } }, include: { channel: { select: { name: true, slug: true } } }, orderBy: { observedOn: "desc" } }),
    crossChannelUses(v, start, end),
  ]);
  const finance = opts.includeFinance && can(v, "see_finance") ? await listChannelMonths(v, start) : null;
  return {
    month: start,
    profile,
    note,
    scores,
    followUps,
    launches,
    insights,
    uses: uses.filter((u) => u.update.scope === "brand_shared"),
    finance,
    canWrite: isBrandStaff(v),
  };
}

export type MonthlyReport = Awaited<ReturnType<typeof monthlyReport>>;
