// Launches, reviewed outcomes and the insight trail.
// A launch is one measurable change (several tasks can sit under it). It records what it affects,
// the KPI, how it will be compared and its release date; its outcome is recorded once. An insight
// use records that one team's finding shaped another team's work, which is how the brand lead can
// trace "who changed plans because of whom" back to the original finding.
import type { EvidenceStrength, OutcomeResult, Prisma } from "@prisma/client";
import { z } from "zod";
import { planWhere, visibleWhere } from "../access/scope";
import { can, isBrandStaff, type Viewer } from "../access/viewer";
import { parseDay } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { postableChannels } from "./channels";
import { addDays, createOnce, dayField, isBrandPerson, optionalDay, optionalId, optionalText, parseInput, today, validFormKey } from "./shared";

export const RESULT_LABEL: Record<OutcomeResult, string> = { gain: "Gain", decline: "Decline", flat: "No clear change", inconclusive: "Inconclusive" };
export const STRENGTH_LABEL: Record<EvidenceStrength, string> = { strong: "Strong evidence", moderate: "Moderate evidence", weak: "Weak evidence" };
export const DEFAULT_REVIEW_DAYS = 28;

const include = {
  campaign: { select: { id: true, name: true } },
  tasks: { select: { id: true, title: true, status: true, completedOn: true, implementerId: true, assigneeId: true } },
  outcome: true,
} satisfies Prisma.LaunchInclude;

export async function listLaunches(v: Viewer) {
  return db.launch.findMany({ where: { brandId: v.brandId }, include, orderBy: [{ releasedOn: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }] });
}

export async function getLaunch(v: Viewer, id: string) {
  return db.launch.findFirst({ where: { id, brandId: v.brandId }, include });
}

const lines = (x: unknown) => (typeof x === "string" ? x.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean) : Array.isArray(x) ? x : []);

const launchInput = z.object({
  title: z.string().trim().min(3, "Name the change.").max(200),
  targets: z.preprocess(lines, z.array(z.string().max(500)).min(1, "List at least one page, page group or campaign ID.").max(50)),
  kpi: z.string().trim().min(2, "Name the KPI.").max(200),
  metric: z.enum(["sessions", "clicks", "impressions", "conversions"]).default("sessions"),
  direction: z.enum(["up", "down"]).default("up"),
  comparison: z.enum(["before_after", "new_page"]).default("before_after"),
  releasedOn: optionalDay("Enter the release date."),
  reviewOn: optionalDay("Enter the review date."),
  campaignId: optionalId,
  implementerId: optionalId,
});

/** Record a measurable change. Anyone on the brand can; the review date defaults to four weeks after release. */
export async function createLaunch(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(launchInput, raw);
  if (!p.ok) return fail(p.error);
  const i = p.data;
  if (i.campaignId && !(await db.campaign.count({ where: { id: i.campaignId, brandId: v.brandId } }))) return fail("Choose one of this brand's campaigns.");
  if (i.implementerId && !(await isBrandPerson(v, i.implementerId))) return fail("Choose someone on the brand.");
  const released = i.releasedOn ? parseDay(i.releasedOn) : null;
  if (released && released > today(v)) return fail("The release date can't be in the future. Leave it empty until it goes live.");
  const review = i.reviewOn ? parseDay(i.reviewOn) : released ? addDays(released, DEFAULT_REVIEW_DAYS) : null;
  const row = await createOnce(
    () => db.launch.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.launch.create({
        data: {
          brandId: v.brandId,
          title: i.title,
          targets: i.targets,
          kpi: i.kpi,
          metric: i.metric,
          direction: i.direction,
          comparison: i.comparison,
          releasedOn: released,
          reviewOn: review,
          campaignId: i.campaignId ?? null,
          implementerId: i.implementerId ?? null,
          createdById: v.userId,
          formKey: key,
        },
        select: { id: true },
      }),
  );
  return ok(row);
}

/** Record the date a change went live. Measurement starts here, whatever day each task was completed. */
export async function releaseLaunch(v: Viewer, id: string, raw: { releasedOn?: string; reviewOn?: string }): Promise<Result> {
  const l = await getLaunch(v, id);
  if (!l) return missing();
  if (!isBrandStaff(v) && l.createdById !== v.userId && l.implementerId !== v.userId) return fail("Only the people on this launch or the brand team can record its release.");
  const released = raw.releasedOn ? parseDay(raw.releasedOn) : null;
  if (!released) return fail("Enter the release date.");
  if (released > today(v)) return fail("The release date can't be in the future.");
  const review = raw.reviewOn ? parseDay(raw.reviewOn) : addDays(released, DEFAULT_REVIEW_DAYS);
  if (!review || review <= released) return fail("The review date must be after the release date.");
  await db.$transaction(async (tx) => {
    await tx.launch.update({ where: { id }, data: { releasedOn: released, reviewOn: review } });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "launch.released", recordType: "Launch", recordId: id }, tx);
  });
  return ok(undefined);
}

