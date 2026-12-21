// Number formatting shared by server pages and client charts.
export type Unit = "money" | "count" | "percent";
export function formatValue(n: number | null | undefined, unit: Unit, compact = false): string {
  if (n === null || n === undefined) return "–";
  if (unit === "percent") return `${n.toLocaleString("en-AU", { maximumFractionDigits: 1 })}%`;
  if (unit === "money") {
    if (compact && Math.abs(n) >= 1000) return `A$${(n / 1000).toLocaleString("en-AU", { maximumFractionDigits: n >= 100_000 ? 0 : 1 })}k`;
    return `A$${Math.round(n).toLocaleString("en-AU")}`;
  }
  return compact && Math.abs(n) >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString("en-AU");
}
