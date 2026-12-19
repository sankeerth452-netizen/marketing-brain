import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { listDevMail } from "@/lib/email";
import { resetRateLimits } from "@/lib/rateLimit";
import { ACCESS, APPOINTMENTS, seedWorld, type World } from "../prisma/world";

/** Empty every table (keeps the migrations table), clear the test mailbox and rate limits. */
export async function resetDb() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
  clearMail();
  resetRateLimits();
}

export async function freshWorld(): Promise<World> {
  await resetDb();
  return seedWorld(db);
}

export function clearMail() {
  const dir = process.env.DEV_MAIL_DIR!;
  for (const f of readdirSync(dir)) rmSync(path.join(dir, f));
}

export const mailbox = () => listDevMail(500);

/** The token inside the newest email to this address. */
export async function tokenFromMail(to: string): Promise<string> {
  const m = (await mailbox()).find((e) => e.to === to);
  const url = m?.text.match(/https?:\/\/\S+/)?.[0];
  if (!url) throw new Error(`No link emailed to ${to}`);
  return new URL(url).searchParams.get("token")!;
}

/** Does this demo person have live access to this demo brand, by the written rules (not by the code)? */
export function expectedAccess(person: string, brand: string) {
  const a = ACCESS.find((x) => x.person === person && x.brand === brand);
  if (!a) return null;
  if (a.agency && !APPOINTMENTS.some(([b, ag, , , ended]) => b === brand && ag === a.agency && ended === undefined)) return null;
  return a;
}