const outcomeInput = z.object({
  result: z.enum(["gain", "decline", "flat", "inconclusive"], { error: "Choose the result." }),
  strength: z.enum(["strong", "moderate", "weak"], { error: "Choose how strong the evidence is." }),
  summary: z.string().trim().min(5, "Summarise what happened.").max(3000),
  caveat: z.string().trim().max(2000).default(""),
  baseline: optionalText(100),
  current: optionalText(100),
  reviewedOn: dayField("Enter the review date."),
});

/**
 * Record the reviewed outcome of a launch, once. The outcome is counted once however many tasks sat
 * under the launch, and it is linked to any insight that led to the work.
 */
export async function recordOutcome(v: Viewer, launchId: string, raw: unknown): Promise<Result<{ id: string }>> {
  const l = await getLaunch(v, launchId);
  if (!l) return missing();
  if (!l.releasedOn) return fail("Record the release date first: the review compares before and after it.");
  const p = parseInput(outcomeInput, raw);
  if (!p.ok) return fail(p.error);
  const reviewedOn = parseDay(p.data.reviewedOn)!;
  if (reviewedOn > today(v)) return fail("The review date can't be in the future.");
  const row = await createOnce(
    () => db.outcome.findFirst({ where: { launchId, brandId: v.brandId }, select: { id: true } }),
    () =>
      db.$transaction(async (tx) => {
        const o = await tx.outcome.create({
          data: {
            brandId: v.brandId,
            launchId,
            title: l.title,
            result: p.data.result,
            strength: p.data.strength,
            summary: p.data.summary,
            caveat: p.data.caveat,
            baseline: p.data.baseline ?? null,
            current: p.data.current ?? null,
            reviewedOn,
            reviewedById: v.userId,
            approved: can(v, "approve_outcome"),
            approvedById: can(v, "approve_outcome") ? v.userId : null,
          },
          select: { id: true },
        });
        const proposalIds = (await tx.task.findMany({ where: { launchId, proposalId: { not: null } }, select: { proposalId: true } })).map((t) => t.proposalId!);
        const planIds = (await tx.task.findMany({ where: { launchId, planId: { not: null } }, select: { planId: true } })).map((t) => t.planId!);
        await tx.insightUse.updateMany({
          where: { brandId: v.brandId, outcomeId: null, OR: [{ proposalId: { in: proposalIds } }, { planId: { in: planIds } }] },
          data: { outcomeId: o.id },
        });
        await recordAudit({ brandId: v.brandId, userId: v.userId, action: "outcome.recorded", recordType: "Outcome", recordId: o.id, detail: { result: p.data.result } }, tx);
        return o;
      }),
  );
  return ok(row);
}

/** The brand lead approves a reviewed outcome, so answers can treat it as agreed. */
export async function approveOutcome(v: Viewer, id: string): Promise<Result> {
  if (!can(v, "approve_outcome")) return fail("Only the brand lead can approve outcomes.");
  const { count } = await db.outcome.updateMany({ where: { id, brandId: v.brandId }, data: { approved: true, approvedById: v.userId } });
  if (!count) return missing();
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: "outcome.approved", recordType: "Outcome", recordId: id });
  return ok(undefined);
}

export async function listOutcomes(v: Viewer) {
  return db.outcome.findMany({ where: { brandId: v.brandId }, include: { launch: { select: { id: true, title: true, releasedOn: true, kpi: true } } }, orderBy: { reviewedOn: "desc" } });
}

// ---------- insight uses ----------

const useInclude = {
  update: { select: { id: true, title: true, observedOn: true, sourceRef: true, scope: true, agencyId: true, channel: { select: { id: true, name: true } }, agency: { select: { name: true } } } },
  channel: { select: { id: true, name: true } },
  plan: { select: { id: true, scope: true, agencyId: true, versions: { orderBy: { version: "desc" }, take: 1, select: { title: true } } } },
  proposal: { select: { id: true, title: true, status: true, task: { select: { id: true, title: true, status: true, launchId: true } } } },
  outcome: { select: { id: true, title: true, result: true, strength: true, caveat: true, summary: true } },
} satisfies Prisma.InsightUseInclude;

type UseRow = Prisma.InsightUseGetPayload<{ include: typeof useInclude }>;

