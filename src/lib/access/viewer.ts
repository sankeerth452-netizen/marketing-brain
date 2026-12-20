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
  /** The channel Brand chat answers for by default. */
  defaultChannelId: string | null;
};

export const isBrandStaff = (v: Pick<Viewer, "role">) => v.role === "brand_lead" || v.role === "brand_member";

export const isBrandLead = (v: Pick<Viewer, "role">) => v.role === "brand_lead";

export type Action =
  | "manage_team"
  | "post_update"
  | "see_finance"
  | "edit_finance"
  | "edit_strategy"
  | "manage_campaigns"
  | "decide"
  | "manage_keys"
  | "approve_outcome"
  | "import_brief"
  | "see_usage"
  | "manage_data"
  | "review_account"
  | "write_case_study";

/** What a viewer may do on their brand. Seeing records is decided by the filters in scope.ts. */
export function can(v: Pick<Viewer, "role" | "finance">, action: Action): boolean {
  switch (action) {
    case "manage_team":
    case "edit_strategy":
    case "decide":
    case "approve_outcome":
    case "see_usage":
      return v.role === "brand_lead";
    case "manage_campaigns":
    case "import_brief":
    case "manage_data":
    case "review_account":
      return isBrandStaff(v);
    case "write_case_study":
      return isBrandStaff(v) || v.role === "agency_lead";
    case "manage_keys":
      return v.role === "brand_lead" || v.role === "agency_lead";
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
