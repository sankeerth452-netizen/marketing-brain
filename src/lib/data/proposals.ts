// Proposals: a suggested change to a plan (or an owner for a dependency), with the findings behind
// it, the channels it affects, a decision owner and a due date. A team drafts it, routes it, and the
// decision owner accepts, amends, defers or dismisses it. Accepting applies the change to the plan
// once, creates one follow-up task, records the decision and tells everyone involved.
import type { Prisma, ProposalStatus } from "@prisma/client";
import { z } from "zod";
import { planWhere, proposalWhere, visibleWhere } from "../access/scope";
import { can, isBrandStaff, type Viewer } from "../access/viewer";
import { parseDay, toDay } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { getPlan } from "./campaigns";
import { brandUserIds, notify, type NewNotice } from "./notifications";
import { addDays, blankToUndefined, createOnce, isBrandPerson, optionalDay, optionalId, parseInput, today, validFormKey } from "./shared";
import { approvedMessages } from "./strategy";

export const PROPOSAL_STATUS_LABEL: Record<ProposalStatus, string> = {
  draft: "Draft",
  pending: "Waiting for a decision",
  accepted: "Accepted",
  amended: "Accepted with changes",
  deferred: "Deferred",
  dismissed: "Dismissed",
};
export const OPEN_STATUSES: ProposalStatus[] = ["pending", "deferred"];

/** The plan fields a proposal may change. */
export const planChangesSchema = z
  .object({
    brief: z.string().trim().max(5000).optional(),
    objective: z.string().trim().max(500).optional(),
    audience: z.string().trim().max(300).optional(),
    assets: z.string().trim().max(1000).optional(),
    messageLineageId: z.string().optional(),
    launchOn: z.string().optional(),
  })
  .strict();
export type PlanChanges = z.infer<typeof planChangesSchema>;

const include = {
  campaign: { select: { id: true, name: true } },
  fromChannel: { select: { id: true, name: true } },
  agency: { select: { id: true, name: true } },
  receiving: { include: { channel: { select: { id: true, name: true } } } },
  sources: { select: { updateId: true } },
  decision: true,
  task: { select: { id: true, title: true, status: true, assigneeId: true, reviewOn: true, dueOn: true } },
  planVersion: { select: { id: true, version: true, planId: true } },
  targetDependency: { select: { id: true, title: true } },
} satisfies Prisma.ProposalInclude;

export type ProposalRow = Prisma.ProposalGetPayload<{ include: typeof include }>;

export async function listProposals(v: Viewer, f: { status?: ProposalStatus[]; campaignId?: string } = {}) {
  return db.proposal.findMany({
    where: { AND: [proposalWhere(v), f.status ? { status: { in: f.status } } : {}, f.campaignId ? { campaignId: f.campaignId } : {}] },
    include,
    orderBy: [{ updatedAt: "desc" }],
  });
}

/**
 * One proposal, or null if this viewer may not see it. Its sources and target plan are each checked
 * against the viewer's own access, so a source they can't see is left out rather than shown.
 */
export async function getProposal(v: Viewer, id: string) {
  const p = await db.proposal.findFirst({ where: { AND: [proposalWhere(v), { id }] }, include });
  if (!p) return null;
  const [sources, targetPlan] = await Promise.all([
    db.update.findMany({
      where: { AND: [visibleWhere(v), { id: { in: p.sources.map((s) => s.updateId) } }] },
      include: { channel: { select: { slug: true, name: true } }, agency: { select: { id: true, name: true } }, owner: { select: { name: true } }, campaign: { select: { id: true, name: true } } },
    }),
    p.targetPlanId ? getPlan(v, p.targetPlanId) : Promise.resolve(null),
  ]);
  return { ...p, sourceUpdates: sources, hiddenSources: p.sources.length - sources.length, targetPlan };
}

const listOf = (x: unknown) => (Array.isArray(x) ? x : typeof x === "string" && x ? x.split(",") : []).map((s) => String(s).trim()).filter(Boolean);

