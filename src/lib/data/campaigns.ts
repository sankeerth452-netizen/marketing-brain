// Campaigns, the channel plans attached to them, and what each plan depends on. Campaigns are
// visible to everyone on the brand. Plans follow the sharing rules in planWhere (drafts stay with
// their agency). Every plan change is a new version, so the agreed version is always visible.
import type { CampaignStatus, ChannelPlanVersion, PlanStatus, Prisma, Scope } from "@prisma/client";
import { z } from "zod";
import { planWhere, visibleWhere } from "../access/scope";
import { can, isBrandStaff, type Viewer } from "../access/viewer";
import { parseDay } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { postableChannels } from "./channels";
import { blankToUndefined, createOnce, dayField, isBrandPerson, optionalDay, optionalId, optionalText, parseInput, today, validFormKey } from "./shared";
import { approvedMessages } from "./strategy";

export const CAMPAIGN_STATUS_LABEL: Record<CampaignStatus, string> = { planning: "Planning", live: "Live", reviewed: "Reviewed" };
export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = { planned: "Planned", live: "Live", reviewed: "Reviewed" };

export async function listCampaigns(v: Viewer) {
  return db.campaign.findMany({
    where: { brandId: v.brandId },
    orderBy: [{ status: "asc" }, { startsOn: "desc" }],
    include: { plans: { where: planWhere(v), select: { id: true, channel: { select: { name: true } } } } },
  });
}

export async function getCampaign(v: Viewer, id: string) {
  return db.campaign.findFirst({ where: { id, brandId: v.brandId } });
}

const planInclude = {
  channel: { select: { id: true, slug: true, name: true, sortOrder: true } },
  agency: { select: { id: true, name: true } },
  versions: { orderBy: { version: "desc" } },
  campaign: { select: { id: true, name: true, launchOn: true, status: true } },
} satisfies Prisma.ChannelPlanInclude;

export type PlanWithVersions = Prisma.ChannelPlanGetPayload<{ include: typeof planInclude }>;
export type PlanView = PlanWithVersions & { current: ChannelPlanVersion };

const withCurrent = (p: PlanWithVersions): PlanView => ({ ...p, current: p.versions.find((x) => x.version === p.currentVersion) ?? p.versions[0] });

/** Plans this viewer may see, with their current version. */
export async function listPlans(v: Viewer, f: { campaignId?: string; activeOnly?: boolean } = {}): Promise<PlanView[]> {
  const rows = await db.channelPlan.findMany({
    where: { AND: [planWhere(v), f.campaignId ? { campaignId: f.campaignId } : {}, f.activeOnly ? { campaign: { status: { not: "reviewed" } } } : {}] },
    include: planInclude,
    orderBy: [{ channel: { sortOrder: "asc" } }, { createdAt: "asc" }],
  });
  return rows.map(withCurrent);
}

/** One plan with every version, or null when it doesn't exist or this viewer may not see it. */
export async function getPlan(v: Viewer, id: string): Promise<PlanView | null> {
  const p = await db.channelPlan.findFirst({ where: { AND: [planWhere(v), { id }] }, include: planInclude });
  return p ? withCurrent(p) : null;
}

/** Brand staff can edit any plan; an agency only its own. */
export const canEditPlan = (v: Viewer, plan: { agencyId: string | null }) => isBrandStaff(v) || (!!v.agencyId && plan.agencyId === v.agencyId);

export type Conflict = { kind: "unassigned" | "launch_dates" | "message" | "timing"; text: string; planIds: string[]; dependencyId?: string };

