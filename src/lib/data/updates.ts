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
} satisfies Prisma.UpdateInclude;

export type UpdateView = Prisma.UpdateGetPayload<{ include: typeof show }>;

/** Updates this viewer may see, newest first. */
export async function listUpdates(v: Viewer, f: { channel?: string; limit?: number } = {}): Promise<UpdateView[]> {
  return db.update.findMany({
    where: { AND: [visibleWhere(v), f.channel ? { channel: { slug: f.channel } } : {}] },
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
