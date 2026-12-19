import type { FinanceAccess, Role } from "@prisma/client";
import { z } from "zod";
import { can, type Viewer } from "../access/viewer";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { appointedAgencies } from "./channels";

export type Member = {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  role: Role;
  agencyId: string | null;
  agencyName: string | null;
  finance: FinanceAccess;
  lastSignInAt: Date | null;
};

/** Everyone with live access to the viewer's brand. */
export async function listMembers(v: Viewer): Promise<Member[]> {
  const ms = await db.membership.findMany({
    where: { brandId: v.brandId, revokedAt: null, user: { disabledAt: null } },
    include: { user: true, agency: true },
    orderBy: [{ role: "asc" }, { user: { name: "asc" } }],
  });
  return ms.map((m) => ({
    membershipId: m.id,
    userId: m.userId,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
    agencyId: m.agencyId,
    agencyName: m.agency?.name ?? null,
    finance: m.financeAccess,
    lastSignInAt: m.user.lastSignInAt,
  }));
}

const ROLES = ["brand_lead", "brand_member", "agency_lead", "agency_member"] as const;
const FINANCE = ["none", "view", "edit"] as const;

export const inviteInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: "Enter a valid email address." })),
  name: z.string().trim().min(1, "Add their name.").max(120),
  role: z.enum(ROLES, { error: "Choose a role." }),
  agencyId: z.preprocess((x) => (x === "" ? undefined : x), z.string().optional()),
  financeAccess: z.enum(FINANCE).default("none"),
});

export type Invited = { userId: string; email: string; name: string };

/**
 * Give someone access to the viewer's brand (brand lead only). Creates the person if new.
 * Sending the invitation email is the caller's job (lib/invite.ts), after this commits.
 */
export async function inviteMember(v: Viewer, raw: unknown): Promise<Result<Invited>> {
  if (!can(v, "manage_team")) return fail("Only the brand lead can invite people.");
  const parsed = inviteInput.safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const input = parsed.data;

  const agencyRole = input.role === "agency_lead" || input.role === "agency_member";
  let agencyId: string | null = null;
  if (agencyRole) {
    const agencies = await appointedAgencies(v);
    if (!input.agencyId || !agencies.some((a) => a.id === input.agencyId)) return fail("Choose one of the brand's agencies.");
    agencyId = input.agencyId;
  }

  return db.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { email: input.email },
      create: { email: input.email, name: input.name },
      update: {},
    });
    if (user.disabledAt) return fail("That person's account is switched off. Ask us to switch it back on.");

    const current = await tx.membership.findUnique({ where: { userId_brandId: { userId: user.id, brandId: v.brandId } } });
    if (current && !current.revokedAt) return fail(`${user.name} already has access to ${v.brandName}.`);

    const data = { role: input.role, agencyId, financeAccess: input.financeAccess, invitedById: v.userId, revokedAt: null };
    const m = current
      ? await tx.membership.update({ where: { id: current.id }, data })
      : await tx.membership.create({ data: { ...data, userId: user.id, brandId: v.brandId } });

    await recordAudit(
      { brandId: v.brandId, userId: v.userId, action: "member.invited", recordType: "Membership", recordId: m.id, detail: { email: user.email, role: input.role, agencyId, finance: input.financeAccess } },
      tx,
    );
    return ok({ userId: user.id, email: user.email, name: user.name });
  });
}

/** Remove someone's access to the viewer's brand (brand lead only). Takes effect on their next click. */
export async function revokeMember(v: Viewer, membershipId: string): Promise<Result> {
  if (!can(v, "manage_team")) return fail("Only the brand lead can remove people.");
  return db.$transaction(async (tx) => {
    const m = await tx.membership.findFirst({ where: { id: membershipId, brandId: v.brandId, revokedAt: null } });
    if (!m) return missing();
    if (m.role === "brand_lead") {
      const leads = await tx.membership.count({ where: { brandId: v.brandId, role: "brand_lead", revokedAt: null } });
      if (leads <= 1) return fail("The brand needs at least one brand lead. Invite another lead first.");
    }
    await tx.membership.update({ where: { id: m.id }, data: { revokedAt: new Date() } });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "member.revoked", recordType: "Membership", recordId: m.id }, tx);
    return ok(undefined);
  });
}