/** What needs sorting out on a campaign: unowned dependencies, clashing dates, off-message plans. */
export function findConflicts(
  campaign: { launchOn: Date | null; status: CampaignStatus },
  plans: PlanView[],
  dependencies: { id: string; title: string; status: string; ownerChannelId: string | null; ownerUserId: string | null; neededOn: Date | null; neededByPlanId: string | null }[],
  approvedLineages: Set<string>,
): Conflict[] {
  const out: Conflict[] = [];
  const active = plans.filter((p) => p.scope === "brand_shared" && p.current.status !== "reviewed");
  for (const d of dependencies) {
    if (d.status !== "open") continue;
    if (!d.ownerChannelId && !d.ownerUserId) {
      out.push({ kind: "unassigned", text: `Nobody owns "${d.title}" yet.`, planIds: d.neededByPlanId ? [d.neededByPlanId] : [], dependencyId: d.id });
    }
    const needer = active.find((p) => p.id === d.neededByPlanId);
    if (needer?.current.launchOn && d.neededOn && d.neededOn > needer.current.launchOn) {
      out.push({ kind: "timing", text: `"${d.title}" is needed after ${needer.channel.name} launches.`, planIds: [needer.id], dependencyId: d.id });
    }
  }
  if (campaign.status !== "reviewed") {
    const dates = new Map<string, string[]>();
    for (const p of active) {
      if (!p.current.launchOn) continue;
      const k = p.current.launchOn.toISOString().slice(0, 10);
      dates.set(k, [...(dates.get(k) ?? []), p.id]);
    }
    const campaignDay = campaign.launchOn?.toISOString().slice(0, 10);
    if (dates.size > 1 || (campaignDay && dates.size === 1 && !dates.has(campaignDay))) {
      const off = active.filter((p) => p.current.launchOn && p.current.launchOn.toISOString().slice(0, 10) !== campaignDay);
      const names = off.map((p) => p.channel.name).join(", ");
      out.push({ kind: "launch_dates", text: campaignDay ? `${names} ${off.length === 1 ? "launches" : "launch"} on a different date from the campaign.` : "Channels have different launch dates.", planIds: off.map((p) => p.id) });
    }
    for (const p of active) {
      if (!p.current.messageLineageId || !approvedLineages.has(p.current.messageLineageId)) {
        out.push({ kind: "message", text: `${p.channel.name}'s message isn't one of the approved brand messages.`, planIds: [p.id] });
      }
    }
  }
  return out;
}

/** Everything about one campaign this viewer may see: plans, dependencies, conflicts, linked work. */
export async function campaignBoard(v: Viewer, id: string) {
  const campaign = await getCampaign(v, id);
  if (!campaign) return null;
  const [plans, dependencies, updates, proposals, tasks, messages] = await Promise.all([
    listPlans(v, { campaignId: id }),
    db.dependency.findMany({
      where: { brandId: v.brandId, campaignId: id },
      include: { ownerChannel: { select: { name: true } } },
      orderBy: [{ status: "asc" }, { neededOn: "asc" }],
    }),
    db.update.findMany({
      where: { AND: [visibleWhere(v), { campaignId: id }] },
      include: { channel: { select: { slug: true, name: true } }, agency: { select: { id: true, name: true } }, owner: { select: { name: true } } },
      orderBy: [{ observedOn: "desc" }],
    }),
    db.proposal.findMany({
      where: { brandId: v.brandId, campaignId: id, status: { not: "draft" } },
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, status: true, dueOn: true, targetPlanId: true },
    }),
    db.task.findMany({ where: { brandId: v.brandId, campaignId: id }, orderBy: [{ status: "asc" }, { dueOn: "asc" }], select: { id: true, title: true, status: true, dueOn: true, assigneeId: true } }),
    approvedMessages(v),
  ]);
  const conflicts = findConflicts(campaign, plans, dependencies, new Set(messages.map((m) => m.lineageId)));
  return { campaign, plans, dependencies, updates, proposals, tasks, conflicts, messages };
}

const campaignInput = z
  .object({
    name: z.string().trim().min(3, "Name the campaign.").max(140),
    summary: z.string().trim().max(2000).default(""),
    startsOn: dayField("Enter the start date."),
    endsOn: dayField("Enter the end date."),
    launchOn: optionalDay("Enter the launch date."),
  })
  .refine((x) => x.endsOn >= x.startsOn, { message: "The end date must be on or after the start date." });

/** Start a campaign (brand staff). */
export async function createCampaign(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!can(v, "manage_campaigns")) return fail("Only the brand team can start a campaign.");
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(campaignInput, raw);
  if (!p.ok) return fail(p.error);
  const row = await createOnce(
    () => db.campaign.findFirst({ where: { brandId: v.brandId, ownerId: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.$transaction(async (tx) => {
        const c = await tx.campaign.create({
          data: {
            brandId: v.brandId,
            name: p.data.name,
            summary: p.data.summary,
            startsOn: parseDay(p.data.startsOn)!,
            endsOn: parseDay(p.data.endsOn)!,
            launchOn: p.data.launchOn ? parseDay(p.data.launchOn) : null,
            ownerId: v.userId,
            formKey: key,
          },
          select: { id: true },
        });
        await recordAudit({ brandId: v.brandId, userId: v.userId, action: "campaign.created", recordType: "Campaign", recordId: c.id }, tx);
        return c;
      }),
  );
  return ok(row);
}

/** Change a campaign's status or launch date (brand staff). */
export async function updateCampaign(v: Viewer, id: string, raw: { status?: string; launchOn?: string }): Promise<Result> {
  if (!can(v, "manage_campaigns")) return fail("Only the brand team can change a campaign.");
  const c = await getCampaign(v, id);
  if (!c) return missing();
  const data: Prisma.CampaignUpdateInput = {};
  if (raw.status) {
    if (!["planning", "live", "reviewed"].includes(raw.status)) return fail("Choose a status.");
    data.status = raw.status as CampaignStatus;
  }
  if (raw.launchOn !== undefined) {
    const d = raw.launchOn === "" ? null : parseDay(raw.launchOn);
    if (raw.launchOn !== "" && !d) return fail("Enter the launch date.");
    data.launchOn = d;
  }
  await db.$transaction(async (tx) => {
    await tx.campaign.update({ where: { id }, data });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "campaign.updated", recordType: "Campaign", recordId: id, detail: raw }, tx);
  });
  return ok(undefined);
}

