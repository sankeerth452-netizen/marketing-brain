// Restricted billing: who can see and change it, the planning numbers, and invoice drafts that are
// made once per occurrence and only for agency-billable amounts.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { addMonths, createSchedule, generateInvoiceDrafts, ledger, makeDueDrafts, monthlyEquivalentCents, occurrences, setInvoiceStatus, updateSchedule } from "@/lib/data/billing";
import { findViewer } from "@/lib/data/memberships";
import { listNotifications } from "@/lib/data/notifications";
import { addDays } from "@/lib/data/shared";
import { toDay, todayIn } from "@/lib/dates";
import type { World } from "../prisma/world";
import { freshWorld } from "./helpers";

let w: World;
beforeEach(async () => {
  w = await freshWorld();
});
const viewer = async (person: string, brand = "wrenfield") => (await findViewer(w.people[person], brand))!;
const today = () => todayIn("Australia/Sydney");

describe("who can see billing", () => {
  it("is hidden entirely from people without finance access", async () => {
    for (const p of ["tom", "leah", "sam"]) expect(await ledger(await viewer(p)), p).toBeNull();
  });

  it("brand finance sees every schedule; agency finance sees only its own agency's", async () => {
    const all = (await ledger(await viewer("maya")))!.schedules.map((s) => s.id).sort();
    expect(all).toEqual([w.fees["f-signal"], w.fees["f-brightline"], w.fees["f-google-media"], w.fees["f-loop-shoot"]].sort());
    expect((await ledger(await viewer("grace")))!.schedules).toHaveLength(4);
    const priya = (await ledger(await viewer("priya")))!.schedules.map((s) => s.id);
    expect(priya).toEqual([w.fees["f-signal"]]);
    const kestrel = (await ledger(await viewer("ava", "kestrel")))!.schedules.map((s) => s.id);
    expect(kestrel).toEqual([w.fees["f-k-brightline"]]);
  });

  it("view access can't change anything; edit access can, and the old values are kept", async () => {
    const grace = await viewer("grace");
    const maya = await viewer("maya");
    const input = { label: "SEO retainer", kind: "agency_fee", payer: "agency_billable", agencyId: w.agencies.signal, amount: "13200", cadence: "annual", startsOn: toDay(addDays(today(), -200)), nextInvoiceOn: toDay(addDays(today(), 20)) };
    expect(await updateSchedule(grace, w.fees["f-signal"], input, "Raised")).toEqual({ ok: false, error: "You can view billing but not change it." });
    expect((await updateSchedule(maya, w.fees["f-signal"], input, "Retainer raised for next year")).ok).toBe(true);
    const s = (await ledger(maya))!.schedules.find((x) => x.id === w.fees["f-signal"])!;
    expect(s.amountCents).toBe(13_200_00);
    expect(s.history[0].summary).toBe("Retainer raised for next year");
    expect((s.history[0].snapshot as { amountCents: number }).amountCents).toBe(12_000_00);
    expect(await updateSchedule(await viewer("tom"), w.fees["f-signal"], input, "x x x")).toEqual({ ok: false, notFound: true });
  });

  it("an agency finance editor can only add schedules for its own agency", async () => {
    const ava = await viewer("ava", "kestrel");
    const r = await createSchedule(ava, { label: "Shopping ads setup", kind: "agency_fee", payer: "agency_billable", agencyId: w.agencies.signal, amount: "900", cadence: "one_off", startsOn: toDay(today()) }, randomUUID());
    expect(r.ok).toBe(true);
    const s = await db.feeSchedule.findUnique({ where: { id: r.ok ? r.value.id : "" } });
    expect(s!.agencyId).toBe(w.agencies.brightline);
  });
});

