// In-app notices. Each person gets at most one notice per kind and record (a unique key), so a
// rerun of a job or a repeated action never sends a second copy. Notices are read through the
// viewer, so someone who has lost access to a brand stops seeing its notices, and finance notices
// disappear when finance access is removed.
import type { Prisma } from "@prisma/client";
import type { Viewer } from "../access/viewer";
import { todayIn } from "../dates";
import { db } from "../db";

type Tx = Prisma.TransactionClient;

export type NewNotice = { brandId: string; userId: string; kind: string; recordType: string; recordId: string; title: string; link: string; finance?: boolean };

/** Send notices; duplicates (same person, kind and record) are skipped. Returns how many were new. */
export async function notify(notices: NewNotice[], tx: Tx = db): Promise<number> {
  const unique = new Map<string, NewNotice>();
  for (const n of notices) unique.set(`${n.userId}|${n.kind}|${n.recordId}`, n);
  if (!unique.size) return 0;
  const r = await tx.notification.createMany({ data: [...unique.values()].map((n) => ({ ...n, finance: n.finance ?? false })), skipDuplicates: true });
  return r.count;
}

/** People with live access to a brand, optionally only one agency's staff or only brand staff. */
export async function brandUserIds(brandId: string, f: { agencyId?: string | null; brandStaffOnly?: boolean; leadsOnly?: boolean; finance?: boolean } = {}, tx: Tx = db) {
  const brand = await tx.brand.findUniqueOrThrow({ where: { id: brandId }, select: { timezone: true } });
  const today = todayIn(brand.timezone);
  const ms = await tx.membership.findMany({
    where: {
      brandId,
      revokedAt: null,
      user: { disabledAt: null },
      ...(f.agencyId ? { agencyId: f.agencyId } : {}),
      ...(f.brandStaffOnly ? { agencyId: null } : {}),
      ...(f.leadsOnly ? { role: { in: ["brand_lead", "agency_lead"] } } : {}),
      ...(f.finance ? { financeAccess: { not: "none" } } : {}),
    },
    select: { userId: true, agencyId: true },
  });
  // Agency staff only while their agency is still appointed.
  const live = await tx.appointment.findMany({
    where: { brandId, startsOn: { lte: today }, OR: [{ endsOn: null }, { endsOn: { gte: today } }] },
    select: { agencyId: true },
  });
  const appointed = new Set(live.map((a) => a.agencyId));
  return [...new Set(ms.filter((m) => !m.agencyId || appointed.has(m.agencyId)).map((m) => m.userId))];
}

const visibleNotices = (v: Viewer): Prisma.NotificationWhereInput => ({
  userId: v.userId,
  brandId: v.brandId,
  dismissedAt: null,
  ...(v.finance === "none" ? { finance: false } : {}),
});

export async function listNotifications(v: Viewer, limit = 50) {
  return db.notification.findMany({ where: visibleNotices(v), orderBy: { createdAt: "desc" }, take: limit });
}

export async function unreadCount(v: Viewer) {
  return db.notification.count({ where: { ...visibleNotices(v), readAt: null } });
}

export async function markRead(v: Viewer, id?: string) {
  await db.notification.updateMany({ where: { ...visibleNotices(v), readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
}

export async function dismissNotification(v: Viewer, id: string) {
  await db.notification.updateMany({ where: { ...visibleNotices(v), id }, data: { dismissedAt: new Date(), readAt: new Date() } });
}