const proposalInput = z.object({
  title: z.string().trim().min(5, "Add a short title for the change.").max(160),
  rationale: z.string().trim().min(5, "Say why, citing what other teams found.").max(3000),
  change: z.string().trim().min(5, "Describe the change.").max(5000),
  campaignId: optionalId,
  targetPlanId: optionalId,
  targetDependencyId: optionalId,
  fromChannelId: optionalId,
  dueOn: optionalDay("Enter the date a decision is needed."),
  newBrief: z.preprocess(blankToUndefined, z.string().trim().max(5000).optional()),
  newLaunchOn: optionalDay("Enter the new launch date."),
  newMessageLineageId: optionalId,
  receivingChannelIds: z.preprocess(listOf, z.array(z.string()).max(10)),
  sourceIds: z.preprocess(listOf, z.array(z.string()).max(20)),
  decisionOwnerId: optionalId,
  opportunityKey: z.preprocess(blankToUndefined, z.string().max(300).optional()),
});

function changesFrom(input: z.output<typeof proposalInput>): PlanChanges | null {
  const c: PlanChanges = {};
  if (input.newBrief) c.brief = input.newBrief;
  if (input.newLaunchOn) c.launchOn = input.newLaunchOn;
  if (input.newMessageLineageId) c.messageLineageId = input.newMessageLineageId;
  return Object.keys(c).length ? c : null;
}

async function checkRefs(v: Viewer, input: z.output<typeof proposalInput>): Promise<string | null> {
  if (input.campaignId && !(await db.campaign.count({ where: { id: input.campaignId, brandId: v.brandId } }))) return "Choose one of this brand's campaigns.";
  if (input.targetPlanId) {
    const plan = await getPlan(v, input.targetPlanId);
    if (!plan) return "Choose one of the campaign's plans.";
    if (plan.scope !== "brand_shared") return "Share the plan before proposing changes to it.";
  }
  if (input.targetDependencyId && !(await db.dependency.count({ where: { id: input.targetDependencyId, brandId: v.brandId } }))) return "Choose one of the campaign's needs.";
  const channelIds = [...input.receivingChannelIds, ...(input.fromChannelId ? [input.fromChannelId] : [])];
  if (channelIds.length && (await db.channel.count({ where: { id: { in: channelIds }, brandId: v.brandId } })) !== new Set(channelIds).size) return "Choose this brand's channels.";
  if (input.sourceIds.length) {
    const found = await db.update.findMany({ where: { AND: [visibleWhere(v), { id: { in: input.sourceIds } }] }, select: { scope: true } });
    if (found.length !== new Set(input.sourceIds).size) return "One of the findings isn't available.";
    if (found.some((s) => s.scope === "finance_restricted")) return "Finance records can't be attached to a proposal.";
  }
  if (input.newMessageLineageId && !(await approvedMessages(v)).some((m) => m.lineageId === input.newMessageLineageId)) return "Choose one of the approved messages.";
  if (input.decisionOwnerId && !(await db.membership.count({ where: { brandId: v.brandId, userId: input.decisionOwnerId, agencyId: null, revokedAt: null, user: { disabledAt: null } } }))) return "The decision owner must be on the brand team.";
  return null;
}

/** People who can own a decision: the brand team, brand lead first. */
export async function decisionOwners(v: Viewer) {
  const ms = await db.membership.findMany({ where: { brandId: v.brandId, agencyId: null, revokedAt: null, user: { disabledAt: null } }, include: { user: { select: { id: true, name: true } } }, orderBy: [{ role: "asc" }, { createdAt: "asc" }] });
  return ms.map((m) => ({ id: m.user.id, name: m.user.name, lead: m.role === "brand_lead" }));
}

async function defaultDecisionOwner(v: Viewer) {
  const lead = await db.membership.findFirst({ where: { brandId: v.brandId, role: "brand_lead", revokedAt: null, user: { disabledAt: null } }, orderBy: { createdAt: "asc" }, select: { userId: true } });
  return lead?.userId ?? v.userId;
}

