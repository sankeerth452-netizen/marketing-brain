// Restricted billing. Only people with finance access can read any of it (agency staff only their
// own agency's schedules); only finance editors can change it. Fee schedules keep their change
// history, and invoice drafts are made once per schedule occurrence (a unique key), so rerunning the
// invoice job never makes a second draft. Only agency-billable amounts are ever invoiced; client-paid
// media spend counts towards marketing investment but is never put on an invoice.
import type { Cadence, FeeKind, FeeSchedule, InvoiceStatus, Payer, Prisma } from "@prisma/client";
import { z } from "zod";
import { feeWhere, invoiceWhere } from "../access/scope";
import { can, isBrandStaff, type Viewer } from "../access/viewer";
import { parseDay, toDay, todayIn } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { brandUserIds, notify } from "./notifications";
import { addDays, createOnce, dayField, optionalDay, optionalId, parseInput, today, validFormKey } from "./shared";

export const CADENCE_LABEL: Record<Cadence, string> = { one_off: "One-off", monthly: "Monthly", annual: "Annual" };
export const PAYER_LABEL: Record<Payer, string> = { agency_billable: "Billed by the agency", client_paid: "Paid by the brand directly" };
export const FEE_KIND_LABEL: Record<FeeKind, string> = { agency_fee: "Agency fee", media_spend: "Media spend" };
export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = { draft: "Draft", issued: "Issued", paid: "Paid" };

