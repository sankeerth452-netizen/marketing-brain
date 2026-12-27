// Analytics sources, syncs and launch monitoring.
// A sync replaces the figures for the days it covers, inside one locked transaction, so rerunning a
// failed or overlapping sync never doubles anything. Each source records when it last worked, the
// last day it has data for, and any error. Launch monitoring compares equal windows before and after
// the release date and says plainly when a comparison can't be trusted.
import type { AnalyticsSource, Launch, SourceKind } from "@prisma/client";
import { z } from "zod";
import { can, type Viewer } from "../access/viewer";
import { readFigures } from "../analytics/files";
import { fetchGa4, fetchSearchConsole, METRIC_DEFINITIONS, sampleRows, serviceAccount, type MetricRow } from "../analytics/google";
import { daysBetween, parseDay, formatDay, toDay, todayIn } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { addDays, parseInput, today } from "./shared";

export const SOURCE_LABEL: Record<SourceKind, string> = { ga4: "Google Analytics 4", search_console: "Google Search Console", sample: "Sample figures (illustrative)" };
export { METRIC_DEFINITIONS };
const METRIC_SOURCE: Record<string, SourceKind[]> = { sessions: ["ga4", "sample"], conversions: ["ga4", "sample"], clicks: ["search_console", "sample"], impressions: ["search_console", "sample"] };
/** The most recent days can still change in Google's reports. */
export const SETTLING_DAYS = 2;
const FIRST_SYNC_DAYS = 400; // Google keeps about 16 months
const RESYNC_DAYS = 3;
/** The property of a source whose figures came from files, so there is nothing to refresh. */
export const UPLOADED = "Uploaded files";

export async function listSources(v: Viewer) {
  const rows = await db.analyticsSource.findMany({ where: { brandId: v.brandId }, include: { runs: { orderBy: { startedAt: "desc" }, take: 5 }, notes: { orderBy: { day: "desc" } } }, orderBy: { createdAt: "asc" } });
  return Promise.all(rows.map(async (s) => ({ ...s, gaps: s.dataThrough ? await missingDays(s.id, addDays(s.dataThrough, -29), s.dataThrough) : [] })));
}

const sourceInput = z.object({
  kind: z.enum(["ga4", "search_console", "sample"], { error: "Choose a source." }),
  property: z.string().trim().min(1, "Enter the GA4 property ID or the Search Console site.").max(300),
});

/** Connect a source (brand staff). The same property can't be added twice. */
export async function addSource(v: Viewer, raw: unknown): Promise<Result<{ id: string }>> {
  if (!can(v, "manage_data")) return fail("Only the brand team can connect data sources.");
  const p = parseInput(sourceInput, raw);
  if (!p.ok) return fail(p.error);
  if (p.data.kind === "ga4" && !/^\d{4,}$/.test(p.data.property)) return fail("A GA4 property ID is a number, like 312345678.");
  if (p.data.kind === "search_console" && !/^(https?:\/\/|sc-domain:)/.test(p.data.property)) return fail("Enter the site as Search Console shows it, like https://www.example.com/ or sc-domain:example.com.");
  const s = await db.analyticsSource.upsert({
    where: { brandId_kind_property: { brandId: v.brandId, kind: p.data.kind, property: p.data.property } },
    create: { brandId: v.brandId, kind: p.data.kind, property: p.data.property, timezone: v.brandTimezone },
    update: {},
    select: { id: true },
  });
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: "analytics.source_added", recordType: "AnalyticsSource", recordId: s.id });
  return ok(s);
}

export async function addTrackingNote(v: Viewer, sourceId: string, raw: { day?: string; note?: string }): Promise<Result> {
  if (!can(v, "manage_data")) return fail("Only the brand team can add tracking notes.");
  const s = await db.analyticsSource.findFirst({ where: { id: sourceId, brandId: v.brandId } });
  if (!s) return missing();
  const day = raw.day ? parseDay(raw.day) : null;
  if (!day) return fail("Enter the date of the tracking change.");
  if (!raw.note || raw.note.trim().length < 5) return fail("Describe the tracking change.");
  await db.trackingNote.create({ data: { sourceId, day, note: raw.note.trim().slice(0, 500) } });
  return ok(undefined);
}