/** Only uses whose finding the viewer may see (and hide links to plans they can't see). */
async function visibleUses(v: Viewer, rows: UseRow[]) {
  const ok = new Set((await db.update.findMany({ where: { AND: [visibleWhere(v), { id: { in: rows.map((r) => r.updateId) } }] }, select: { id: true } })).map((u) => u.id));
  return rows
    .filter((r) => ok.has(r.updateId))
    .map((r) => (r.plan && r.plan.scope !== "brand_shared" && r.plan.agencyId !== v.agencyId ? { ...r, plan: null } : r));
}

/** "Which channels changed their plans because of another team's insight" in a date range. */
export async function crossChannelUses(v: Viewer, from: Date, to: Date) {
  const rows = await db.insightUse.findMany({ where: { brandId: v.brandId, usedOn: { gte: from, lte: to } }, include: useInclude, orderBy: { usedOn: "desc" } });
  return (await visibleUses(v, rows)).filter((r) => r.update.channel.id !== r.channel.id);
}

/** Who has used one finding. */
export async function usesOfUpdate(v: Viewer, updateId: string) {
  const rows = await db.insightUse.findMany({ where: { brandId: v.brandId, updateId }, include: useInclude, orderBy: { usedOn: "desc" } });
  return visibleUses(v, rows);
}

/** One use with its whole chain: finding, proposal, plan change, task, launch, outcome. */
export async function traceUse(v: Viewer, id: string) {
  const row = await db.insightUse.findFirst({ where: { id, brandId: v.brandId }, include: useInclude });
  if (!row) return null;
  const [use] = await visibleUses(v, [row]);
  if (!use) return null;
  const planVersion = use.proposalId ? await db.channelPlanVersion.findFirst({ where: { proposalId: use.proposalId }, select: { version: true, planId: true, changeNote: true, createdAt: true } }) : null;
  const launchId = use.proposal?.task?.launchId ?? null;
  const launch = launchId ? await db.launch.findFirst({ where: { id: launchId, brandId: v.brandId }, select: { id: true, title: true, releasedOn: true, reviewOn: true } }) : null;
  const visiblePlan = planVersion ? await db.channelPlan.count({ where: { AND: [planWhere(v), { id: planVersion.planId }] } }) : 0;
  return { ...use, planVersion: visiblePlan ? planVersion : null, launch };
}

const useInput = z.object({
  action: z.string().trim().min(5, "Say what your team did with it.").max(1000),
  channelId: z.string().min(1, "Choose your channel."),
  planId: optionalId,
  usedOn: optionalDay("Enter the date."),
});

/** Record that your team used another team's finding. Only for brand-shared findings. */
export async function recordInsightUse(v: Viewer, updateId: string, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const u = await db.update.findFirst({ where: { AND: [visibleWhere(v), { id: updateId }] }, select: { id: true, scope: true, channelId: true } });
  if (!u) return missing();
  if (u.scope !== "brand_shared") return fail("Only findings shared with the brand can be recorded as used.");
  const p = parseInput(useInput, raw);
  if (!p.ok) return fail(p.error);
  if (!(await postableChannels(v)).some((c) => c.id === p.data.channelId)) return fail("Choose a channel your team works on.");
  if (p.data.planId && !(await db.channelPlan.count({ where: { AND: [planWhere(v), { id: p.data.planId }] } }))) return fail("Choose one of the plans.");
  const usedOn = p.data.usedOn ? parseDay(p.data.usedOn)! : today(v);
  if (usedOn > today(v)) return fail("The date can't be in the future.");
  const row = await createOnce(
    () => db.insightUse.findFirst({ where: { brandId: v.brandId, recordedById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.insightUse.create({
        data: { brandId: v.brandId, updateId, channelId: p.data.channelId, planId: p.data.planId ?? null, action: p.data.action, usedOn, recordedById: v.userId, formKey: key },
        select: { id: true },
      }),
  );
  return ok(row);
}

/** Link a use to the reviewed outcome of what the team did (e.g. after the launch was reviewed). */
export async function linkUseOutcome(v: Viewer, useId: string, outcomeId: string): Promise<Result> {
  const [use, outcome] = await Promise.all([
    db.insightUse.findFirst({ where: { id: useId, brandId: v.brandId } }),
    db.outcome.findFirst({ where: { id: outcomeId, brandId: v.brandId } }),
  ]);
  if (!use || !outcome) return missing();
  if (!isBrandStaff(v) && use.recordedById !== v.userId) return fail("Only the person who recorded this, or the brand team, can link it.");
  await db.insightUse.update({ where: { id: useId }, data: { outcomeId } });
  return ok(undefined);
}