export const money = (cents: number, currency = "AUD") =>
  new Intl.NumberFormat("en-AU", { style: "currency", currency, currencyDisplay: currency === "AUD" ? "narrowSymbol" : "code", maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100).replace(/^\$/, currency === "AUD" ? "A$" : "$");

/** The monthly planning equivalent: an A$12,000 annual fee plans as A$1,000 a month. One-off fees have none. */
export function monthlyEquivalentCents(s: Pick<FeeSchedule, "cadence" | "amountCents">) {
  if (s.cadence === "monthly") return s.amountCents;
  if (s.cadence === "annual") return Math.round(s.amountCents / 12);
  return 0;
}

export function addMonths(d: Date, n: number) {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
}

/** Invoice dates from the next invoice date up to and including `upTo`, and the date after them. */
export function occurrences(s: Pick<FeeSchedule, "cadence" | "nextInvoiceOn" | "endsOn">, upTo: Date): { due: Date[]; next: Date | null } {
  const due: Date[] = [];
  let d = s.nextInvoiceOn;
  while (d && d <= upTo && (!s.endsOn || d <= s.endsOn)) {
    due.push(d);
    d = s.cadence === "monthly" ? addMonths(d, 1) : s.cadence === "annual" ? addMonths(d, 12) : null;
    if (due.length > 240) break;
  }
  if (d && s.endsOn && d > s.endsOn) d = null;
  return { due, next: d };
}

const include = {
  agency: { select: { id: true, name: true } },
  channel: { select: { id: true, name: true } },
  invoices: { orderBy: { occurrenceOn: "desc" } },
  history: { orderBy: { createdAt: "desc" }, take: 20 },
} satisfies Prisma.FeeScheduleInclude;

/** The ledger, or null when the viewer has no finance access (the page then shows "not found"). */
export async function ledger(v: Viewer) {
  const where = feeWhere(v);
  if (!where) return null;
  const schedules = await db.feeSchedule.findMany({ where, include, orderBy: [{ kind: "asc" }, { label: "asc" }] });
  const live = schedules.filter((s) => !s.endsOn || s.endsOn >= today(v));
  const agencyMonthly = live.filter((s) => s.kind === "agency_fee").reduce((n, s) => n + monthlyEquivalentCents(s), 0);
  const mediaPlanned = live.filter((s) => s.kind === "media_spend").reduce((n, s) => n + (s.plannedCents ?? monthlyEquivalentCents(s)), 0);
  const mediaActual = live.filter((s) => s.kind === "media_spend").reduce((n, s) => n + (s.actualCents ?? 0), 0);
  const oneOff = live.filter((s) => s.cadence === "one_off" && s.kind === "agency_fee").reduce((n, s) => n + s.amountCents, 0);
  return {
    schedules,
    totals: {
      agencyMonthly,
      mediaPlanned,
      mediaActual,
      oneOff,
      /** Agency fees (monthly equivalent) plus all media spend, whoever pays it. */
      investmentMonthly: agencyMonthly + mediaPlanned,
    },
  };
}

const PAYERS = ["agency_billable", "client_paid"] as const;
const scheduleInput = z
  .object({
    label: z.string().trim().min(2, "Name the fee.").max(140),
    kind: z.enum(["agency_fee", "media_spend"], { error: "Choose a fee or media spend." }),
    payer: z.enum(PAYERS, { error: "Choose who pays." }),
    agencyId: optionalId,
    channelId: optionalId,
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter currency code, like AUD.").default("AUD"),
    amount: z.coerce.number({ error: "Enter the amount." }).min(0, "The amount can't be negative.").max(100_000_000),
    cadence: z.enum(["one_off", "monthly", "annual"], { error: "Choose how often it's billed." }),
    startsOn: dayField("Enter the start date."),
    endsOn: optionalDay("Enter the end date."),
    nextInvoiceOn: optionalDay("Enter the next invoice date."),
    paymentTermsDays: z.coerce.number().int().min(0).max(120).default(14),
    planned: z.preprocess((x) => (x === "" ? undefined : x), z.coerce.number().min(0).optional()),
    actual: z.preprocess((x) => (x === "" ? undefined : x), z.coerce.number().min(0).optional()),
  })
  .refine((x) => !x.endsOn || x.endsOn >= x.startsOn, { message: "The end date must be after the start date." });

const cents = (n: number | undefined) => (n === undefined ? null : Math.round(n * 100));

async function scheduleData(v: Viewer, i: z.output<typeof scheduleInput>): Promise<string | Prisma.FeeScheduleUncheckedCreateInput> {
  // Agency finance editors can only record their own agency's schedules.
  const agencyId = isBrandStaff(v) ? (i.agencyId ?? null) : v.agencyId;
  if (agencyId && !(await db.appointment.count({ where: { brandId: v.brandId, agencyId } }))) return "Choose an agency working on this brand.";
  if (i.channelId && !(await db.channel.count({ where: { id: i.channelId, brandId: v.brandId } }))) return "Choose a channel.";
  if (i.payer === "agency_billable" && !agencyId) return "Agency-billed fees need an agency.";
  return {
    brandId: v.brandId,
    agencyId,
    channelId: i.channelId ?? null,
    label: i.label,
    kind: i.kind,
    payer: i.payer,
    currency: i.currency,
    amountCents: Math.round(i.amount * 100),
    cadence: i.cadence,
    startsOn: parseDay(i.startsOn)!,
    endsOn: i.endsOn ? parseDay(i.endsOn) : null,
    nextInvoiceOn: i.payer === "agency_billable" && i.nextInvoiceOn ? parseDay(i.nextInvoiceOn) : null,
    paymentTermsDays: i.paymentTermsDays,
    plannedCents: cents(i.planned),
    actualCents: cents(i.actual),
    createdById: v.userId,
  };
}

/** Add a fee schedule (finance editors only). */
export async function createSchedule(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!feeWhere(v)) return missing();
  if (!can(v, "edit_finance")) return fail("You can view billing but not change it.");
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(scheduleInput, raw);
  if (!p.ok) return fail(p.error);
  const data = await scheduleData(v, p.data);
  if (typeof data === "string") return fail(data);
  const row = await createOnce(
    () => db.feeSchedule.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.$transaction(async (tx) => {
        const s = await tx.feeSchedule.create({ data: { ...data, formKey: key }, select: { id: true } });
        await tx.feeScheduleChange.create({ data: { scheduleId: s.id, changedById: v.userId, summary: "Schedule created", snapshot: JSON.parse(JSON.stringify(data)) } });
        await recordAudit({ brandId: v.brandId, userId: v.userId, action: "billing.schedule_created", recordType: "FeeSchedule", recordId: s.id }, tx);
        return s;
      }),
  );
  return ok(row);
}