// ---------- channel plans ----------

const PLAN_STATUSES = ["planned", "live", "reviewed"] as const;

export const planFields = z
  .object({
    title: z.string().trim().min(3, "Give the plan a title.").max(140),
    objective: z.string().trim().min(3, "Add the objective.").max(500),
    audience: z.string().trim().min(2, "Say who it's for.").max(300),
    message: z.string().trim().min(2, "Add the message.").max(300),
    messageLineageId: optionalId,
    brief: z.string().trim().max(5000).default(""),
    assets: z.string().trim().max(1000).default(""),
    startsOn: dayField("Enter the start date."),
    endsOn: dayField("Enter the end date."),
    launchOn: optionalDay("Enter the launch date."),
    status: z.enum(PLAN_STATUSES).default("planned"),
    ownerId: optionalId,
    changeNote: optionalText(500),
  })
  .refine((x) => x.endsOn >= x.startsOn, { message: "The end date must be on or after the start date." });
export type PlanFields = z.input<typeof planFields>;

async function versionData(v: Viewer, input: z.output<typeof planFields>) {
  const messages = await approvedMessages(v);
  const approved = messages.find((m) => m.lineageId === input.messageLineageId);
  const ownerId = input.ownerId && (await isBrandPerson(v, input.ownerId)) ? input.ownerId : v.userId;
  return {
    title: input.title,
    objective: input.objective,
    audience: input.audience,
    message: approved ? approved.title : input.message,
    messageLineageId: approved ? approved.lineageId : null,
    brief: input.brief,
    assets: input.assets,
    startsOn: parseDay(input.startsOn)!,
    endsOn: parseDay(input.endsOn)!,
    launchOn: input.launchOn ? parseDay(input.launchOn) : null,
    status: input.status as PlanStatus,
    ownerId,
  };
}

const createPlanInput = z.object({ campaignId: z.string().min(1), channelId: z.string().min(1, "Choose a channel."), share: z.preprocess(blankToUndefined, z.enum(["yes", "no"]).optional()) });

/** Attach a channel plan to a campaign. Agencies plan only on channels they cover, and may keep it as a draft. */
export async function createPlan(v: Viewer, raw: Record<string, unknown>, key: string): Promise<Result<{ id: string }>> {
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const head = parseInput(createPlanInput, raw);
  if (!head.ok) return fail(head.error);
  const body = parseInput(planFields, raw);
  if (!body.ok) return fail(body.error);
  const campaign = await getCampaign(v, head.data.campaignId);
  if (!campaign) return missing();
  if (!(await postableChannels(v)).some((c) => c.id === head.data.channelId)) return fail("You can't plan on that channel.");
  const scope: Scope = v.agencyId && head.data.share === "no" ? "agency_private" : "brand_shared";
  const data = await versionData(v, body.data);
  const row = await createOnce(
    () => db.channelPlan.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.$transaction(async (tx) => {
        const plan = await tx.channelPlan.create({
          data: {
            brandId: v.brandId,
            campaignId: campaign.id,
            channelId: head.data.channelId,
            agencyId: v.agencyId,
            scope,
            createdById: v.userId,
            formKey: key,
            versions: { create: { ...data, version: 1, changeNote: body.data.changeNote ?? "First version", createdById: v.userId } },
          },
          select: { id: true },
        });
        await recordAudit({ brandId: v.brandId, userId: v.userId, action: "plan.created", recordType: "ChannelPlan", recordId: plan.id, detail: { scope } }, tx);
        return plan;
      }),
  );
  return ok(row);
}

/**
 * Save a new version of a plan. `baseVersion` is the version the editor started from: if someone
 * else saved meanwhile, nothing is overwritten. A repeat of the same save changes nothing.
 */
