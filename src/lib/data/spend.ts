// Monthly channel costs: for each channel and month, the agency fee and the planned and actual media
// spend. Restricted like the rest of billing: only people with billing access see any of it, agency
// staff only their own agency's channels, and only billing editors can change it. The agency on each
// row is the one appointed to that channel, so an agency can never record costs against another's work.
import type { Payer } from "@prisma/client";
import { z } from "zod";
import { channelMonthWhere } from "../access/scope";
import { can, isBrandStaff, type Viewer } from "../access/viewer";
import { monthEnd, monthStart, parseMonth } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { createOnce, parseInput, validFormKey } from "./shared";

export type SpendTotals = { feeCents: number; plannedCents: number; actualCents: number; varianceCents: number; totalCents: number };

/** Variance is actual minus planned media (positive means over plan). Total cost is the agency fee plus actual media. */
export function spendTotals(rows: { feeCents: number; plannedCents: number; actualCents: number }[]): SpendTotals {
  const fee = rows.reduce((n, r) => n + r.feeCents, 0);
  const planned = rows.reduce((n, r) => n + r.plannedCents, 0);
  const actual = rows.reduce((n, r) => n + r.actualCents, 0);
  return { feeCents: fee, plannedCents: planned, actualCents: actual, varianceCents: actual - planned, totalCents: fee + actual };
}

/** One month's channel costs the viewer may see, or null without billing access. */
export async function listChannelMonths(v: Viewer, month: Date) {
  const where = channelMonthWhere(v);
  if (!where) return null;
  const rows = await db.channelMonth.findMany({
    where: { AND: [where, { month: monthStart(month) }] },
    include: { channel: { select: { name: true, slug: true, sortOrder: true } }, agency: { select: { name: true } } },
    orderBy: [{ channel: { sortOrder: "asc" } }, { channel: { name: "asc" } }],
  });
  return { rows, totals: spendTotals(rows) };
}

/** Channel costs across a period (for case studies), or null without billing access. */
export async function channelMonthsBetween(v: Viewer, from: Date, to: Date) {
  const where = channelMonthWhere(v);
  if (!where) return null;
  return db.channelMonth.findMany({ where: { AND: [where, { month: { gte: monthStart(from), lte: monthEnd(to) } }] }, include: { channel: { select: { name: true } } } });
}

/** Monthly totals across the channels this viewer may see, oldest first, or null without billing access. */
export async function costTrend(v: Viewer, months = 7, end = monthStart(new Date())) {
  const where = channelMonthWhere(v);
  if (!where) return null;
  const from = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - (months - 1), 1));
  const rows = await db.channelMonth.findMany({ where: { AND: [where, { month: { gte: from, lte: end } }] }, select: { month: true, feeCents: true, plannedCents: true, actualCents: true } });
  return Array.from({ length: months }, (_, i) => {
    const m = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + i, 1));
    const mine = rows.filter((r) => r.month.getTime() === m.getTime());
    return { month: m, rows: mine.length, ...spendTotals(mine) };
  }).filter((x) => x.rows > 0);
}

const amount = (what: string) => z.coerce.number({ error: `Enter the ${what}.` }).min(0, `The ${what} can't be negative.`).max(100_000_000);
const spendInput = z.object({
  channelId: z.string().min(1, "Choose a channel."),
  month: z.string().refine((s) => parseMonth(s) !== null, "Choose the month."),
  fee: amount("agency fee"),
  planned: amount("planned media spend"),
  actual: amount("actual media spend"),
  mediaPayer: z.enum(["client_paid", "agency_billable"]).default("client_paid"),
});

const cents = (n: number) => Math.round(n * 100);

/** The agency appointed to a channel during the month, if any. */
async function agencyFor(brandId: string, channelId: string, month: Date) {
  const a = await db.appointment.findFirst({
    where: { brandId, channelId, startsOn: { lte: monthEnd(month) }, OR: [{ endsOn: null }, { endsOn: { gte: monthStart(month) } }] },
    orderBy: { startsOn: "desc" },
    select: { agencyId: true },
  });
  return a?.agencyId ?? null;
}

async function prepare(v: Viewer, raw: unknown): Promise<string | { channelId: string; month: Date; agencyId: string | null; feeCents: number; plannedCents: number; actualCents: number; mediaPayer: Payer }> {
  const p = parseInput(spendInput, raw);
  if (!p.ok) return p.error;
  if (!(await db.channel.count({ where: { id: p.data.channelId, brandId: v.brandId } }))) return "Choose one of this brand's channels.";
  const month = parseMonth(p.data.month)!;
  const agencyId = await agencyFor(v.brandId, p.data.channelId, month);
  if (!isBrandStaff(v) && agencyId !== v.agencyId) return "You can only record costs for channels your agency covers.";
  return { channelId: p.data.channelId, month, agencyId, feeCents: cents(p.data.fee), plannedCents: cents(p.data.planned), actualCents: cents(p.data.actual), mediaPayer: p.data.mediaPayer };
}

/** Add a channel's costs for a month (billing editors). One entry per channel and month. */
export async function addChannelMonth(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!channelMonthWhere(v)) return missing();
  if (!can(v, "edit_finance")) return fail("You can view billing but not change it.");
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const data = await prepare(v, raw);
  if (typeof data === "string") return fail(data);
  const already = await db.channelMonth.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } });
  if (already) return ok(already);
  if (await db.channelMonth.count({ where: { brandId: v.brandId, channelId: data.channelId, month: data.month } })) return fail("This channel already has costs for that month. Change those instead.");
  const row = await createOnce(
    () => db.channelMonth.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () => db.channelMonth.create({ data: { ...data, brandId: v.brandId, createdById: v.userId, updatedById: v.userId, formKey: key }, select: { id: true } }),
  );
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: "billing.channel_month_added", recordType: "ChannelMonth", recordId: row.id });
  return ok(row);
}

/** Change a month's figures (billing editors who can see the row). The channel and month stay as they are. */
export async function updateChannelMonth(v: Viewer, id: string, raw: unknown): Promise<Result> {
  const where = channelMonthWhere(v);
  if (!where) return missing();
  const row = await db.channelMonth.findFirst({ where: { AND: [where, { id }] } });
  if (!row) return missing();
  if (!can(v, "edit_finance")) return fail("You can view billing but not change it.");
  const p = parseInput(spendInput, { ...(raw as object), channelId: row.channelId, month: row.month.toISOString().slice(0, 7) });
  if (!p.ok) return fail(p.error);
  await db.channelMonth.update({ where: { id }, data: { feeCents: cents(p.data.fee), plannedCents: cents(p.data.planned), actualCents: cents(p.data.actual), mediaPayer: p.data.mediaPayer, updatedById: v.userId } });
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: "billing.channel_month_updated", recordType: "ChannelMonth", recordId: id });
  return ok(undefined);
}
