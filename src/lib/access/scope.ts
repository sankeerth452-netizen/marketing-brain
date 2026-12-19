import type { Prisma } from "@prisma/client";
import { isBrandStaff, type Viewer } from "./viewer";

/**
 * THE filter. Every query for scoped records (lists, record pages, search, chat, exports) adds it.
 *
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
