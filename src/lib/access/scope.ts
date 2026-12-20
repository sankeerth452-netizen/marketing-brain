import type { Prisma } from "@prisma/client";
import { isBrandStaff, type Viewer } from "./viewer";

// The sharing filters. Every query for scoped records (lists, record pages, search, chat, exports,
// the partner API) adds one of these, so a record someone may not see is simply not found.

/**
 * Updates (findings):
 *  - brand_shared:       everyone with access to the brand
 *  - agency_private:     only the agency that owns it
 *  - finance_restricted: people with finance access; agency staff only see their own agency's,
 *                        so one agency never sees another's fees
 */
export function visibleWhere(v: Viewer): Prisma.UpdateWhereInput {
  const or: Prisma.UpdateWhereInput[] = [{ scope: "brand_shared" }];
  if (v.agencyId) or.push({ scope: "agency_private", agencyId: v.agencyId });
  if (v.finance !== "none") {
    or.push(isBrandStaff(v) ? { scope: "finance_restricted" } : { scope: "finance_restricted", agencyId: v.agencyId });
  }
  return { brandId: v.brandId, OR: or };
}

/** Updates that may be used to build answers in Brand chat: never finance records. */
export function chatVisibleWhere(v: Viewer): Prisma.UpdateWhereInput {
  const or: Prisma.UpdateWhereInput[] = [{ scope: "brand_shared" }];
  if (v.agencyId) or.push({ scope: "agency_private", agencyId: v.agencyId });
  return { brandId: v.brandId, OR: or };
}

/** Channel plans: shared plans for everyone; drafts only for the agency writing them. */
export function planWhere(v: Viewer): Prisma.ChannelPlanWhereInput {
  const or: Prisma.ChannelPlanWhereInput[] = [{ scope: "brand_shared" }];
  if (v.agencyId) or.push({ scope: "agency_private", agencyId: v.agencyId });
  return { brandId: v.brandId, OR: or };
}

/** Proposals: once routed, everyone on the brand; drafts only for the team writing them. */
export function proposalWhere(v: Viewer): Prisma.ProposalWhereInput {
  const draftOwner: Prisma.ProposalWhereInput = v.agencyId ? { agencyId: v.agencyId } : { agencyId: null, createdById: v.userId };
  return { brandId: v.brandId, OR: [{ status: { not: "draft" } }, { status: "draft", ...draftOwner }] };
}

/** Billing: finance access only; agency staff see only their own agency's schedules. */
export function feeWhere(v: Viewer): Prisma.FeeScheduleWhereInput | null {
  if (v.finance === "none") return null;
  return isBrandStaff(v) ? { brandId: v.brandId } : { brandId: v.brandId, agencyId: v.agencyId ?? "" };
}

export function invoiceWhere(v: Viewer): Prisma.InvoiceWhereInput | null {
  const f = feeWhere(v);
  return f ? { brandId: v.brandId, schedule: f } : null;
}

/** Monthly channel costs: same rule as billing. Agency staff with finance access see only their own agency's. */
export function channelMonthWhere(v: Viewer): Prisma.ChannelMonthWhereInput | null {
  if (v.finance === "none") return null;
  return isBrandStaff(v) ? { brandId: v.brandId } : { brandId: v.brandId, agencyId: v.agencyId ?? "" };
}
