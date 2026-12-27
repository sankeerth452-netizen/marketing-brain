// The read-only Brand Assistant adapter. Signals arrive as records in an agreed shape (brand ID,
// source record ID, observation date, evidence URL, dataset version, summary). Each record becomes
// one brand-shared market signal; importing the same record again updates it only if its dataset
// version changed, so re-runs never make duplicates. A record for any other brand is refused.
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { can, type Viewer } from "../access/viewer";
import { parseDay, todayIn } from "../dates";
import { db } from "../db";
import { fail, ok, type Result } from "../result";
import { recordAudit } from "./audit";

export const ORIGIN = "brand_assistant";
const SYSTEM_EMAIL = "brand-assistant@system.invalid";

export const assistantRecord = z.object({
  brandId: z.string().min(1),
  sourceRecordId: z.string().min(1).max(200),
  observedOn: z.string().refine((s) => parseDay(s) !== null, "observedOn must be YYYY-MM-DD"),
  evidenceUrl: z.url({ protocol: /^https?$/ }).max(2000),
  datasetVersion: z.string().min(1).max(100),
  summary: z.string().trim().min(5).max(5000),
  title: z.string().trim().min(3).max(140).optional(),
  channel: z.string().optional(),
  audience: z.string().trim().max(300).optional(),
});
export type AssistantRecord = z.infer<typeof assistantRecord>;

export type ImportReport = { created: number; updated: number; unchanged: number; rejected: { index: number; reason: string }[] };

async function systemUser() {
  return db.user.upsert({ where: { email: SYSTEM_EMAIL }, create: { email: SYSTEM_EMAIL, name: "Brand Assistant", disabledAt: new Date() }, update: {}, select: { id: true } });
}

/** Import a batch for one brand. `brandId` in each record must be this brand's slug or ID. */
export async function importAssistantRecords(brandSlug: string, records: unknown[]): Promise<ImportReport> {
  const brand = await db.brand.findUniqueOrThrow({ where: { slug: brandSlug }, include: { channels: { select: { id: true, slug: true }, orderBy: { sortOrder: "asc" } } } });
  const owner = await systemUser();
  const todayDay = todayIn(brand.timezone);
  const report: ImportReport = { created: 0, updated: 0, unchanged: 0, rejected: [] };
  const fallback = brand.channels.find((c) => c.slug === "seo") ?? brand.channels[0];
  for (const [index, raw] of records.entries()) {
    const p = assistantRecord.safeParse(raw);
    if (!p.success) {
      report.rejected.push({ index, reason: p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
      continue;
    }
    const r = p.data;
    if (r.brandId !== brand.slug && r.brandId !== brand.id) {
      report.rejected.push({ index, reason: "brandId is for a different brand" });
      continue;
    }
    const observedOn = parseDay(r.observedOn)!;
    if (observedOn > todayDay) {
      report.rejected.push({ index, reason: "observedOn is in the future" });
      continue;
    }
    const channel = (r.channel && brand.channels.find((c) => c.slug === r.channel)) || fallback;
    if (!channel) {
      report.rejected.push({ index, reason: "the brand has no channels" });
      continue;
    }
    const title = r.title ?? (r.summary.length > 120 ? `${r.summary.slice(0, 117)}…` : r.summary);
    const data: Prisma.UpdateUncheckedCreateInput = {
      brandId: brand.id, agencyId: null, channelId: channel.id, kind: "signal", scope: "brand_shared", title, body: r.summary, observedOn,
      sourceRef: `Brand Assistant, dataset ${r.datasetVersion}`, sourceUrl: r.evidenceUrl, audience: r.audience ?? null, datasetVersion: r.datasetVersion,
      ownerId: owner.id, origin: ORIGIN, externalId: r.sourceRecordId, sharedAt: new Date(),
    };
    const existing = await db.update.findUnique({ where: { brandId_origin_externalId: { brandId: brand.id, origin: ORIGIN, externalId: r.sourceRecordId } } });
    if (!existing) {
      try {
        await db.update.create({ data });
        report.created++;
      } catch {
        report.unchanged++; // created by a parallel run a moment ago
      }
    } else if (existing.datasetVersion !== r.datasetVersion || existing.body !== r.summary) {
      await db.update.update({ where: { id: existing.id }, data: { title, body: r.summary, observedOn, sourceRef: data.sourceRef, sourceUrl: r.evidenceUrl, datasetVersion: r.datasetVersion, audience: r.audience ?? null } });
      report.updated++;
    } else report.unchanged++;
  }
  await recordAudit({ brandId: brand.id, action: "brand_assistant.import", recordType: "Brand", recordId: brand.id, detail: { created: report.created, updated: report.updated, unchanged: report.unchanged, rejected: report.rejected.length } });
  return report;
}

/** Brand staff upload a file of records on the Data page. */
export async function importFile(v: Viewer, text: string): Promise<Result<ImportReport>> {
  if (!can(v, "manage_data")) return fail("Only the brand team can import Brand Assistant signals.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail("That file isn't valid JSON.");
  }
  const records = Array.isArray(parsed) ? parsed : Array.isArray((parsed as { records?: unknown[] })?.records) ? (parsed as { records: unknown[] }).records : null;
  if (!records) return fail("The file should hold a list of records, or { \"records\": [...] }.");
  if (records.length > 5000) return fail("Import at most 5,000 records at a time.");
  return ok(await importAssistantRecords(v.brandSlug, records));
}

/** How fresh the imported signals are. */
export async function assistantFreshness(v: Viewer) {
  const [latest, count] = await Promise.all([
    db.update.findFirst({ where: { brandId: v.brandId, origin: ORIGIN }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true, datasetVersion: true, observedOn: true } }),
    db.update.count({ where: { brandId: v.brandId, origin: ORIGIN } }),
  ]);
  const lastImport = await db.auditEvent.findFirst({ where: { brandId: v.brandId, action: "brand_assistant.import" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, detail: true } });
  return { count, lastImportAt: lastImport?.createdAt ?? null, lastReport: lastImport?.detail ?? null, datasetVersion: latest?.datasetVersion ?? null, newestObservation: latest?.observedOn ?? null };
}

/** Everything the feed has for a brand, or null when no feed is set up or it doesn't know the brand. */
async function readFeed(brandSlug: string): Promise<unknown[] | null> {
  const url = process.env.BRAND_ASSISTANT_URL;
  if (!url) return null;
  const res = await fetch(`${url.replace(/\/$/, "")}/brands/${encodeURIComponent(brandSlug)}/signals`, {
    headers: process.env.BRAND_ASSISTANT_TOKEN ? { Authorization: `Bearer ${process.env.BRAND_ASSISTANT_TOKEN}` } : {},
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Brand Assistant returned ${res.status}`);
  const body = (await res.json()) as { records?: unknown[] } | unknown[];
  return Array.isArray(body) ? body : (body.records ?? []);
}

/** For the daily job: bring in what's new. */
export async function pullFeed(brandSlug: string): Promise<ImportReport | null> {
  const records = await readFeed(brandSlug);
  return records && importAssistantRecords(brandSlug, records);
}

/** Read the feed without importing, to see that it answers. */
export async function checkFeed(brandSlug: string): Promise<number> {
  const records = await readFeed(brandSlug);
  if (!records) throw new Error("The feed doesn't know this brand yet.");
  return records.length;
}