/** Draft a proposal. It stays visible only to the drafting team until it is routed for a decision. */
export async function createProposal(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(proposalInput, raw);
  if (!p.ok) return fail(p.error);
  const bad = await checkRefs(v, p.data);
  if (bad) return fail(bad);
  let campaignId = p.data.campaignId ?? null;
  let receiving = p.data.receivingChannelIds;
  if (p.data.targetPlanId) {
    const plan = (await getPlan(v, p.data.targetPlanId))!;
    campaignId = plan.campaignId;
    if (!receiving.includes(plan.channelId)) receiving = [plan.channelId, ...receiving];
  }
  const decisionOwnerId = p.data.decisionOwnerId ?? (await defaultDecisionOwner(v));
  const row = await createOnce(
    () => db.proposal.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.$transaction(async (tx) => {
        const created = await tx.proposal.create({
          data: {
            brandId: v.brandId,
            campaignId,
            title: p.data.title,
            rationale: p.data.rationale,
            change: p.data.change,
            planChanges: changesFrom(p.data) ?? undefined,
            targetPlanId: p.data.targetPlanId ?? null,
            targetDependencyId: p.data.targetDependencyId ?? null,
            fromChannelId: p.data.fromChannelId ?? null,
            agencyId: v.agencyId,
            createdById: v.userId,
            decisionOwnerId,
            dueOn: p.data.dueOn ? parseDay(p.data.dueOn) : addDays(today(v), 3),
            formKey: key,
            opportunityKey: p.data.opportunityKey ?? null,
            receiving: { create: [...new Set(receiving)].map((channelId) => ({ channelId })) },
            sources: { create: [...new Set(p.data.sourceIds)].map((updateId) => ({ updateId })) },
          },
          select: { id: true },
        });
        await recordAudit({ brandId: v.brandId, userId: v.userId, action: "proposal.drafted", recordType: "Proposal", recordId: created.id }, tx);
        return created;
      }),
  );
  return ok(row);
}

/** Who may edit a proposal: the drafting team while it's a draft; the decision owner while it waits. */
export function canEdit(v: Viewer, p: { status: ProposalStatus; agencyId: string | null; createdById: string; decisionOwnerId: string }) {
  if (p.status === "draft") return v.agencyId ? p.agencyId === v.agencyId : p.agencyId === null && (p.createdById === v.userId || isBrandStaff(v));
  if (OPEN_STATUSES.includes(p.status)) return mayDecide(v, p);
  return false;
}

export const mayDecide = (v: Viewer, p: { decisionOwnerId: string }) => p.decisionOwnerId === v.userId || can(v, "decide");

/** Edit the wording or the proposed plan changes (before routing, or by the decision owner before deciding). */
export async function editProposal(v: Viewer, id: string, raw: unknown): Promise<Result> {
  const existing = await db.proposal.findFirst({ where: { AND: [proposalWhere(v), { id }] } });
  if (!existing) return missing();
  if (!canEdit(v, existing)) return fail(existing.status === "draft" ? "Only the team that drafted this can edit it." : "Only the decision owner can change it now.");
  const p = parseInput(proposalInput, raw);
  if (!p.ok) return fail(p.error);
  const bad = await checkRefs(v, p.data);
  if (bad) return fail(bad);
  await db.$transaction(async (tx) => {
    await tx.proposal.update({
      where: { id },
      data: {
        title: p.data.title,
        rationale: p.data.rationale,
        change: p.data.change,
        planChanges: changesFrom(p.data) ?? undefined,
        dueOn: p.data.dueOn ? parseDay(p.data.dueOn) : existing.dueOn,
        ...(existing.status === "draft" && p.data.decisionOwnerId ? { decisionOwnerId: p.data.decisionOwnerId } : {}),
      },
    });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "proposal.edited", recordType: "Proposal", recordId: id, detail: { status: existing.status } }, tx);
  });
  return ok(undefined);
}

/** Send a draft to its decision owner. Repeating it changes nothing. */
export async function routeProposal(v: Viewer, id: string): Promise<Result> {
  const existing = await db.proposal.findFirst({ where: { AND: [proposalWhere(v), { id }] }, include: { receiving: true } });
  if (!existing) return missing();
  if (existing.status !== "draft") return ok(undefined);
  if (!canEdit(v, existing)) return fail("Only the team that drafted this can send it.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.proposal.updateMany({ where: { id, status: "draft" }, data: { status: "pending", routedAt: new Date() } });
    if (count !== 1) return;
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "proposal.routed", recordType: "Proposal", recordId: id }, tx);
    await notify(
      [{ brandId: v.brandId, userId: existing.decisionOwnerId, kind: "proposal_routed", recordType: "Proposal", recordId: id, title: `Decision needed: ${existing.title}`, link: `/b/${v.brandSlug}/proposals/${id}` }].filter((n) => n.userId !== v.userId),
      tx,
    );
  });
  return ok(undefined);
}

const decisionInput = z.object({
  decision: z.enum(["accept", "amend", "defer", "dismiss"], { error: "Choose a decision." }),
  note: z.preprocess(blankToUndefined, z.string().trim().max(2000).optional()),
  reviewOn: optionalDay("Enter the review date."),
  dueOn: optionalDay("Enter the new date."),
  assigneeId: optionalId,
});

