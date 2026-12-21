"use client";
// Charts. One quiet style everywhere: thin bars with rounded data-ends, hairline grids, a dashed line
// for targets, the channel colours from globals.css for identity (checked for colour-blind
// separation), a hover card on every mark, and the figures as a table under each chart.
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ReactNode } from "react";
import { formatValue, type Unit } from "@/lib/format";

export { formatValue };

/** The same values as the tokens in globals.css (SVG attributes can't read CSS variables everywhere). */
export const INK = { ink: "#1b1e22", muted: "#626973", faint: "#8d939b", line: "#ece8e0", surface: "#ffffff", accent: "#1d5a45", accentSoft: "#bed6c9" };
export const CHANNEL_COLOUR: Record<string, string> = { seo: "#2b6c9e", paid_search: "#a8650f", social: "#b03f69", crm: "#6650b0" };
const channelColour = (slug: string) => CHANNEL_COLOUR[slug] ?? "#6b7280";

const axis = { fontSize: 12, fill: INK.muted, fontFamily: "inherit" };

/** Round axis steps (1, 2, 2.5 or 5 times a power of ten) from zero to just above the largest value. */
export function niceTicks(max: number, count = 4): number[] {
  if (!(max > 0)) return [0, 1];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((x) => x >= raw)!;
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => Number((i * step).toFixed(6)));
}

function HoverCard({ title, rows }: { title: string; rows: { label: string; value: string; swatch?: string; dashed?: boolean }[] }) {
  return (
    <div className="chart-tip">
      <div className="chart-tip-title">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="chart-tip-row">
          {r.swatch && <span className={`chart-key${r.dashed ? " dashed" : ""}`} style={{ "--key": r.swatch } as React.CSSProperties} aria-hidden />}
          <span className="chart-tip-label">{r.label}</span>
          <span className="chart-tip-value">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; colour: string; dashed?: boolean; light?: boolean }[] }) {
  return (
    <ul className="chart-legend" aria-label="Key">
      {items.map((i) => (
        <li key={i.label}><span className={`chart-key${i.dashed ? " dashed" : ""}`} style={{ "--key": i.colour } as React.CSSProperties} aria-hidden />{i.label}</li>
      ))}
    </ul>
  );
}

