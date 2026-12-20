// Small helpers shared by the data modules.
import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { Viewer } from "../access/viewer";
import { parseDay, todayIn } from "../dates";
import { db } from "../db";

export const blankToUndefined = (x: unknown) => (typeof x === "string" && x.trim() === "" ? undefined : x);

/** A required calendar date from a form ("2026-03-14"). */
export const dayField = (message: string) => z.string().refine((s) => parseDay(s) !== null, message);
/** An optional calendar date from a form; blank means none. */
export const optionalDay = (message: string) => z.preprocess(blankToUndefined, dayField(message).optional());
export const optionalText = (max: number) => z.preprocess(blankToUndefined, z.string().trim().max(max).optional());
export const optionalId = z.preprocess(blankToUndefined, z.string().min(1).optional());

/** Every form that creates something sends a one-time key, so a double click makes one record. */
export const formKeySchema = z.uuid();
export const validFormKey = (key: string) => formKeySchema.safeParse(key).success;

export const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/**
 * Run a create that is protected by a unique key. If two copies of the same request race, the
 * loser's create fails on the unique key and we return the winner's record instead.
 */
export async function createOnce<T>(find: () => Promise<T | null>, create: () => Promise<T>): Promise<T> {
  const already = await find();
  if (already) return already;
  try {
    return await create();
  } catch (e) {
    if (isUniqueViolation(e)) {
      const winner = await find();
      if (winner) return winner;
    }
    throw e;
  }
}

export const today = (v: Pick<Viewer, "brandTimezone">) => todayIn(v.brandTimezone);
/** The brand's calendar day on which something happened (for timestamps such as createdAt). */
export const dayOf = (v: Pick<Viewer, "brandTimezone">, at: Date) => todayIn(v.brandTimezone, at);
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

export type Person = { id: string; name: string; agencyName: string | null };

/** People with live access to the brand, for owner and assignee pickers. Names only. */
export async function brandPeople(v: Viewer): Promise<Person[]> {
  const ms = await db.membership.findMany({
    where: { brandId: v.brandId, revokedAt: null, user: { disabledAt: null } },
    include: { user: { select: { id: true, name: true } }, agency: { select: { name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return ms.map((m) => ({ id: m.user.id, name: m.user.name, agencyName: m.agency?.name ?? null }));
}

/** Is this person currently on the viewer's brand? Used before assigning them anything. */
export async function isBrandPerson(v: Viewer, userId: string) {
  return (await db.membership.count({ where: { brandId: v.brandId, userId, revokedAt: null, user: { disabledAt: null } } })) > 0;
}

/** Names for a set of user IDs (only people on the viewer's brand are named). */
export async function namesFor(v: Viewer, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return new Map();
  const users = await db.user.findMany({ where: { id: { in: want }, memberships: { some: { brandId: v.brandId } } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, u.name]));
}

export async function brandChannels(v: Viewer) {
  return db.channel.findMany({ where: { brandId: v.brandId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, slug: true, name: true } });
}

/** Parse a zod schema and return the first message in plain words. */
export function parseInput<S extends z.ZodType>(schema: S, raw: unknown): { ok: true; data: z.output<S> } | { ok: false; error: string } {
  const r = schema.safeParse(raw);
  return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.issues[0].message };
}
