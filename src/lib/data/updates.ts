import { Prisma, type Scope, type UpdateKind } from "@prisma/client";
import { z } from "zod";
import { visibleWhere } from "../access/scope";
import { allowedScopes, type Viewer } from "../access/viewer";
import { parseDay, todayIn } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { postableChannels } from "./channels";

export const KINDS: UpdateKind[] = ["planned", "live", "question", "test", "result", "caveat", "signal"];
export const KIND_LABEL: Record<UpdateKind, string> = {
  planned: "Planned activity",
  live: "Now live",
  question: "Audience question",
  test: "Creative test",
  result: "Result",
  caveat: "Caveat",
  signal: "Market signal",
};
export const SCOPES: Scope[] = ["agency_private", "brand_shared", "finance_restricted"];

const show = {
  channel: { select: { slug: true, name: true } },
  agency: { select: { id: true, name: true } },
  owner: { select: { name: true } },
  campaign: { select: { id: true, name: true } },
} satisfies Prisma.UpdateInclude;

export type UpdateView = Prisma.UpdateGetPayload<{ include: typeof show }>;

export type UpdateFilter = { channel?: string; campaignId?: string; from?: Date; to?: Date; q?: string; limit?: number };

/** Updates this viewer may see, newest first. */
export async function listUpdates(v: Viewer, f: UpdateFilter = {}): Promise<UpdateView[]> {
  const q = f.q?.trim();
  return db.update.findMany({
    where: {
      AND: [
        visibleWhere(v),
        f.channel ? { channel: { slug: f.channel } } : {},
        f.campaignId ? { campaignId: f.campaignId } : {},
        f.from ? { observedOn: { gte: f.from } } : {},
        f.to ? { observedOn: { lte: f.to } } : {},
        q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { body: { contains: q, mode: "insensitive" } }, { sourceRef: { contains: q, mode: "insensitive" } }] } : {},
      ],
    },
    include: show,
    orderBy: [{ observedOn: "desc" }, { createdAt: "desc" }],
    take: f.limit ?? 200,
  });
}

/** One update, or null when it does not exist OR this viewer may not see it (callers show "not found"). */
export async function getUpdate(v: Viewer, id: string): Promise<UpdateView | null> {
  return db.update.findFirst({ where: { AND: [visibleWhere(v), { id }] }, include: show });
}

const blankToUndefined = (x: unknown) => (typeof x === "string" && x.trim() === "" ? undefined : x);

export const updateInput = z.object({
  channelId: z.string().min(1, "Choose a channel."),
  kind: z.enum(KINDS as [UpdateKind, ...UpdateKind[]], { error: "Choose what kind of update this is." }),
  scope: z.enum(SCOPES as [Scope, ...Scope[]], { error: "Choose who can see this." }),
  title: z.string().trim().min(3, "Add a short title.").max(140, "Keep the title under 140 characters."),
  body: z.string().trim().min(1, "Add the details.").max(5000, "Keep the details under 5,000 characters."),
  observedOn: z.string().refine((s) => parseDay(s) !== null, "Enter the date you saw this."),
  sourceRef: z.string().trim().min(1, "Say where this came from.").max(200, "Keep the source under 200 characters."),
  sourceUrl: z.preprocess(blankToUndefined, z.url({ protocol: /^https?$/, error: "Enter a full web address, starting with https://" }).max(2000).optional()),
  campaignId: z.preprocess(blankToUndefined, z.string().min(1).optional()),
  audience: z.preprocess(blankToUndefined, z.string().trim().max(300, "Keep the audience under 300 characters.").optional()),
  response: z.preprocess(blankToUndefined, z.string().trim().max(2000, "Keep the suggested response under 2,000 characters.").optional()),
});
export type UpdateInput = z.input<typeof updateInput>;

const idempotencyKey = z.uuid();

/**
 * Post an update. Safe to repeat: the form sends a one-time key, so a double click or a retried
 * request returns the first update instead of making a second one.
 */
