// Tasks: cross-team work with a creator, an assignee and the person who actually did it, plus
// dependencies and dates. Completion is recorded per task; the release date of the change they
// add up to is recorded on the launch (launches.ts), and measurement starts from that date.
import type { Prisma, TaskStatus } from "@prisma/client";
import { z } from "zod";
import { planWhere } from "../access/scope";
import { isBrandStaff, type Viewer } from "../access/viewer";
import { parseDay } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { postableChannels } from "./channels";
import { blankToUndefined, createOnce, isBrandPerson, optionalDay, optionalId, parseInput, today, validFormKey } from "./shared";

export const TASK_STATUSES: TaskStatus[] = ["todo", "doing", "done", "cancelled"];
export const TASK_STATUS_LABEL: Record<TaskStatus, string> = { todo: "To do", doing: "In progress", done: "Done", cancelled: "Cancelled" };

const include = {
  ownerChannel: { select: { id: true, name: true, slug: true } },
  campaign: { select: { id: true, name: true } },
  launch: { select: { id: true, title: true, releasedOn: true, reviewOn: true } },
  proposal: { select: { id: true, title: true, status: true } },
  brief: { select: { id: true, title: true } },
  followUpOf: { select: { id: true, title: true, status: true } },
  followUps: { select: { id: true, title: true, status: true } },
  dependsOn: { include: { dependsOn: { select: { id: true, title: true, status: true } } } },
  neededBy: { include: { task: { select: { id: true, title: true, status: true } } } },
  plan: { select: { id: true, scope: true, agencyId: true, channel: { select: { name: true } } } },
} satisfies Prisma.TaskInclude;

export type TaskRow = Prisma.TaskGetPayload<{ include: typeof include }>;

/** Hide the link to a plan the viewer can't see (another agency's draft). */
const tidy = (v: Viewer, t: TaskRow): TaskRow => (t.plan && t.plan.scope !== "brand_shared" && t.plan.agencyId !== v.agencyId ? { ...t, plan: null } : t);

export type TaskFilter = { status?: TaskStatus[]; assigneeId?: string; campaignId?: string; channelId?: string; q?: string };

/** Tasks are shared with everyone on the brand. */
export async function listTasks(v: Viewer, f: TaskFilter = {}) {
  const q = f.q?.trim();
  const rows = await db.task.findMany({
    where: {
      brandId: v.brandId,
      ...(f.status ? { status: { in: f.status } } : {}),
      ...(f.assigneeId ? { OR: [{ assigneeId: f.assigneeId }, { implementerId: f.assigneeId }] } : {}),
      ...(f.campaignId ? { campaignId: f.campaignId } : {}),
      ...(f.channelId ? { ownerChannelId: f.channelId } : {}),
      ...(q ? { title: { contains: q, mode: "insensitive" } } : {}),
    },
    include,
    orderBy: [{ status: "asc" }, { dueOn: "asc" }, { createdAt: "desc" }],
    take: 300,
  });
  return rows.map((t) => tidy(v, t));
}

export async function getTask(v: Viewer, id: string) {
  const t = await db.task.findFirst({ where: { id, brandId: v.brandId }, include });
  return t ? tidy(v, t) : null;
}

const listOf = (x: unknown) => (Array.isArray(x) ? x : typeof x === "string" && x ? x.split(",") : []).map((s) => String(s).trim()).filter(Boolean);

const taskInput = z.object({
  title: z.string().trim().min(3, "Add a title.").max(200),
  detail: z.string().trim().max(5000).default(""),
  campaignId: optionalId,
  planId: optionalId,
  launchId: optionalId,
  ownerChannelId: optionalId,
  assigneeId: optionalId,
  implementerId: optionalId,
  startsOn: optionalDay("Enter the start date."),
  dueOn: optionalDay("Enter the due date."),
  reviewOn: optionalDay("Enter the review date."),
  assets: z.preprocess(blankToUndefined, z.string().trim().max(1000).optional()),
  followUpOfId: optionalId,
  dependsOnIds: z.preprocess(listOf, z.array(z.string()).max(20)),
});

async function checkTaskRefs(v: Viewer, i: z.output<typeof taskInput>): Promise<string | null> {
  if (i.campaignId && !(await db.campaign.count({ where: { id: i.campaignId, brandId: v.brandId } }))) return "Choose one of this brand's campaigns.";
  if (i.planId && !(await db.channelPlan.count({ where: { AND: [planWhere(v), { id: i.planId }] } }))) return "Choose one of the campaign's plans.";
  if (i.launchId && !(await db.launch.count({ where: { id: i.launchId, brandId: v.brandId } }))) return "Choose one of this brand's launches.";
  if (i.ownerChannelId && !(await db.channel.count({ where: { id: i.ownerChannelId, brandId: v.brandId } }))) return "Choose a channel.";
  for (const person of [i.assigneeId, i.implementerId]) if (person && !(await isBrandPerson(v, person))) return "Choose someone on the brand.";
  const linked = [...i.dependsOnIds, ...(i.followUpOfId ? [i.followUpOfId] : [])];
  if (linked.length && (await db.task.count({ where: { id: { in: linked }, brandId: v.brandId } })) !== new Set(linked).size) return "Choose this brand's tasks.";
  return null;
}

