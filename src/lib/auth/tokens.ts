import type { TokenPurpose } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { db } from "../db";

export const TOKEN_TTL_MS: Record<TokenPurpose, number> = {
  sign_in: 15 * 60 * 1000, // 15 minutes
  invite: 7 * 24 * 60 * 60 * 1000, // 7 days
};

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new single-use link token. Only its hash is stored, so a database leak cannot be used to sign in. */
export async function issueLoginToken(userId: string, purpose: TokenPurpose, now = new Date()): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.loginToken.deleteMany({ where: { userId, OR: [{ usedAt: { not: null } }, { expiresAt: { lt: now } }] } });
  await db.loginToken.create({
    data: { userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + TOKEN_TTL_MS[purpose]) },
  });
  return token;
}

/**
 * Use a link token. Works exactly once, even if two requests arrive together: the update that
 * marks it used is the check, so only one of them can win.
 */
export async function consumeLoginToken(token: string, now = new Date()): Promise<{ userId: string; sessionVersion: number } | null> {
  if (!token || token.length > 200) return null;
  const tokenHash = hashToken(token);
  const { count } = await db.loginToken.updateMany({
    where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (count !== 1) return null;
  const t = await db.loginToken.findUnique({ where: { tokenHash }, include: { user: true } });
  if (!t || t.user.disabledAt) return null;
  await db.user.update({ where: { id: t.userId }, data: { lastSignInAt: now } });
  return { userId: t.userId, sessionVersion: t.user.sessionVersion };
}
