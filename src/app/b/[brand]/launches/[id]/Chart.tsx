// A small before-and-after bar chart drawn as plain SVG.
export function LaunchChart({ series, releasedOn, label, first, last }: { series: { day: string; value: number }[]; releasedOn: string; label: string; first: string; last: string }) {
  if (series.length < 2) return null;
  const W = 720;
  const H = 160;
  const pad = 24;
  const max = Math.max(...series.map((s) => s.value), 1);
  const bw = (W - pad * 2) / series.length;
  const releaseIndex = series.findIndex((s) => s.day >= releasedOn);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H + 24}`} role="img" aria-label={`${label} per day, before and after release`}>
      {series.map((s, i) => {
        const h = (s.value / max) * (H - pad);
        return <rect key={s.day} x={pad + i * bw + 1} y={H - h} width={Math.max(bw - 2, 1)} height={h} fill={s.day >= releasedOn ? "var(--accent)" : "var(--line-strong)"} rx={1}><title>{`${s.day}: ${Math.round(s.value)}`}</title></rect>;
      })}
      {releaseIndex >= 0 && <line x1={pad + releaseIndex * bw} x2={pad + releaseIndex * bw} y1={8} y2={H} stroke="var(--ink)" strokeDasharray="3 3" />}
      {releaseIndex >= 0 && <text x={pad + releaseIndex * bw + 4} y={16} fontSize={11} fill="var(--muted)">Released</text>}
      <text x={pad} y={H + 16} fontSize={11} fill="var(--muted)">{first}</text>
      <text x={W - pad} y={H + 16} fontSize={11} fill="var(--muted)" textAnchor="end">{last}</text>
      <text x={pad} y={16} fontSize={11} fill="var(--muted)">Most in a day: {Math.round(max).toLocaleString("en-AU")}</text>
    </svg>
  );
}
