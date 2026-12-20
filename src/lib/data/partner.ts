// What partners' own project tools can do through the API: read what they may see, and share a
// finding once. Sending the same finding again (same externalId) updates nothing and returns the
// first record, so retries and re-syncs never make duplicates.
import type { Scope, UpdateKind } from "@prisma/client";
import { z } from "zod";
import { visibleWhere } from "../access/scope";
import type { Viewer } from "../access/viewer";
import { parseDay, toDay } from "../dates";
import { db } from "../db";
import { fail, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { postableChannels } from "./channels";
import { isUniqueViolation, today } from "./shared";
import { KINDS } from "./updates";

export const originFor = (v: Viewer) => `partner:${v.agencyId ?? "brand"}`;

export const partnerUpdateInput = z.object({
  externalId: z.string().trim().min(1, "externalId is required").max(200),
  channel: z.string().trim().min(1, "channel is required"),
  kind: z.enum(KINDS as [UpdateKind, ...UpdateKind[]]),
  title: z.string().trim().min(3).max(140),
  body: z.string().trim().min(1).max(5000),
  observedOn: z.string().refine((s) => parseDay(s) !== null, "observedOn must be YYYY-MM-DD"),
  sourceRef: z.string().trim().min(1).max(200),
  sourceUrl: z.url({ protocol: /^https?$/ }).max(2000).optional(),
  campaignId: z.string().optional(),
  audience: z.string().trim().max(300).optional(),
  /** true shares it with the brand; false keeps it as the agency's private draft. Finance records can't be sent through the API. */
  share: z.boolean().default(false),
});

export type ApiUpdate = {
  id: string; title: string; body: string; kind: string; scope: string; channel: string; observedOn: string; sourceRef: string; sourceUrl: string | null;
  campaignId: string | null; audience: string | null; postedBy: string; agency: string | null; externalId: string | null; updatedAt: string;
};

const apiShape = (u: { id: string; title: string; body: string; kind: string; scope: string; channel: { slug: string }; observedOn: Date; sourceRef: string; sourceUrl: string | null; campaignId: string | null; audience: string | null; owner: { name: string }; agency: { name: string } | null; origin: string; externalId: string | null; updatedAt: Date }, v: Viewer): ApiUpdate => ({
  id: u.id, title: u.title, body: u.body, kind: u.kind, scope: u.scope, channel: u.channel.slug, observedOn: toDay(u.observedOn), sourceRef: u.sourceRef, sourceUrl: u.sourceUrl,
  campaignId: u.campaignId, audience: u.audience, postedBy: u.owner.name, agency: u.agency?.name ?? null,
  externalId: u.origin === originFor(v) ? u.externalId : null, updatedAt: u.updatedAt.toISOString(),
});

const include = { channel: { select: { slug: true } }, owner: { select: { name: true } }, agency: { select: { name: true } } };

/** Updates the key's owner may see, newest first. Never finance records (keys have no finance access). */
export async function apiListUpdates(v: Viewer, q: { since?: string; channel?: string; limit?: number }) {
  const since = q.since ? parseDay(q.since) : null;
  const rows = await db.update.findMany({
    where: { AND: [visibleWhere(v), since ? { observedOn: { gte: since } } : {}, q.channel ? { channel: { slug: q.channel } } : {}] },
    include,
    orderBy: [{ observedOn: "desc" }, { id: "asc" }],
    take: Math.min(Math.max(q.limit ?? 100, 1), 500),
  });
  return rows.map((u) => apiShape(u, v));
}

export async function apiGetUpdate(v: Viewer, id: string) {
  const u = await db.update.findFirst({ where: { AND: [visibleWhere(v), { id }] }, include });
  return u ? apiShape(u, v) : null;
}

/** Share a finding from a partner tool. Returns created: false when it was already sent. */
export async function apiCreateUpdate(v: Viewer, raw: unknown): Promise<Result<{ update: ApiUpdate; created: boolean }>> {
  const p = partnerUpdateInput.safeParse(raw);
  if (!p.success) return fail(p.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  const i = p.data;
  const origin = originFor(v);
  const existing = () => db.update.findFirst({ where: { brandId: v.brandId, origin, externalId: i.externalId }, include });
  const found = await existing();
  if (found) return ok({ update: apiShape(found, v), created: false });

  const channel = (await postableChannels(v)).find((c) => c.slug === i.channel || c.id === i.channel);
  if (!channel) return fail("channel: this key can't post on that channel");
  const observedOn = parseDay(i.observedOn)!;
  if (observedOn > today(v)) return fail("observedOn: can't be in the future");
  if (i.campaignId && !(await db.campaign.count({ where: { id: i.campaignId, brandId: v.brandId } }))) return fail("campaignId: not one of this brand's campaigns");
  const scope: Scope = i.share || !v.agencyId ? "brand_shared" : "agency_private";
  try {
    const u = await db.update.create({
      data: {
        brandId: v.brandId, agencyId: v.agencyId, channelId: channel.id, kind: i.kind, scope, title: i.title, body: i.body, observedOn, sourceRef: i.sourceRef,
        sourceUrl: i.sourceUrl ?? null, campaignId: i.campaignId ?? null, audience: i.audience ?? null, ownerId: v.userId, origin, externalId: i.externalId,
        sharedAt: scope === "brand_shared" ? new Date() : null,
      },
      include,
    });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "update.created_by_api", recordType: "Update", recordId: u.id, detail: { origin } });
    return ok({ update: apiShape(u, v), created: true });
  } catch (e) {
    if (isUniqueViolation(e)) {
      const winner = await existing();
      if (winner) return ok({ update: apiShape(winner, v), created: false });
    }
    throw e;
  }
}

/** The brand's campaigns and the shared plans on them. */
export async function apiListCampaigns(v: Viewer) {
  const rows = await db.campaign.findMany({
    where: { brandId: v.brandId },
    include: { plans: { where: { scope: "brand_shared" }, include: { channel: { select: { slug: true } }, versions: { orderBy: { version: "desc" }, take: 1 } } } },
    orderBy: { startsOn: "desc" },
  });
  return rows.map((c) => ({
    id: c.id, name: c.name, status: c.status, startsOn: toDay(c.startsOn), endsOn: toDay(c.endsOn), launchOn: c.launchOn ? toDay(c.launchOn) : null,
    plans: c.plans.map((p) => ({ id: p.id, channel: p.channel.slug, title: p.versions[0]?.title ?? "", status: p.versions[0]?.status ?? "planned", launchOn: p.versions[0]?.launchOn ? toDay(p.versions[0].launchOn) : null, version: p.currentVersion })),
  }));
}
