// Date-only values (observedOn, startsOn) are stored as midnight UTC of that calendar day.

/** Today's calendar date in a time zone, as midnight UTC. */
export function todayIn(timeZone: string, now = new Date()): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return new Date(`${ymd}T00:00:00Z`);
}

/** "2026-03-14" → Date at midnight UTC, or null if it is not a real date. */
export function parseDay(ymd: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const d = new Date(`${ymd}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== ymd ? null : d;
}

export const toDay = (d: Date) => d.toISOString().slice(0, 10);

export const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86_400_000);

/** "14 Mar" (with the year when it is not this year). */
export function formatDay(d: Date, today = new Date()): string {
  const sameYear = d.getUTCFullYear() === today.getUTCFullYear();
  return d.toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/** "today", "yesterday", "5 days ago", "3 weeks ago". */
export function ago(d: Date, today: Date): string {
  const n = daysBetween(d, today);
  if (n < 0) {
    const ahead = -n;
    if (ahead === 1) return "tomorrow";
    if (ahead < 14) return `in ${ahead} days`;
    if (ahead < 60) return `in ${Math.round(ahead / 7)} weeks`;
    return `in ${Math.round(ahead / 30)} months`;
  }
  if (n === 0) return "today";
  if (n === 1) return "yesterday";
  if (n < 14) return `${n} days ago`;
  if (n < 60) return `${Math.round(n / 7)} weeks ago`;
  return `${Math.round(n / 30)} months ago`;
}

// ---------- months (stored as the first day of the month, midnight UTC) ----------

/** "2026-11" → 1 Nov 2026, or null if it is not a real month. */
export function parseMonth(ym: string | null | undefined): Date | null {
  if (!ym || !/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return null;
  return new Date(`${ym}-01T00:00:00Z`);
}

export const toMonth = (d: Date) => d.toISOString().slice(0, 7);

export const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

/** The last day of the month that `d` falls in. */
export const monthEnd = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));

export const shiftMonth = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));

/** "November 2026". */
export const formatMonth = (d: Date) => d.toLocaleDateString("en-AU", { timeZone: "UTC", month: "long", year: "numeric" });