export async function createUpdate(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!idempotencyKey.safeParse(key).success) return fail("Please refresh the page and try again.");
  const parsed = updateInput.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const input = parsed.data;

  if (!allowedScopes(v).includes(input.scope)) return fail("You can't share an update that way.");
  const channels = await postableChannels(v);
  if (!channels.some((c) => c.id === input.channelId)) return fail("You can't post on that channel.");
  const observedOn = parseDay(input.observedOn)!;
  if (observedOn > todayIn(v.brandTimezone)) return fail("The date can't be in the future.");
  if (input.campaignId && !(await db.campaign.count({ where: { id: input.campaignId, brandId: v.brandId } }))) return fail("Choose one of this brand's campaigns.");

  const existing = () =>
    db.update.findFirst({ where: { brandId: v.brandId, origin: "manual", externalId: key, ownerId: v.userId }, select: { id: true } });
  const already = await existing();
  if (already) return ok(already);

  try {
    const created = await db.$transaction(async (tx) => {
      const u = await tx.update.create({
        data: {
          brandId: v.brandId,
          agencyId: v.agencyId,
          channelId: input.channelId,
          kind: input.kind,
          scope: input.scope,
          title: input.title,
          body: input.body,
          observedOn,
          sourceRef: input.sourceRef,
          sourceUrl: input.sourceUrl ?? null,
          campaignId: input.campaignId ?? null,
          audience: input.audience ?? null,
          response: input.kind === "signal" ? (input.response ?? null) : null,
          ownerId: v.userId,
          origin: "manual",
          externalId: key,
        },
        select: { id: true },
      });
      await recordAudit({ brandId: v.brandId, userId: v.userId, action: "update.created", recordType: "Update", recordId: u.id, detail: { scope: input.scope } }, tx);
      return u;
    });
    return ok(created);
  } catch (e) {
    // Two copies of the same request raced: the other one won, so return its update.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const winner = await existing();
      if (winner) return ok(winner);
    }
    throw e;
  }
}

/** An agency shares its own private draft with the whole brand. Repeating it changes nothing. */
export async function shareUpdate(v: Viewer, id: string): Promise<Result> {
  if (!v.agencyId) return missing();
  return db.$transaction(async (tx) => {
    const { count } = await tx.update.updateMany({
      where: { id, brandId: v.brandId, agencyId: v.agencyId, scope: "agency_private" },
      data: { scope: "brand_shared", sharedAt: new Date() },
    });
    if (count === 1) {
      await recordAudit({ brandId: v.brandId, userId: v.userId, action: "update.shared", recordType: "Update", recordId: id }, tx);
      return ok(undefined);
    }
    const visible = await tx.update.findFirst({ where: { AND: [visibleWhere(v), { id }] }, select: { scope: true, agencyId: true } });
    if (visible && visible.scope === "brand_shared" && visible.agencyId === v.agencyId) return ok(undefined);
    return missing();
  });
}

export type Freshness = {
  channelId: string;
  channelName: string;
  slug: string;
  /** Who should be posting: the covering agencies, or the brand team. */
  team: string;
  lastSharedOn: Date | null;
  state: "fresh" | "stale" | "missing";
  /** Live or about-to-launch plans on this channel with no update since they started. */
  quietPlans: { planId: string; title: string; since: Date }[];
};

/**
 * Which channels have gone quiet. A channel is stale when its newest brand-shared update is older
 * than the brand's limit (14 days by default), and missing when it has never shared one. A live or
 * about-to-launch plan with no shared update since it started is listed too.
 */
export async function channelFreshness(v: Viewer): Promise<Freshness[]> {
  const today = todayIn(v.brandTimezone);
  const brand = await db.brand.findUniqueOrThrow({ where: { id: v.brandId }, select: { staleAfterDays: true } });
  const channels = await db.channel.findMany({
    where: { brandId: v.brandId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      appointments: { where: { startsOn: { lte: today }, OR: [{ endsOn: null }, { endsOn: { gte: today } }] }, include: { agency: { select: { name: true } } } },
      updates: { where: { scope: "brand_shared" }, orderBy: { observedOn: "desc" }, take: 1, select: { observedOn: true } },
      plans: {
        where: { scope: "brand_shared", campaign: { status: { not: "reviewed" } } },
        include: { versions: { orderBy: { version: "desc" }, take: 1 } },
      },
    },
  });
  const out: Freshness[] = [];
  for (const c of channels) {
    const last = c.updates[0]?.observedOn ?? null;
    const age = last ? Math.round((today.getTime() - last.getTime()) / 86_400_000) : null;
    const quietPlans: Freshness["quietPlans"] = [];
    for (const p of c.plans) {
      const cur = p.versions[0];
      if (!cur || cur.status === "reviewed") continue;
      const soon = cur.launchOn && cur.launchOn.getTime() - today.getTime() <= 14 * 86_400_000;
      if (cur.startsOn > today && !soon) continue;
      const since = cur.startsOn < today ? cur.startsOn : today;
      if (!last || last < since) quietPlans.push({ planId: p.id, title: cur.title, since });
    }
    out.push({
      channelId: c.id,
      channelName: c.name,
      slug: c.slug,
      team: c.appointments.length ? c.appointments.map((a) => a.agency.name).join(", ") : "Brand team",
      lastSharedOn: last,
      state: last === null ? "missing" : age! > brand.staleAfterDays ? "stale" : "fresh",
      quietPlans,
    });
  }
  return out;
}

/** Market insights: dated market evidence (signals), newest first, from people and from imports. */
export async function listInsights(v: Viewer, f: { from?: Date; to?: Date } = {}) {
  return db.update.findMany({
    where: { AND: [visibleWhere(v), { kind: "signal" }, f.from || f.to ? { observedOn: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}] },
    include: show,
    orderBy: [{ observedOn: "desc" }, { createdAt: "desc" }],
    take: 200,
  });
}
