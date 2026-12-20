// Partner access keys. An agency lead (or the brand lead) makes a key so the agency's own project
// tool can share findings without anyone retyping them. A key acts as the person who made it, on
// this brand only, and never with finance access. It stops working the moment that person's access
// ends or the key is revoked. Only a hash of the key is stored; the key itself is shown once.
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { can, isBrandLead, type Viewer } from "../access/viewer";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { findViewer } from "./memberships";
import { createOnce, parseInput, validFormKey } from "./shared";

const hash = (key: string) => createHash("sha256").update(key).digest("hex");

export async function listKeys(v: Viewer) {
  if (!can(v, "manage_keys")) return [];
  return db.apiKey.findMany({
    where: { brandId: v.brandId, ...(isBrandLead(v) ? {} : { agencyId: v.agencyId }) },
    select: { id: true, name: true, prefix: true, createdAt: true, lastUsedAt: true, revokedAt: true, agency: { select: { name: true } }, createdById: true },
    orderBy: { createdAt: "desc" },
  });
}

const keyInput = z.object({ name: z.string().trim().min(2, "Name the key, for example the tool it's for.").max(80) });

/** Make a key. Returns the key once; it can't be shown again. A repeated submit makes no second key. */
export async function createKey(v: Viewer, raw: unknown, formKey: string): Promise<Result<{ id: string; key: string | null }>> {
  if (!can(v, "manage_keys")) return fail("Only the brand lead or an agency lead can make access keys.");
  if (!validFormKey(formKey)) return fail("Please refresh the page and try again.");
  const p = parseInput(keyInput, raw);
  if (!p.ok) return fail(p.error);
  const secret = randomBytes(24).toString("base64url");
  const prefix = randomBytes(4).toString("hex");
  const key = `mb_${prefix}_${secret}`;
  let fresh = false;
  const row = await createOnce(
    () => db.apiKey.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey }, select: { id: true } }),
    async () => {
      const k = await db.apiKey.create({ data: { brandId: v.brandId, agencyId: v.agencyId, name: p.data.name, prefix, keyHash: hash(key), createdById: v.userId, formKey }, select: { id: true } });
      fresh = true;
      await recordAudit({ brandId: v.brandId, userId: v.userId, action: "api_key.created", recordType: "ApiKey", recordId: k.id });
      return k;
    },
  );
  return ok({ id: row.id, key: fresh ? key : null });
}

export async function revokeKey(v: Viewer, id: string): Promise<Result> {
  if (!can(v, "manage_keys")) return fail("Only the brand lead or an agency lead can revoke access keys.");
  const k = await db.apiKey.findFirst({ where: { id, brandId: v.brandId, ...(isBrandLead(v) ? {} : { agencyId: v.agencyId }) } });
  if (!k) return missing();
  if (!k.revokedAt) {
    await db.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "api_key.revoked", recordType: "ApiKey", recordId: id });
  }
  return ok(undefined);
}

/** The viewer a request's key acts as, or null. Finance access is always removed. */
export async function viewerForKey(header: string | null): Promise<{ viewer: Viewer; keyId: string } | null> {
  const key = header?.replace(/^Bearer\s+/i, "").trim();
  if (!key || !/^mb_[0-9a-f]{8}_[A-Za-z0-9_-]{20,}$/.test(key)) return null;
  const k = await db.apiKey.findUnique({ where: { keyHash: hash(key) }, include: { brand: { select: { slug: true } } } });
  if (!k || k.revokedAt) return null;
  const v = await findViewer(k.createdById, k.brand.slug);
  if (!v || v.agencyId !== k.agencyId) return null;
  if (!k.lastUsedAt || Date.now() - k.lastUsedAt.getTime() > 60_000) await db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } });
  return { viewer: { ...v, finance: "none" }, keyId: k.id };
}