/** Sample pages, built from the brand's launches so the demo shows real-looking comparisons. */
async function sampleFor(brandId: string, from: string, to: string): Promise<MetricRow[]> {
  const launches = await db.launch.findMany({ where: { brandId }, select: { targets: true, releasedOn: true, comparison: true, outcome: { select: { result: true } } } });
  // Each page moves the way its recorded result says, so the demo's charts and write-ups agree.
  const LIFT = { gain: 0.14, flat: 0, decline: -0.09, inconclusive: 0.03 } as const;
  const pages = new Map<string, { page: string; base: number; startsOn?: string; liftFrom?: string; lift?: number }>([
    ["/", { page: "/", base: 900 }],
    ["/collections/linen", { page: "/collections/linen", base: 240 }],
  ]);
  for (const l of launches) {
    for (const t of l.targets.filter((x) => x.startsWith("/"))) {
      if (l.comparison === "new_page" && l.releasedOn) pages.set(t, { page: t, base: t.includes("care") ? 5 : 70, startsOn: toDay(l.releasedOn) });
      else pages.set(t, { page: t, base: 180, ...(l.releasedOn ? { liftFrom: toDay(l.releasedOn), lift: LIFT[l.outcome?.result ?? "gain"] } : {}) });
    }
  }
  return sampleRows([...pages.values()], from, to);
}

async function fetchRows(s: AnalyticsSource, from: string, to: string): Promise<MetricRow[]> {
  if (s.kind === "sample") return sampleFor(s.brandId, from, to);
  if (s.kind === "ga4") return fetchGa4(s.property, from, to);
  return fetchSearchConsole(s.property, from, to);
}

/**
 * Sync one source. With no range: from a few days before the last day it has data for (late data
 * gets corrected), or about 13 months on the first run, up to yesterday. Safe to rerun.
 */
export async function syncSource(sourceId: string, range?: { from: Date; to: Date }, fetcher: typeof fetchRows = fetchRows): Promise<{ ok: boolean; rows: number; error?: string }> {
  const s = await db.analyticsSource.findUniqueOrThrow({ where: { id: sourceId } });
  if (s.property === UPLOADED) return { ok: true, rows: 0 };
  const yesterday = addDays(todayIn(s.timezone), -1);
  const from = range?.from ?? (s.dataThrough ? addDays(s.dataThrough, -RESYNC_DAYS) : addDays(yesterday, -FIRST_SYNC_DAYS));
  const to = range?.to ?? yesterday;
  if (from > to) return { ok: true, rows: 0 };
  const run = await db.syncRun.create({ data: { sourceId, fromDay: from, toDay: to } });
  try {
    const rows = (await fetcher(s, toDay(from), toDay(to))).filter((r) => r.day >= toDay(from) && r.day <= toDay(to) && Number.isFinite(r.value));
    await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${sourceId}))`;
        await tx.metricDaily.deleteMany({ where: { sourceId, day: { gte: from, lte: to } } });
        for (let i = 0; i < rows.length; i += 5000) {
          await tx.metricDaily.createMany({ data: rows.slice(i, i + 5000).map((r) => ({ sourceId, day: new Date(`${r.day}T00:00:00Z`), page: r.page.slice(0, 500), metric: r.metric, value: r.value })), skipDuplicates: true });
        }
        const last = await tx.metricDaily.aggregate({ where: { sourceId }, _max: { day: true } });
        await tx.analyticsSource.update({ where: { id: sourceId }, data: { status: "ok", lastSuccessAt: new Date(), dataThrough: last._max.day, lastError: null } });
        await tx.syncRun.update({ where: { id: run.id }, data: { status: "ok", finishedAt: new Date(), rows: rows.length } });
      },
      { timeout: 120_000 },
    );
    return { ok: true, rows: rows.length };
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 500) : "Unknown error";
    await db.syncRun.update({ where: { id: run.id }, data: { status: "failed", finishedAt: new Date(), error } });
    await db.analyticsSource.update({ where: { id: sourceId }, data: { status: "failed", lastError: error } });
    return { ok: false, rows: 0, error };
  }
}

/** Brand staff can sync now instead of waiting for the nightly job. */
export async function syncNow(v: Viewer, sourceId: string): Promise<Result<{ rows: number }>> {
  if (!can(v, "manage_data")) return fail("Only the brand team can sync data.");
  const s = await db.analyticsSource.findFirst({ where: { id: sourceId, brandId: v.brandId } });
  if (!s) return missing();
  if (s.property === UPLOADED) return fail("These figures came from a file. Upload a newer file to bring them up to date.");
  if (s.kind !== "sample" && !serviceAccount()) return fail("Google access isn't set up yet. Ask whoever runs the app to add the Google service account.");
  const r = await syncSource(sourceId);
  return r.ok ? ok({ rows: r.rows }) : fail(`The sync didn't finish: ${r.error}`);
}

