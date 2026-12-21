import type { Metadata } from "next";
import Link from "next/link";
import { Day, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { parseDay, toDay } from "@/lib/dates";
import { calendarEntries } from "@/lib/data/campaigns";
import { addDays, today as todayOf } from "@/lib/data/shared";

export const metadata: Metadata = { title: "Calendar" };

export default async function CalendarPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ from?: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const fromQ = parseDay((await searchParams).from ?? "");
  const monday = (d: Date) => addDays(d, -((d.getUTCDay() + 6) % 7));
  const from = monday(fromQ ?? addDays(t, -7));
  const to = addDays(from, 7 * 8 - 1);
  const items = await calendarEntries(v, from, to);
  const b = `/b/${v.brandSlug}`;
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
