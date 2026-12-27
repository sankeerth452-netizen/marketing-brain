// Reading daily figures from a file someone exported by hand from Search Console or Google Analytics.
// It's the free way in: no Google setup needed. Columns are found by their names, so the usual exports
// work as they come: Search Console's "Dates" file, or an Analytics report with a date column.
import type { MetricRow } from "./google";

export type FigureFile = { rows: MetricRow[]; hasPages: boolean; skipped: number };

const COLUMN: [RegExp, string][] = [
  [/^(date|day)s?$/i, "day"],
  [/^(top )?(landing )?(page|url)s?( path)?( \+ query string)?$|^page path.*$|^landing page.*$/i, "page"],
  [/^(url )?clicks$/i, "clicks"],
  [/^impressions$/i, "impressions"],
  [/^sessions$/i, "sessions"],
  [/^(key events|conversions|purchases|ecommerce purchases|transactions)$/i, "conversions"],
];

/** One line of a comma- or tab-separated file, with quoted fields. */
function cells(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

/** 2026-12-01 or 20261201; anything else (12/01/2026 could be two different days) is refused. */
function dayOf(s: string): string | null {
  const m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})$/);
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day ? day : null;
}

export const pathOf = (s: string) => {
  try {
    return new URL(s).pathname || "/";
  } catch {
    const p = s.split(/[?#]/)[0].trim();
    return p.startsWith("/") ? p : `/${p}`;
  }
};

/** `page` is what the figures are for when the file has no page column. Throws a message fit to show. */
export function readFigures(text: string, page?: string): FigureFile {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  const sep = (lines[0] ?? "").includes("\t") ? "\t" : ",";
  // Analytics puts a few title lines above the table, so look for the line that names a date column.
  const headAt = lines.slice(0, 20).findIndex((l) => cells(l, sep).some((c) => /^(date|day)s?$/i.test(c)));
  if (headAt < 0) throw new Error("This file has no Date column. In Search Console, open the download and choose the file called Dates. In Google Analytics, add Date to the report before exporting.");
  const head = cells(lines[headAt], sep).map((h) => COLUMN.find(([re]) => re.test(h))?.[1] ?? null);
  const metrics = head.filter((h) => h && h !== "day" && h !== "page");
  if (!metrics.length) throw new Error("This file has no figures we can use. It needs at least one of: Clicks, Impressions, Sessions, Key events.");
  const hasPages = head.includes("page");
  if (!hasPages && !page?.trim()) throw new Error("This file doesn't say which page it's for. Enter the page the figures belong to, like /collections/linen.");

  const sums = new Map<string, MetricRow>();
  let skipped = 0;
  for (const line of lines.slice(headAt + 1)) {
    const c = cells(line, sep);
    const day = dayOf(c[head.indexOf("day")] ?? "");
    if (!day) {
      skipped++; // totals rows and blank dates
      continue;
    }
    const where = hasPages ? pathOf(c[head.indexOf("page")] || "/") : pathOf(page!);
    head.forEach((metric, i) => {
      if (!metric || metric === "day" || metric === "page") return;
      const value = Number((c[i] ?? "").replace(/[,\s]/g, ""));
      if (!Number.isFinite(value) || value < 0) return;
      const k = `${day}|${where}|${metric}`;
      const had = sums.get(k);
      if (had) had.value += value;
      else sums.set(k, { day, page: where.slice(0, 500), metric, value });
    });
  }
  if (!sums.size) throw new Error("No dated rows were found. Dates should look like 2026-12-01.");
  return { rows: [...sums.values()], hasPages, skipped };
}