describe("planning numbers", () => {
  it("an A$12,000 annual fee plans as A$1,000 a month, and media spend counts towards investment", async () => {
    expect(monthlyEquivalentCents({ cadence: "annual", amountCents: 12_000_00 })).toBe(1_000_00);
    const { totals } = (await ledger(await viewer("maya")))!;
    expect(totals.agencyMonthly).toBe(1_000_00 + 3_500_00);
    expect(totals.mediaPlanned).toBe(20_000_00);
    expect(totals.mediaActual).toBe(18_800_00);
    expect(totals.investmentMonthly).toBe(24_500_00);
  });

  it("month arithmetic keeps the end of month", () => {
    expect(toDay(addMonths(new Date("2027-01-31T00:00:00Z"), 1))).toBe("2027-02-28");
    const occ = occurrences({ cadence: "monthly", nextInvoiceOn: new Date("2027-01-15T00:00:00Z"), endsOn: null }, new Date("2027-03-20T00:00:00Z"));
    expect(occ.due.map(toDay)).toEqual(["2027-01-15", "2027-02-15", "2027-03-15"]);
    expect(toDay(occ.next!)).toBe("2027-04-15");
  });
});

describe("invoice drafts", () => {
  it("are made once per occurrence, however many times the job runs", async () => {
    const brandId = (await viewer("maya")).brandId;
    const asOf = addDays(today(), 45);
    const first = await generateInvoiceDrafts(brandId, asOf);
    const again = await generateInvoiceDrafts(brandId, asOf);
    expect(first).toBeGreaterThan(0);
    expect(again).toBe(0);
    const brightline = await db.invoice.findMany({ where: { scheduleId: w.fees["f-brightline"] }, orderBy: { occurrenceOn: "asc" } });
    expect(brightline.map((i) => i.status)).toEqual(["paid", "draft", "draft"]); // the paid one from last month, then +11 and about +41
    expect(await db.invoice.count({ where: { scheduleId: w.fees["f-loop-shoot"] } })).toBe(1); // one-off
    expect(await db.invoice.count({ where: { scheduleId: w.fees["f-signal"] } })).toBe(1); // annual
  });

  it("are made in parallel without duplicates", async () => {
    const brandId = (await viewer("maya")).brandId;
    const asOf = addDays(today(), 12);
    await Promise.all([generateInvoiceDrafts(brandId, asOf), generateInvoiceDrafts(brandId, asOf), generateInvoiceDrafts(brandId, asOf)]);
    expect(await db.invoice.count({ where: { scheduleId: w.fees["f-brightline"], status: "draft" } })).toBe(1);
  });

  it("never invoice media spend the brand pays directly", async () => {
    const brandId = (await viewer("maya")).brandId;
    await generateInvoiceDrafts(brandId, addDays(today(), 400));
    expect(await db.invoice.count({ where: { scheduleId: w.fees["f-google-media"] } })).toBe(0);
    await expect(db.invoice.create({ data: { brandId, scheduleId: w.fees["f-google-media"], occurrenceOn: today(), amountCents: 1, currency: "AUD", dueOn: today() } })).rejects.toThrow();
  });

  it("tell finance editors, never people without finance access", async () => {
    const maya = await viewer("maya");
    await generateInvoiceDrafts(maya.brandId, addDays(today(), 12));
    expect((await listNotifications(maya)).some((n) => n.kind === "invoice_draft")).toBe(true);
    expect((await listNotifications(await viewer("grace"))).some((n) => n.kind === "invoice_draft")).toBe(false); // view only
    expect((await listNotifications(await viewer("tom"))).some((n) => n.kind === "invoice_draft")).toBe(false);
  });

  it("move forward only, and only for finance editors", async () => {
    const maya = await viewer("maya");
    const made = await makeDueDrafts(maya);
    expect(made.ok).toBe(true);
    await generateInvoiceDrafts(maya.brandId, addDays(today(), 12));
    const inv = (await db.invoice.findFirst({ where: { scheduleId: w.fees["f-brightline"], status: "draft" } }))!;
    expect((await setInvoiceStatus(await viewer("grace"), inv.id, "issued")).ok).toBe(false);
    expect((await setInvoiceStatus(maya, inv.id, "issued")).ok).toBe(true);
    expect((await setInvoiceStatus(maya, inv.id, "draft")).ok).toBe(false);
    expect((await setInvoiceStatus(await viewer("tom"), inv.id, "paid"))).toEqual({ ok: false, notFound: true });
  });
});