export async function revisePlan(v: Viewer, planId: string, raw: unknown, baseVersion: number): Promise<Result<{ version: number }>> {
  const plan = await getPlan(v, planId);
  if (!plan) return missing();
  if (!canEditPlan(v, plan)) return fail("Only the team that owns this plan, or the brand team, can change it. You can propose a change instead.");
  const p = parseInput(planFields, raw);
  if (!p.ok) return fail(p.error);
  if (!p.data.changeNote) return fail("Say what changed, so other teams can follow.");
  const data = await versionData(v, p.data);
  if (plan.currentVersion !== baseVersion) {
    const latest = plan.current;
    if (latest.version === baseVersion + 1 && latest.createdById === v.userId && latest.changeNote === p.data.changeNote) return ok({ version: latest.version });
    return fail("Someone saved a newer version while you were editing. Reload to see it.");
  }
  try {
    const next = await db.$transaction(async (tx) => {
      const version = plan.currentVersion + 1;
      await tx.channelPlanVersion.create({ data: { ...data, planId, version, changeNote: p.data.changeNote!, createdById: v.userId } });
      const { count } = await tx.channelPlan.updateMany({ where: { id: planId, currentVersion: plan.currentVersion }, data: { currentVersion: version } });
      if (count !== 1) throw new Error("plan moved on");
      await recordAudit({ brandId: v.brandId, userId: v.userId, action: "plan.revised", recordType: "ChannelPlan", recordId: planId, detail: { version } }, tx);
      return version;
    });
    return ok({ version: next });
  } catch {
    const fresh = await getPlan(v, planId);
    if (fresh && fresh.current.version === baseVersion + 1 && fresh.current.createdById === v.userId) return ok({ version: fresh.current.version });
    return fail("Someone saved a newer version while you were editing. Reload to see it.");
  }
}

/** An agency shares its draft plan with the brand. Repeating it changes nothing. */
export async function sharePlan(v: Viewer, planId: string): Promise<Result> {
  if (!v.agencyId) return missing();
  const { count } = await db.channelPlan.updateMany({ where: { id: planId, brandId: v.brandId, agencyId: v.agencyId, scope: "agency_private" }, data: { scope: "brand_shared" } });
  if (count === 1) {
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "plan.shared", recordType: "ChannelPlan", recordId: planId });
    return ok(undefined);
  }
  const p = await getPlan(v, planId);
  return p && p.scope === "brand_shared" ? ok(undefined) : missing();
}

// ---------- dependencies ----------

const dependencyInput = z.object({
  title: z.string().trim().min(3, "Say what's needed.").max(200),
  neededOn: optionalDay("Enter the date it's needed."),
  neededByPlanId: optionalId,
  ownerChannelId: optionalId,
});

/** Record something a plan needs. Anyone on the brand can; leaving the owner empty flags it as unassigned. */
export async function createDependency(v: Viewer, campaignId: string, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(dependencyInput, raw);
  if (!p.ok) return fail(p.error);
  const campaign = await getCampaign(v, campaignId);
  if (!campaign) return missing();
  if (p.data.neededByPlanId && !(await getPlan(v, p.data.neededByPlanId))) return fail("Choose one of the campaign's plans.");
  if (p.data.ownerChannelId && !(await db.channel.count({ where: { id: p.data.ownerChannelId, brandId: v.brandId } }))) return fail("Choose a channel.");
  if (p.data.ownerChannelId && !isBrandStaff(v)) return fail("Only the brand team can assign an owner. Leave it empty and they'll be asked.");
  const row = await createOnce(
    () => db.dependency.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.dependency.create({
        data: {
          brandId: v.brandId,
          campaignId,
          title: p.data.title,
          neededOn: p.data.neededOn ? parseDay(p.data.neededOn) : null,
          neededByPlanId: p.data.neededByPlanId ?? null,
          ownerChannelId: p.data.ownerChannelId ?? null,
          createdById: v.userId,
          formKey: key,
        },
        select: { id: true },
      }),
  );
  return ok(row);
}