/**
 * Decide a proposal. Accept (or amend, after editing) applies the change once: a new plan version
 * tied to this proposal, one follow-up task with owners and a review date, a decision record, and
 * notices to the teams involved. Deferring needs a new date; dismissing needs a reason, and the
 * dismissed proposal stays visible.
 */
export async function decideProposal(v: Viewer, id: string, raw: unknown): Promise<Result<{ status: ProposalStatus }>> {
  const existing = await db.proposal.findFirst({ where: { AND: [proposalWhere(v), { id }] }, include: { sources: { include: { update: { select: { channelId: true, agencyId: true, scope: true } } } }, receiving: true } });
  if (!existing) return missing();
  if (!mayDecide(v, existing)) return fail("Only the decision owner can decide this.");
  const p = parseInput(decisionInput, raw);
  if (!p.ok) return fail(p.error);
  const { decision } = p.data;
  const target: ProposalStatus = decision === "accept" ? "accepted" : decision === "amend" ? "amended" : decision === "defer" ? "deferred" : "dismissed";
  if (!OPEN_STATUSES.includes(existing.status)) {
    if (existing.status === target) return ok({ status: target }); // a repeat of the same decision
    return fail(existing.status === "draft" ? "This hasn't been sent for a decision yet." : "This has already been decided.");
  }
  if (decision === "dismiss" && !p.data.note) return fail("Say why it was dismissed, so the team can learn from it.");
  if (decision === "defer" && !p.data.dueOn) return fail("Choose when to look at it again.");
  if (p.data.assigneeId && !(await isBrandPerson(v, p.data.assigneeId))) return fail("Choose someone on the brand.");

  const t = today(v);
  const plan = existing.targetPlanId ? await getPlan(v, existing.targetPlanId) : null;
  const changes = existing.planChanges ? planChangesSchema.safeParse(existing.planChanges) : null;
  const link = `/b/${v.brandSlug}/proposals/${id}`;

  try {
    await db.$transaction(async (tx) => {
      const { count } = await tx.proposal.updateMany({
        where: { id, status: { in: OPEN_STATUSES } },
        data: {
          status: target,
          decidedById: decision === "defer" ? null : v.userId,
          decidedAt: decision === "defer" ? null : new Date(),
          decisionNote: p.data.note ?? null,
          ...(decision === "defer" ? { dueOn: parseDay(p.data.dueOn!) } : {}),
          ...(decision === "accept" || decision === "amend" ? { reviewOn: p.data.reviewOn ? parseDay(p.data.reviewOn) : addDays(t, 28) } : {}),
        },
      });
      if (count !== 1) throw new DecidedMeanwhile();
      await recordAudit({ brandId: v.brandId, userId: v.userId, action: `proposal.${target}`, recordType: "Proposal", recordId: id, detail: { note: p.data.note ?? null } }, tx);
      if (decision === "defer") return;

      await tx.decision.create({
        data: {
          brandId: v.brandId,
          title: existing.title,
          outcome: decision === "dismiss" ? "rejected" : "approved",
          reason: p.data.note ?? existing.rationale,
          decidedOn: t,
          decidedById: v.userId,
          proposalId: id,
        },
      });
      if (decision === "dismiss") return;

      const reviewOn = p.data.reviewOn ? parseDay(p.data.reviewOn)! : addDays(t, 28);
      // 1. The change itself, applied to the plan exactly once.
      if (plan && changes?.success) {
        const c = changes.data;
        const cur = plan.current;
        const messages = c.messageLineageId ? await approvedMessages(v) : [];
        const msg = messages.find((m) => m.lineageId === c.messageLineageId);
        const launchOn = c.launchOn ? parseDay(c.launchOn) : cur.launchOn;
        const version = plan.currentVersion + 1;
        await tx.channelPlanVersion.create({
          data: {
            planId: plan.id,
            version,
            title: cur.title,
            objective: c.objective ?? cur.objective,
            audience: c.audience ?? cur.audience,
            message: msg ? msg.title : cur.message,
            messageLineageId: msg ? msg.lineageId : cur.messageLineageId,
            brief: c.brief ?? cur.brief,
            assets: c.assets ?? cur.assets,
            startsOn: cur.startsOn,
            endsOn: launchOn && launchOn > cur.endsOn ? launchOn : cur.endsOn,
            launchOn,
            status: cur.status,
            ownerId: cur.ownerId,
            changeNote: `Agreed change: ${existing.title}${p.data.note ? ` (${p.data.note})` : ""}`,
            proposalId: id,
            createdById: v.userId,
          },
        });
        const moved = await tx.channelPlan.updateMany({ where: { id: plan.id, currentVersion: plan.currentVersion }, data: { currentVersion: version } });
        if (moved.count !== 1) throw new PlanMoved();
      }
      if (existing.targetDependencyId && existing.receiving[0]) {
        await tx.dependency.update({ where: { id: existing.targetDependencyId }, data: { ownerChannelId: existing.receiving[0].channelId } });
      }
      // 2. One follow-up task with owners and a review date.
      const ownerChannelId = plan?.channelId ?? existing.receiving[0]?.channelId ?? null;
      await tx.task.create({
        data: {
          brandId: v.brandId,
          title: existing.title,
          detail: existing.change,
          campaignId: existing.campaignId,
          planId: plan?.id ?? null,
          ownerChannelId,
          creatorId: existing.createdById,
          assigneeId: p.data.assigneeId ?? plan?.current.ownerId ?? existing.createdById,
          reviewOn,
          dueOn: plan?.current.launchOn ?? null,
          proposalId: id,
        },
      });
      // 3. The thread from each other team's finding to this channel's work.
      const usedBy = ownerChannelId;
      if (usedBy) {
        for (const s of existing.sources) {
          if (s.update.channelId === usedBy || s.update.scope !== "brand_shared") continue;
          await tx.insightUse.create({
            data: { brandId: v.brandId, updateId: s.updateId, channelId: usedBy, planId: plan?.id ?? null, proposalId: id, action: existing.title, usedOn: t, recordedById: v.userId },
          });
        }
      }
    });
  } catch (e) {
    if (e instanceof DecidedMeanwhile) {
      const now = await db.proposal.findUnique({ where: { id }, select: { status: true } });
      return now?.status === target ? ok({ status: target }) : fail("Someone decided this while you were looking at it. Reload to see the decision.");
    }
    if (e instanceof PlanMoved) return fail("The plan changed while you were deciding. Reload to see the latest version, then decide again.");
    throw e;
  }

  // Tell everyone involved: the proposer's team, the plan's team, and the teams whose findings it used.
  const agencies = new Set<string>();
  if (existing.agencyId) agencies.add(existing.agencyId);
  if (plan?.agencyId) agencies.add(plan.agencyId);
  for (const s of existing.sources) if (s.update.agencyId && s.update.scope === "brand_shared") agencies.add(s.update.agencyId);
  const recipients = new Set<string>([existing.createdById]);
  for (const a of agencies) for (const u of await brandUserIds(v.brandId, { agencyId: a })) recipients.add(u);
  if (plan && !plan.agencyId) recipients.add(plan.current.ownerId);
  recipients.delete(v.userId);
  const verb = target === "deferred" ? "deferred" : target === "dismissed" ? "dismissed" : "approved";
  const notices: NewNotice[] = [...recipients].map((userId) => ({ brandId: v.brandId, userId, kind: `proposal_${target}`, recordType: "Proposal", recordId: id, title: `Proposal ${verb}: ${existing.title}`, link }));
  await notify(notices);
  return ok({ status: target });
}

class DecidedMeanwhile extends Error {}
class PlanMoved extends Error {}

/** Show a date for a form field. */
export const dayValue = (d: Date | null | undefined) => (d ? toDay(d) : "");

/** Proposals waiting on this viewer. */
export async function myOpenDecisions(v: Viewer) {
  return db.proposal.findMany({
    where: { brandId: v.brandId, status: { in: OPEN_STATUSES }, ...(can(v, "decide") ? {} : { decisionOwnerId: v.userId }) },
    orderBy: { dueOn: "asc" },
    select: { id: true, title: true, dueOn: true, status: true },
  });
}

/** Plans this viewer may propose changes to (shared plans on live campaigns). */
export async function proposablePlans(v: Viewer) {
  return db.channelPlan.findMany({
    where: { AND: [planWhere(v), { scope: "brand_shared", campaign: { status: { not: "reviewed" } } }] },
    include: { channel: { select: { name: true } }, campaign: { select: { name: true } }, versions: { orderBy: { version: "desc" }, take: 1, select: { title: true, brief: true, launchOn: true } } },
    orderBy: [{ campaign: { startsOn: "desc" } }, { channel: { sortOrder: "asc" } }],
  });
}