/** Create a task. Safe to repeat: the form's one-time key returns the first task. */
export async function createTask(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(taskInput, raw);
  if (!p.ok) return fail(p.error);
  const bad = await checkTaskRefs(v, p.data);
  if (bad) return fail(bad);
  const i = p.data;
  const row = await createOnce(
    () => db.task.findFirst({ where: { brandId: v.brandId, creatorId: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.$transaction(async (tx) => {
        const t = await tx.task.create({
          data: {
            brandId: v.brandId,
            title: i.title,
            detail: i.detail,
            campaignId: i.campaignId ?? null,
            planId: i.planId ?? null,
            launchId: i.launchId ?? null,
            ownerChannelId: i.ownerChannelId ?? null,
            creatorId: v.userId,
            assigneeId: i.assigneeId ?? null,
            implementerId: i.implementerId ?? null,
            startsOn: i.startsOn ? parseDay(i.startsOn) : null,
            dueOn: i.dueOn ? parseDay(i.dueOn) : null,
            reviewOn: i.reviewOn ? parseDay(i.reviewOn) : null,
            assets: i.assets ?? "",
            followUpOfId: i.followUpOfId ?? null,
            formKey: key,
            dependsOn: { create: [...new Set(i.dependsOnIds)].map((dependsOnId) => ({ dependsOnId })) },
          },
          select: { id: true },
        });
        await recordAudit({ brandId: v.brandId, userId: v.userId, action: "task.created", recordType: "Task", recordId: t.id }, tx);
        return t;
      }),
  );
  return ok(row);
}

/** Brand staff, the creator, the assignee, or the team covering the task's channel may update it. */
async function mayUpdate(v: Viewer, t: { creatorId: string; assigneeId: string | null; implementerId: string | null; ownerChannelId: string | null }) {
  if (isBrandStaff(v) || [t.creatorId, t.assigneeId, t.implementerId].includes(v.userId)) return true;
  return !!t.ownerChannelId && (await postableChannels(v)).some((c) => c.id === t.ownerChannelId);
}

const taskUpdate = z.object({
  status: z.preprocess(blankToUndefined, z.enum(["todo", "doing", "done", "cancelled"]).optional()),
  assigneeId: z.preprocess((x) => (x === "" ? null : x), z.string().nullable().optional()),
  implementerId: z.preprocess((x) => (x === "" ? null : x), z.string().nullable().optional()),
  dueOn: z.preprocess((x) => (x === "" ? null : x), z.string().nullable().optional()),
  completedOn: optionalDay("Enter the date it was completed."),
  launchId: z.preprocess((x) => (x === "" ? null : x), z.string().nullable().optional()),
});

/** Change status, people, dates or launch. Marking done records the completion date (today unless given). */
export async function updateTask(v: Viewer, id: string, raw: unknown): Promise<Result> {
  const t = await db.task.findFirst({ where: { id, brandId: v.brandId } });
  if (!t) return missing();
  if (!(await mayUpdate(v, t))) return fail("Only the people on this task, its team or the brand team can change it.");
  const p = parseInput(taskUpdate, raw);
  if (!p.ok) return fail(p.error);
  const i = p.data;
  for (const person of [i.assigneeId, i.implementerId]) if (person && !(await isBrandPerson(v, person))) return fail("Choose someone on the brand.");
  if (i.launchId && !(await db.launch.count({ where: { id: i.launchId, brandId: v.brandId } }))) return fail("Choose one of this brand's launches.");
  if (i.dueOn && !parseDay(i.dueOn)) return fail("Enter the due date.");
  const data: Prisma.TaskUncheckedUpdateInput = {};
  if (i.status) {
    data.status = i.status;
    if (i.status === "done") {
      const done = i.completedOn ? parseDay(i.completedOn)! : today(v);
      if (done > today(v)) return fail("The completion date can't be in the future.");
      data.completedOn = t.completedOn && t.status === "done" && !i.completedOn ? t.completedOn : done;
      if (!t.implementerId && !i.implementerId) data.implementerId = v.userId;
    } else data.completedOn = null;
  }
  if (i.assigneeId !== undefined) data.assigneeId = i.assigneeId;
  if (i.implementerId !== undefined) data.implementerId = i.implementerId;
  if (i.dueOn !== undefined) data.dueOn = i.dueOn ? parseDay(i.dueOn) : null;
  if (i.launchId !== undefined) data.launchId = i.launchId;
  await db.$transaction(async (tx) => {
    await tx.task.update({ where: { id }, data });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "task.updated", recordType: "Task", recordId: id, detail: JSON.parse(JSON.stringify(i)) }, tx);
  });
  return ok(undefined);
}
