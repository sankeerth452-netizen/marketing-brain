import type { Role } from "@prisma/client";
import type { Viewer } from "../access/viewer";
import { todayIn } from "../dates";
import { db } from "../db";

/** Does this agency have a current appointment on this brand (in the brand's own time zone)? */
async function agencyAppointed(brandId: string, agencyId: string, timeZone: string) {
  const today = todayIn(timeZone);
  const n = await db.appointment.count({
    where: { brandId, agencyId, startsOn: { lte: today }, OR: [{ endsOn: null }, { endsOn: { gte: today } }] },
  });
  return n > 0;
}

/**
 * The viewer for one person on one brand, or null when they have no live access: no membership,
 * a revoked one, a disabled account, or an agency whose appointment has ended.
 * Called on every request, so removing access takes effect on the next click.
 */
export async function findViewer(userId: string, brandSlug: string): Promise<Viewer | null> {
  const m = await db.membership.findFirst({
    where: { userId, revokedAt: null, brand: { slug: brandSlug }, user: { disabledAt: null } },
    include: { brand: true, agency: true, user: { select: { name: true } } },
  });
  if (!m) return null;
  if (m.agencyId && !(await agencyAppointed(m.brandId, m.agencyId, m.brand.timezone))) return null;
  return {
    userId,
    userName: m.user.name,
    brandId: m.brandId,
    brandSlug: m.brand.slug,
    brandName: m.brand.name,
    brandTimezone: m.brand.timezone,
    membershipId: m.id,
    role: m.role,
    agencyId: m.agencyId,
    agencyName: m.agency?.name ?? null,
    finance: m.financeAccess,
    defaultChannelId: m.defaultChannelId,
  };
}

export type MyBrand = { slug: string; name: string; role: Role; agencyName: string | null };

/** Every brand this person can open right now. */
export async function listMyBrands(userId: string): Promise<MyBrand[]> {
  const ms = await db.membership.findMany({
    where: { userId, revokedAt: null, user: { disabledAt: null } },
    include: { brand: true, agency: true },
    orderBy: { brand: { name: "asc" } },
  });
  const out: MyBrand[] = [];
  for (const m of ms) {
    if (m.agencyId && !(await agencyAppointed(m.brandId, m.agencyId, m.brand.timezone))) continue;
    out.push({ slug: m.brand.slug, name: m.brand.name, role: m.role, agencyName: m.agency?.name ?? null });
  }
  return out;
}
