import { SignJWT, jwtVerify } from "jose";
import { db } from "../db";
import { env } from "../env";

export const SESSION_COOKIE = "mb_session";
export const SESSION_DAYS = 14;

export type SessionUser = { id: string; name: string; email: string };

const key = () => new TextEncoder().encode(env().SESSION_SECRET);

/** The cookie holds only who the person is. What they can reach is read from memberships on every request. */
export async function createSessionToken(userId: string, sessionVersion: number): Promise<string> {
  return new SignJWT({ sv: sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key());
}

/** The signed-in person, or null. Re-checks the database, so a switched-off account stops working at once. */
export async function verifySession(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    if (!payload.sub) return null;
    const user = await db.user.findUnique({ where: { id: payload.sub } });
    if (!user || user.disabledAt || user.sessionVersion !== payload.sv) return null;
    return { id: user.id, name: user.name, email: user.email };
  } catch {
    return null;
  }
}