export function FiguresTable({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <details className="chart-figures">
      <summary>Show the figures</summary>
      <table className="list compact">
        <caption className="sr-only">{caption}</caption>
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}

// ---------- monthly number against target ----------

export type TargetPoint = { label: string; target: number; observed: number | null; partial: boolean };

export function TargetChart({ points, unit, metric, height = 240 }: { points: TargetPoint[]; unit: Unit; metric: string; height?: number }) {
  const data = points.map((p) => ({ ...p, full: p.partial ? null : p.observed, part: p.partial ? p.observed : null }));
  const last = points[points.length - 1];
  const ticks = niceTicks(Math.max(0, ...points.map((p) => Math.max(p.target, p.observed ?? 0))));
  return (
    <figure className="chart">
      <Legend items={[{ label: "Actual", colour: INK.accent }, ...(points.some((p) => p.partial) ? [{ label: "Month so far", colour: INK.accentSoft }] : []), { label: "Target", colour: INK.muted, dashed: true }]} />
      <div style={{ height }} role="img" aria-label={`${metric} by month against target. Latest: ${last ? formatValue(last.observed, unit) : "none"} against ${last ? formatValue(last.target, unit) : "no target"}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke={INK.line} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: INK.line }} tick={axis} />
            <YAxis tickLine={false} axisLine={false} tick={axis} width={56} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(n: number) => formatValue(n, unit, true)} />
            <Tooltip
              cursor={{ fill: "rgba(27,30,34,0.04)" }}
              content={({ active, payload }) => {
                const p = active && payload?.[0]?.payload as (TargetPoint | undefined);
                if (!p) return null;
                const share = p.observed !== null && p.target ? Math.round((p.observed / p.target) * 100) : null;
                return (
                  <HoverCard
                    title={p.label}
                    rows={[
                      { label: p.partial ? "So far" : "Actual", value: formatValue(p.observed, unit), swatch: p.partial ? INK.accentSoft : INK.accent },
                      { label: "Target", value: formatValue(p.target, unit), swatch: INK.muted, dashed: true },
                      ...(share !== null ? [{ label: "Of target", value: `${share}%` }] : []),
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="full" stackId="m" fill={INK.accent} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            <Bar dataKey="part" stackId="m" fill={INK.accentSoft} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            <Line type="step" dataKey="target" stroke={INK.muted} strokeWidth={1.5} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <FiguresTable
        caption={`${metric} by month`}
        head={["Month", "Actual", "Target", "Of target"]}
        rows={points.map((p) => [p.label + (p.partial ? " (so far)" : ""), formatValue(p.observed, unit), formatValue(p.target, unit), p.observed !== null && p.target ? `${Math.round((p.observed / p.target) * 100)}%` : "–"])}
      />
    </figure>
  );
}

// ---------- updates per week, by channel ----------

export type WeekRow = { label: string; total: number } & Record<string, number | string>;

export function WeeklyChart({ weeks, channels, height = 220 }: { weeks: WeekRow[]; channels: { slug: string; name: string }[]; height?: number }) {
  const total = weeks.reduce((n, w) => n + w.total, 0);
  return (
    <figure className="chart">
      <Legend items={channels.map((c) => ({ label: c.name, colour: channelColour(c.slug) }))} />
      <div style={{ height }} role="img" aria-label={`Updates shared each week by channel: ${total} in ${weeks.length} weeks.`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weeks} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%">
            <CartesianGrid vertical={false} stroke={INK.line} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: INK.line }} tick={axis} interval="preserveStartEnd" minTickGap={18} />
            <YAxis tickLine={false} axisLine={false} tick={axis} width={28} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: "rgba(27,30,34,0.04)" }}
              content={({ active, payload }) => {
                const w = active && payload?.[0]?.payload as (WeekRow | undefined);
                if (!w) return null;
                return (
                  <HoverCard
                    title={`Week of ${w.label}`}
                    rows={[...channels.filter((c) => Number(w[c.slug]) > 0).map((c) => ({ label: c.name, value: String(w[c.slug]), swatch: channelColour(c.slug) })), { label: "All channels", value: String(w.total) }]}
                  />
                );
              }}
            />
            {channels.map((c) => (
              <Bar key={c.slug} dataKey={c.slug} name={c.name} stackId="w" fill={channelColour(c.slug)} stroke={INK.surface} strokeWidth={2} maxBarSize={22} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <FiguresTable
        caption="Updates shared each week, by channel"
        head={["Week of", ...channels.map((c) => c.name), "All"]}
        rows={weeks.map((w) => [w.label, ...channels.map((c) => String(w[c.slug] ?? 0)), String(w.total)])}
      />
    </figure>
  );
}

// ---------- a launch's daily figures, before and after ----------

export type DayPoint = { day: string; label: string; value: number; after: boolean };

export function LaunchTrend({ points, metric, releasedLabel, height = 260 }: { points: DayPoint[]; metric: string; releasedLabel: string | null; height?: number }) {
  const data = points.map((p) => ({ ...p, before: p.after ? null : p.value, afterValue: p.after ? p.value : null }));
  const firstAfter = points.find((p) => p.after);
  const ticks = niceTicks(Math.max(0, ...points.map((p) => p.value)));
  return (
    <figure className="chart">
      <Legend items={[{ label: "Before release", colour: "#9aa3ad" }, { label: "After release", colour: INK.accent }, ...(releasedLabel ? [{ label: "Released", colour: INK.muted, dashed: true }] : [])]} />
      <div style={{ height }} role="img" aria-label={`Daily ${metric}${releasedLabel ? `, released ${releasedLabel}` : ""}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 18, right: 8, bottom: 0, left: 0 }} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke={INK.line} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: INK.line }} tick={axis} interval="preserveStartEnd" minTickGap={28} />
            <YAxis tickLine={false} axisLine={false} tick={axis} width={44} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(n: number) => formatValue(n, "count", true)} />
            <Tooltip
              cursor={{ fill: "rgba(27,30,34,0.04)" }}
              content={({ active, payload }) => {
                const p = active && payload?.[0]?.payload as (DayPoint | undefined);
                if (!p) return null;
                return <HoverCard title={p.label} rows={[{ label: metric, value: p.value.toLocaleString("en-AU"), swatch: p.after ? INK.accent : "#9aa3ad" }, { label: "Period", value: p.after ? "After release" : "Before release" }]} />;
              }}
            />
            {firstAfter && <ReferenceLine x={firstAfter.label} stroke={INK.muted} strokeWidth={1.5} strokeDasharray="6 4" label={{ value: "Released", position: "top", fill: INK.muted, fontSize: 12 }} />}
            <Bar dataKey="before" stackId="d" fill="#9aa3ad" radius={[3, 3, 0, 0]} maxBarSize={14} isAnimationActive={false} />
            <Bar dataKey="afterValue" stackId="d" fill={INK.accent} radius={[3, 3, 0, 0]} maxBarSize={14} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <FiguresTable caption={`Daily ${metric}`} head={["Day", metric, "Period"]} rows={points.map((p) => [p.label, p.value.toLocaleString("en-AU"), p.after ? "After" : "Before"])} />
    </figure>
  );
}

