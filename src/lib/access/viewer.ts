import type { FinanceAccess, Role, Scope } from "@prisma/client";

/** Who is asking, on which brand. Built fresh from the membership on every request. */
export type Viewer = {
  userId: string;
  userName: string;
  brandId: string;
  brandSlug: string;
  brandName: string;
  brandTimezone: string;
  membershipId: string;
  role: Role;
  /** Empty for brand staff. */
  agencyId: string | null;
  agencyName: string | null;
  finance: FinanceAccess;
};

export const isBrandStaff = (v: Pick<Viewer, "role">) => v.role === "brand_lead" || v.role === "brand_member";

export type Action = "manage_team" | "post_update" | "see_finance" | "edit_finance";

/** What a viewer may do on their brand. Seeing records is decided by visibleWhere (scope.ts). */
export function can(v: Pick<Viewer, "role" | "finance">, action: Action): boolean {
  switch (action) {
    case "manage_team":
      return v.role === "brand_lead";
    case "post_update":
      return true;
    case "see_finance":
      return v.finance !== "none";
    case "edit_finance":
      return v.finance === "edit";
  }
}

/** Which sharing choices this viewer may pick when posting. */
export function allowedScopes(v: Pick<Viewer, "role" | "finance">): Scope[] {
  const scopes: Scope[] = isBrandStaff(v) ? ["brand_shared"] : ["agency_private", "brand_shared"];
  if (can(v, "edit_finance")) scopes.push("finance_restricted");
  return scopes;
}

export const ROLE_LABEL: Record<Role, string> = {
  brand_lead: "Brand lead",
  brand_member: "Brand team",
  agency_lead: "Agency lead",
  agency_member: "Agency team",
};

export const FINANCE_LABEL: Record<FinanceAccess, string> = {
  none: "No finance access",
  view: "Can view finance",
  edit: "Can edit finance",
};
