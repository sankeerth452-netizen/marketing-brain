// The launch's daily figures, before and after release, as an interactive chart.
import { LaunchTrend } from "@/components/charts";

const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-AU", { timeZone: "UTC", day: "numeric", month: "short" });

export function LaunchChart({ series, releasedOn, label }: { series: { day: string; value: number }[]; releasedOn: string; label: string }) {
  if (series.length < 2) return null;
  const points = series.map((s) => ({ day: s.day, label: short(s.day), value: Math.round(s.value), after: s.day >= releasedOn }));
  return <LaunchTrend points={points} metric={label} releasedLabel={short(releasedOn)} />;
}