// ---------- monthly costs, planned against actual ----------

export type CostPoint = { label: string; planned: number; actual: number; fee: number };

export function CostChart({ points, height = 230 }: { points: CostPoint[]; height?: number }) {
  const ticks = niceTicks(Math.max(0, ...points.map((p) => Math.max(p.actual + p.fee, p.planned))));
  return (
    <figure className="chart">
      <Legend items={[{ label: "Actual media", colour: INK.accent }, { label: "Agency fees", colour: "#57408a" }, { label: "Planned media", colour: INK.muted, dashed: true }]} />
      <div style={{ height }} role="img" aria-label="Monthly media spend against plan, with agency fees.">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="30%">
            <CartesianGrid vertical={false} stroke={INK.line} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: INK.line }} tick={axis} />
            <YAxis tickLine={false} axisLine={false} tick={axis} width={56} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} tickFormatter={(n: number) => formatValue(n, "money", true)} />
            <Tooltip
              cursor={{ fill: "rgba(27,30,34,0.04)" }}
              content={({ active, payload }) => {
                const p = active && payload?.[0]?.payload as (CostPoint | undefined);
                if (!p) return null;
                const v = p.actual - p.planned;
                return (
                  <HoverCard
                    title={p.label}
                    rows={[
                      { label: "Actual media", value: formatValue(p.actual, "money"), swatch: INK.accent },
                      { label: "Planned media", value: formatValue(p.planned, "money"), swatch: INK.muted, dashed: true },
                      { label: v > 0 ? "Over plan" : "Under plan", value: formatValue(Math.abs(v), "money") },
                      { label: "Agency fees", value: formatValue(p.fee, "money"), swatch: "#57408a" },
                    ]}
                  />
                );
              }}
            />
            <Bar dataKey="actual" stackId="c" fill={INK.accent} stroke={INK.surface} strokeWidth={2} maxBarSize={24} isAnimationActive={false} />
            <Bar dataKey="fee" stackId="c" fill="#57408a" stroke={INK.surface} strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            <Line type="step" dataKey="planned" stroke={INK.muted} strokeWidth={1.5} strokeDasharray="6 4" dot={false} activeDot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <FiguresTable
        caption="Monthly costs"
        head={["Month", "Planned media", "Actual media", "Agency fees", "Total"]}
        rows={points.map((p) => [p.label, formatValue(p.planned, "money"), formatValue(p.actual, "money"), formatValue(p.fee, "money"), formatValue(p.actual + p.fee, "money")])}
      />
    </figure>
  );
}