/** Give a dependency an owning channel (brand staff), or mark it done (its owners or brand staff). */
export async function updateDependency(v: Viewer, id: string, raw: { ownerChannelId?: string; status?: string }): Promise<Result> {
  const d = await db.dependency.findFirst({ where: { id, brandId: v.brandId } });
  if (!d) return missing();
  const data: Prisma.DependencyUncheckedUpdateInput = {};
  if (raw.ownerChannelId !== undefined) {
    if (!isBrandStaff(v)) return fail("Only the brand team can assign an owner.");
    if (raw.ownerChannelId && !(await db.channel.count({ where: { id: raw.ownerChannelId, brandId: v.brandId } }))) return fail("Choose a channel.");
    data.ownerChannelId = raw.ownerChannelId || null;
  }
  if (raw.status) {
    if (!["open", "done"].includes(raw.status)) return fail("Choose a status.");
    const covers = d.ownerChannelId ? (await postableChannels(v)).some((c) => c.id === d.ownerChannelId) : false;
    if (!isBrandStaff(v) && !covers) return fail("Only the owning team or the brand team can close this.");
    data.status = raw.status as "open" | "done";
  }
  await db.$transaction(async (tx) => {
    await tx.dependency.update({ where: { id }, data });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "dependency.updated", recordType: "Dependency", recordId: id, detail: raw }, tx);
  });
  return ok(undefined);
}

/** Everything with a date, for the calendar: campaign windows, plan windows, launches, needs, moments. */
export async function calendarItems(v: Viewer, from: Date, to: Date) {
  const [campaigns, plans, deps, moments, launches] = await Promise.all([
    db.campaign.findMany({ where: { brandId: v.brandId, startsOn: { lte: to }, endsOn: { gte: from } }, orderBy: { startsOn: "asc" } }),
    listPlans(v, { activeOnly: false }),
    db.dependency.findMany({ where: { brandId: v.brandId, status: "open", neededOn: { gte: from, lte: to } }, include: { ownerChannel: { select: { name: true } }, campaign: { select: { id: true, name: true } } } }),
    db.strategyItem.findMany({ where: { brandId: v.brandId, kind: "moment", happensOn: { gte: from, lte: to }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: today(v) } }] } }),
    db.launch.findMany({ where: { brandId: v.brandId, OR: [{ releasedOn: { gte: from, lte: to } }, { reviewOn: { gte: from, lte: to } }] } }),
  ]);
  return { campaigns, plans: plans.filter((p) => p.current.endsOn >= from && p.current.startsOn <= to), deps, moments, launches };
}

export type CalendarEntry = { on: Date; kind: string; tone?: "good" | "warn" | "bad" | "info"; title: string; href: string; who?: string; channelSlug?: string };

/** Every dated thing between two days, in date order: launches, needs, commercial moments and reviews. */
export async function calendarEntries(v: Viewer, from: Date, to: Date): Promise<CalendarEntry[]> {
  const { campaigns, plans, deps, moments, launches } = await calendarItems(v, from, to);
  const b = `/b/${v.brandSlug}`;
  const items: CalendarEntry[] = [];
  const within = (d: Date | null) => !!d && d >= from && d <= to;
  for (const c of campaigns) {
    if (within(c.startsOn)) items.push({ on: c.startsOn, kind: "Campaign starts", title: c.name, href: `${b}/campaigns/${c.id}` });
    if (within(c.launchOn)) items.push({ on: c.launchOn!, kind: "Campaign launch", tone: "good", title: c.name, href: `${b}/campaigns/${c.id}` });
    if (within(c.endsOn)) items.push({ on: c.endsOn, kind: "Campaign ends", title: c.name, href: `${b}/campaigns/${c.id}` });
  }
  for (const p of plans) {
    const who = p.agency?.name ?? "Brand team";
    if (within(p.current.launchOn)) items.push({ on: p.current.launchOn!, kind: `${p.channel.name} launch`, tone: "good", title: p.current.title, href: `${b}/plans/${p.id}`, who, channelSlug: p.channel.slug });
    if (within(p.current.startsOn)) items.push({ on: p.current.startsOn, kind: `${p.channel.name} starts`, title: p.current.title, href: `${b}/plans/${p.id}`, who, channelSlug: p.channel.slug });
  }
  for (const d of deps) items.push({ on: d.neededOn!, kind: "Needed", tone: d.ownerChannel ? "warn" : "bad", title: d.title, href: `${b}/campaigns/${d.campaign.id}`, who: d.ownerChannel?.name ?? "No owner yet" });
  for (const m of moments) items.push({ on: m.happensOn!, kind: "Commercial moment", tone: "info", title: m.title, href: `${b}/strategy/${m.lineageId}` });
  for (const l of launches) {
    if (within(l.releasedOn)) items.push({ on: l.releasedOn!, kind: "Released", tone: "good", title: l.title, href: `${b}/launches/${l.id}` });
    if (within(l.reviewOn)) items.push({ on: l.reviewOn!, kind: "Review due", tone: "warn", title: l.title, href: `${b}/launches/${l.id}` });
  }
  return items.sort((a, z) => a.on.getTime() - z.on.getTime());
}
