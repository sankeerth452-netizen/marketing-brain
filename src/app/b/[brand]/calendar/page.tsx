import type { Metadata } from "next";
import Link from "next/link";
import { Day, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { parseDay, toDay } from "@/lib/dates";
import { calendarItems } from "@/lib/data/campaigns";
import { addDays, today as todayOf } from "@/lib/data/shared";

export const metadata: Metadata = { title: "Calendar" };

type Item = { on: Date; kind: string; tone?: "good" | "warn" | "bad" | "info"; title: string; href: string; who?: string };

export default async function CalendarPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ from?: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const fromQ = parseDay((await searchParams).from ?? "");
  const monday = (d: Date) => addDays(d, -((d.getUTCDay() + 6) % 7));
  const from = monday(fromQ ?? addDays(t, -7));
  const to = addDays(from, 7 * 8 - 1);
  const { campaigns, plans, deps, moments, launches } = await calendarItems(v, from, to);
  const b = `/b/${v.brandSlug}`;
  const items: Item[] = [];
  const within = (d: Date | null) => !!d && d >= from && d <= to;
  for (const c of campaigns) {
    if (within(c.startsOn)) items.push({ on: c.startsOn, kind: "Campaign starts", title: c.name, href: `${b}/campaigns/${c.id}` });
    if (within(c.launchOn)) items.push({ on: c.launchOn!, kind: "Campaign launch", tone: "good", title: c.name, href: `${b}/campaigns/${c.id}` });
    if (within(c.endsOn)) items.push({ on: c.endsOn, kind: "Campaign ends", title: c.name, href: `${b}/campaigns/${c.id}` });
  }
  for (const p of plans) {
    if (within(p.current.launchOn)) items.push({ on: p.current.launchOn!, kind: `${p.channel.name} launch`, tone: "good", title: p.current.title, href: `${b}/plans/${p.id}`, who: p.agency?.name ?? "Brand team" });
    if (within(p.current.startsOn)) items.push({ on: p.current.startsOn, kind: `${p.channel.name} starts`, title: p.current.title, href: `${b}/plans/${p.id}`, who: p.agency?.name ?? "Brand team" });
  }
  for (const d of deps) items.push({ on: d.neededOn!, kind: "Needed", tone: d.ownerChannel ? "warn" : "bad", title: d.title, href: `${b}/campaigns/${d.campaign.id}`, who: d.ownerChannel?.name ?? "No owner yet" });
  for (const m of moments) items.push({ on: m.happensOn!, kind: "Commercial moment", tone: "info", title: m.title, href: `${b}/strategy/${m.lineageId}` });
  for (const l of launches) {
    if (within(l.releasedOn)) items.push({ on: l.releasedOn!, kind: "Released", tone: "good", title: l.title, href: `${b}/launches/${l.id}` });
    if (within(l.reviewOn)) items.push({ on: l.reviewOn!, kind: "Review due", tone: "warn", title: l.title, href: `${b}/launches/${l.id}` });
  }
  items.sort((a, z) => a.on.getTime() - z.on.getTime());
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(from, i * 7));

  return (
    <>
      <PageHead title="Calendar" sub="Every channel's dates in one place: launches, needs, commercial moments and reviews." >
        <Link className="btn secondary" href={`${b}/calendar?from=${toDay(addDays(from, -28))}`}>Earlier</Link>
        <Link className="btn secondary" href={`${b}/calendar`}>This week</Link>
        <Link className="btn secondary" href={`${b}/calendar?from=${toDay(addDays(from, 28))}`}>Later</Link>
      </PageHead>
      <div className="stack">
        {weeks.map((w) => {
          const list = items.filter((i) => i.on >= w && i.on <= addDays(w, 6));
          const thisWeek = t >= w && t <= addDays(w, 6);
          return (
            <div key={w.toISOString()} className="card" style={thisWeek ? { borderColor: "var(--accent)" } : undefined}>
              <h3>Week of <Day d={w} today={t} /> {thisWeek && <Pill tone="good">This week</Pill>}</h3>
              {list.length === 0 ? (
                <p className="muted small" style={{ marginTop: 6 }}>Nothing dated.</p>
              ) : (
                <ul className="list-plain">
                  {list.map((i, n) => (
                    <li key={n} style={{ display: "grid", gridTemplateColumns: "110px 170px 1fr", gap: 12, alignItems: "baseline" }}>
                      <span className="small muted"><Day d={i.on} today={t} /></span>
                      <span><Pill tone={i.tone}>{i.kind}</Pill></span>
                      <span><Link href={i.href}>{i.title}</Link>{i.who && <span className="small muted"> · {i.who}</span>}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