/** Change a schedule; the previous values are kept in its history. */
export async function updateSchedule(v: Viewer, id: string, raw: unknown, summary: string): Promise<Result> {
  const where = feeWhere(v);
  if (!where) return missing();
  const existing = await db.feeSchedule.findFirst({ where: { AND: [where, { id }] } });
  if (!existing) return missing();
  if (!can(v, "edit_finance")) return fail("You can view billing but not change it.");
  if (summary.trim().length < 3) return fail("Say what changed.");
  const p = parseInput(scheduleInput, raw);
  if (!p.ok) return fail(p.error);
  const data = await scheduleData(v, p.data);
  if (typeof data === "string") return fail(data);
  const { createdById: _c, brandId: _b, ...changes } = data;
  await db.$transaction(async (tx) => {
    await tx.feeScheduleChange.create({ data: { scheduleId: id, changedById: v.userId, summary: summary.trim(), snapshot: JSON.parse(JSON.stringify(existing)) } });
    await tx.feeSchedule.update({ where: { id }, data: changes });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "billing.schedule_updated", recordType: "FeeSchedule", recordId: id }, tx);
  });
  return ok(undefined);
}

/**
 * Make invoice drafts for every agency-billable occurrence that has come due. Safe to rerun: each
 * schedule and date can only ever have one invoice. Returns how many new drafts were made.
 */
export async function generateInvoiceDrafts(brandId: string, asOf?: Date): Promise<number> {
  const brand = await db.brand.findUniqueOrThrow({ where: { id: brandId }, select: { timezone: true, slug: true } });
  const day = asOf ?? todayIn(brand.timezone);
  const schedules = await db.feeSchedule.findMany({ where: { brandId, payer: "agency_billable", nextInvoiceOn: { lte: day } } });
  let made = 0;
  for (const s of schedules) {
    const { due, next } = occurrences(s, day);
    if (!due.length) continue;
    const created = await db.$transaction(async (tx) => {
      const r = await tx.invoice.createMany({
        data: due.map((occurrenceOn) => ({ brandId, scheduleId: s.id, occurrenceOn, amountCents: s.amountCents, currency: s.currency, dueOn: addDays(occurrenceOn, s.paymentTermsDays) })),
        skipDuplicates: true,
      });
      await tx.feeSchedule.updateMany({ where: { id: s.id, nextInvoiceOn: s.nextInvoiceOn }, data: { nextInvoiceOn: next } });
      return r.count;
    });
    made += created;
    if (created) {
      const invoices = await db.invoice.findMany({ where: { scheduleId: s.id, occurrenceOn: { in: due } }, select: { id: true, occurrenceOn: true } });
      const editors = await brandUserIds(brandId, { finance: true });
      const editorsWithEdit = await db.membership.findMany({ where: { brandId, userId: { in: editors }, financeAccess: "edit", OR: [{ agencyId: null }, { agencyId: s.agencyId ?? undefined }] }, select: { userId: true } });
      await notify(
        invoices.flatMap((inv) =>
          editorsWithEdit.map((m) => ({ brandId, userId: m.userId, kind: "invoice_draft", recordType: "Invoice", recordId: inv.id, title: `Invoice draft ready: ${s.label} (${toDay(inv.occurrenceOn)})`, link: `/b/${brand.slug}/billing`, finance: true })),
        ),
      );
    }
  }
  return made;
}

/** Finance editors can make due drafts now instead of waiting for the nightly job. */
export async function makeDueDrafts(v: Viewer): Promise<Result<{ made: number }>> {
  if (!feeWhere(v)) return missing();
  if (!can(v, "edit_finance")) return fail("You can view billing but not change it.");
  return ok({ made: await generateInvoiceDrafts(v.brandId, today(v)) });
}

/** Move an invoice from draft to issued to paid (finance editors). */
export async function setInvoiceStatus(v: Viewer, id: string, status: string): Promise<Result> {
  const where = invoiceWhere(v);
  if (!where) return missing();
  const inv = await db.invoice.findFirst({ where: { AND: [where, { id }] } });
  if (!inv) return missing();
  if (!can(v, "edit_finance")) return fail("You can view billing but not change it.");
  const order: InvoiceStatus[] = ["draft", "issued", "paid"];
  if (!order.includes(status as InvoiceStatus)) return fail("Choose a status.");
  const to = status as InvoiceStatus;
  if (order.indexOf(to) < order.indexOf(inv.status)) return fail("An invoice can't go back a step.");
  if (to === inv.status) return ok(undefined);
  const t = today(v);
  await db.$transaction(async (tx) => {
    await tx.invoice.update({ where: { id }, data: { status: to, issuedOn: inv.issuedOn ?? (to !== "draft" ? t : null), paidOn: to === "paid" ? t : null } });
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: `billing.invoice_${to}`, recordType: "Invoice", recordId: id }, tx);
  });
  return ok(undefined);
}