/**
 * Bring in figures from an exported file. Each day, page and figure in the file replaces what was
 * there, so uploading the same or an overlapping file again never doubles anything.
 */
export async function importFigures(v: Viewer, text: string, page?: string): Promise<Result<{ figures: number; days: number; from: string; to: string; skipped: number }>> {
  if (!can(v, "manage_data")) return fail("Only the brand team can upload figures.");
  if (!text.trim()) return fail("Choose a file to upload (up to 5 MB).");
  let file;
  try {
    file = readFigures(text, page);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "That file couldn't be read.");
  }
  const t = toDay(today(v));
  const rows = file.rows.filter((r) => r.day <= t);
  if (!rows.length) return fail("Every date in this file is in the future.");
  if (rows.length > 200_000) return fail("That file is too big. Export a shorter period, or fewer pages.");
  const byKind = new Map<"ga4" | "search_console", MetricRow[]>();
  for (const r of rows) {
    const kind = r.metric === "clicks" || r.metric === "impressions" ? "search_console" : "ga4";
    byKind.set(kind, [...(byKind.get(kind) ?? []), r]);
  }
  const days = [...new Set(rows.map((r) => r.day))].sort();
  for (const [kind, mine] of byKind) {
    const s = await db.analyticsSource.upsert({
      where: { brandId_kind_property: { brandId: v.brandId, kind, property: UPLOADED } },
      create: { brandId: v.brandId, kind, property: UPLOADED, timezone: v.brandTimezone },
      update: {},
      select: { id: true },
    });
    const dates = [...new Set(mine.map((r) => r.day))].sort();
    await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${s.id}))`;
        await tx.metricDaily.deleteMany({
          where: { sourceId: s.id, day: { gte: new Date(`${dates[0]}T00:00:00Z`), lte: new Date(`${dates.at(-1)}T00:00:00Z`) }, page: { in: [...new Set(mine.map((r) => r.page))] }, metric: { in: [...new Set(mine.map((r) => r.metric))] } },
        });
        for (let i = 0; i < mine.length; i += 5000) {
          await tx.metricDaily.createMany({ data: mine.slice(i, i + 5000).map((r) => ({ sourceId: s.id, day: new Date(`${r.day}T00:00:00Z`), page: r.page, metric: r.metric, value: r.value })), skipDuplicates: true });
        }
        const last = await tx.metricDaily.aggregate({ where: { sourceId: s.id }, _max: { day: true } });
        await tx.analyticsSource.update({ where: { id: s.id }, data: { status: "ok", lastSuccessAt: new Date(), dataThrough: last._max.day, lastError: null } });
        await tx.syncRun.create({ data: { sourceId: s.id, fromDay: new Date(`${dates[0]}T00:00:00Z`), toDay: new Date(`${dates.at(-1)}T00:00:00Z`), status: "ok", finishedAt: new Date(), rows: mine.length } });
      },
      { timeout: 60_000 },
    );
    await recordAudit({ brandId: v.brandId, userId: v.userId, action: "analytics.figures_uploaded", recordType: "AnalyticsSource", recordId: s.id, detail: { rows: mine.length, from: dates[0], to: dates.at(-1)! } });
  }
  return ok({ figures: rows.length, days: days.length, from: days[0], to: days.at(-1)!, skipped: file.skipped });
}

/** Days in a range that have no figures at all. */
export async function missingDays(sourceId: string, from: Date, to: Date): Promise<string[]> {
  const have = await db.metricDaily.groupBy({ by: ["day"], where: { sourceId, day: { gte: from, lte: to } } });
  const set = new Set(have.map((h) => toDay(h.day)));
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (!set.has(toDay(d))) out.push(toDay(d));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Launch monitoring
// ---------------------------------------------------------------------------------------------

export type Flag = { kind: "volume" | "overlap" | "incomplete" | "settling" | "gaps" | "tracking" | "zero_baseline" | "no_data" | "not_released" | "short"; text: string };

export type LaunchReport = {
  metric: string;
  definition: string;
  source: string | null;
  dataThrough: string | null;
  pages: string[];
  baseline: { from: string; to: string; total: number; perDay: number } | null;
  current: { from: string; to: string; total: number; perDay: number; days: number } | null;
  change: { absolute: number; percent: number | null; intended: boolean | null } | null;
  newPage: boolean;
  flags: Flag[];
};

const MIN_VOLUME: Record<string, number> = { sessions: 200, clicks: 100, impressions: 1000, conversions: 30 };

/** The source to read a launch's figures from: a real one that covers these pages, before the sample. */
async function sourceFor(brandId: string, metric: string, pages: string[]) {
  const sources = await db.analyticsSource.findMany({ where: { brandId, kind: { in: METRIC_SOURCE[metric] ?? [] }, dataThrough: { not: null } }, orderBy: { createdAt: "asc" } });
  const rank = (s: AnalyticsSource) => (s.kind === "sample" ? 2 : s.property === UPLOADED ? 1 : 0);
  sources.sort((a, b) => rank(a) - rank(b));
  for (const s of sources) {
    const covered = await db.metricDaily.findFirst({ where: { sourceId: s.id, metric, OR: pages.flatMap((p) => [{ page: p }, { page: { startsWith: p.endsWith("/") ? p : `${p}/` } }]) }, select: { id: true } });
    if (covered) return s;
  }
  return sources[0] ?? null;
}

const pageMatches = (page: string, targets: string[]) => targets.some((t) => page === t || page.startsWith(t.endsWith("/") ? t : `${t}/`) || page === `${t}/`);

async function sum(sourceId: string, metric: string, pages: string[], from: Date, to: Date) {
  if (to < from) return 0;
  const rows = await db.metricDaily.groupBy({ by: ["page"], where: { sourceId, metric, day: { gte: from, lte: to } }, _sum: { value: true } });
  return rows.filter((r) => pageMatches(r.page, pages)).reduce((n, r) => n + (r._sum.value ?? 0), 0);
}

/** Before and after for one launch, with every reason the comparison might mislead. */
export async function launchReport(v: Viewer, launch: Pick<Launch, "id" | "targets" | "metric" | "direction" | "comparison" | "releasedOn" | "reviewOn">): Promise<LaunchReport> {
  const pages = launch.targets.filter((t) => t.startsWith("/"));
  const base: LaunchReport = { metric: launch.metric, definition: METRIC_DEFINITIONS[launch.metric] ?? "", source: null, dataThrough: null, pages, baseline: null, current: null, change: null, newPage: launch.comparison === "new_page", flags: [] };
  if (!launch.releasedOn) return { ...base, flags: [{ kind: "not_released", text: "Not released yet. Figures start from the release date." }] };
  if (!pages.length) return { ...base, flags: [{ kind: "no_data", text: "This change isn't on a web page, so there are no site figures to compare. Record the result by hand." }] };
  const src = await sourceFor(v.brandId, launch.metric, pages);
  if (!src) return { ...base, flags: [{ kind: "no_data", text: "No data source for this figure yet. Connect one on the Data page." }] };
  const t = today(v);
  const released = launch.releasedOn;
  const lastFull = src.dataThrough! < addDays(t, -1) ? src.dataThrough! : addDays(t, -1);
  const currentTo = launch.reviewOn && launch.reviewOn < lastFull ? launch.reviewOn : lastFull;
  const days = daysBetween(released, currentTo) + 1;
  const out: LaunchReport = { ...base, source: src.property === UPLOADED ? `${SOURCE_LABEL[src.kind]}, from an uploaded file` : SOURCE_LABEL[src.kind], dataThrough: toDay(src.dataThrough!) };
  if (days < 1) return { ...out, flags: [{ kind: "short", text: "Released too recently: there are no full days of figures yet." }] };
  const window = Math.min(days, 28);
  const baselineFrom = addDays(released, -window);
  const baselineTo = addDays(released, -1);
  const currentFrom = addDays(currentTo, -(window - 1));
  const [b, c] = await Promise.all([sum(src.id, launch.metric, pages, baselineFrom, baselineTo), sum(src.id, launch.metric, pages, currentFrom, currentTo)]);
  out.baseline = { from: toDay(baselineFrom), to: toDay(baselineTo), total: b, perDay: b / window };
  out.current = { from: toDay(currentFrom), to: toDay(currentTo), total: c, perDay: c / window, days: window };
  const percent = b > 0 ? ((c - b) / b) * 100 : null;
  out.change = { absolute: c - b, percent, intended: c === b ? null : (c > b) === (launch.direction === "up") };

  if (out.newPage) out.flags.push({ kind: "zero_baseline", text: "A new page has no 'before' figure, so this shows its figures since release rather than a change." });
  else if (b === 0) out.flags.push({ kind: "zero_baseline", text: "There were no figures before release, so a percentage change can't be worked out." });
  if (b + c < (MIN_VOLUME[launch.metric] ?? 100)) out.flags.push({ kind: "volume", text: `Too few ${launch.metric} (${Math.round(b + c)} in both windows) to tell a real change from normal ups and downs.` });
  if (window < 14) out.flags.push({ kind: "short", text: `Only ${window} day${window === 1 ? "" : "s"} since release. Wait for at least two weeks before drawing conclusions.` });
  if (launch.reviewOn && currentTo < launch.reviewOn) out.flags.push({ kind: "incomplete", text: `The review window runs to ${formatDay(launch.reviewOn, t)}; figures so far cover up to ${formatDay(currentTo, t)}.` });
  if (daysBetween(currentTo, t) <= SETTLING_DAYS) out.flags.push({ kind: "settling", text: `The last ${SETTLING_DAYS} days can still change in Google's reports.` });
  const gaps = await missingDays(src.id, out.newPage ? currentFrom : baselineFrom, currentTo);
  if (gaps.length) out.flags.push({ kind: "gaps", text: `${gaps.length} day${gaps.length === 1 ? "" : "s"} with no figures (${gaps.slice(0, 3).map((g) => formatDay(new Date(`${g}T00:00:00Z`), t)).join(", ")}${gaps.length > 3 ? "…" : ""}).` });
  const notes = await db.trackingNote.findMany({ where: { sourceId: src.id, day: { gte: baselineFrom, lte: currentTo } } });
  for (const n of notes) out.flags.push({ kind: "tracking", text: `Tracking changed on ${formatDay(n.day, t)}: ${n.note}` });
  const others = await db.launch.findMany({ where: { brandId: v.brandId, id: { not: launch.id }, releasedOn: { gte: baselineFrom, lte: currentTo } }, select: { title: true, targets: true, releasedOn: true } });
  for (const o of others.filter((o) => o.targets.some((x) => pageMatches(x, pages) || pages.some((p) => pageMatches(p, [x]))))) {
    out.flags.push({ kind: "overlap", text: `"${o.title}" changed the same pages on ${formatDay(o.releasedOn!, t)}, so the two effects can't be separated.` });
  }
  return out;
}

/** Daily figures for a chart: before and after release, matching pages only. */
export async function launchSeries(v: Viewer, launch: Pick<Launch, "targets" | "metric" | "releasedOn">, days = 56) {
  const pages = launch.targets.filter((t) => t.startsWith("/"));
  if (!launch.releasedOn || !pages.length) return [];
  const src = await sourceFor(v.brandId, launch.metric, pages);
  if (!src) return [];
  const from = addDays(launch.releasedOn, -Math.floor(days / 2));
  const rows = await db.metricDaily.findMany({ where: { sourceId: src.id, metric: launch.metric, day: { gte: from, lte: src.dataThrough! } }, select: { day: true, page: true, value: true } });
  const byDay = new Map<string, number>();
  for (const r of rows) if (pageMatches(r.page, pages)) byDay.set(toDay(r.day), (byDay.get(toDay(r.day)) ?? 0) + r.value);
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, value]) => ({ day, value }));
}
