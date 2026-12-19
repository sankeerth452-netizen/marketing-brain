import Link from "next/link";
import { UpdateCard } from "@/components/UpdateCard";
import { viewerFor } from "@/lib/access/page";
import { ROLE_LABEL } from "@/lib/access/viewer";
import { ago, formatDay, todayIn } from "@/lib/dates";
import { listChannelCover } from "@/lib/data/channels";
import { listUpdates } from "@/lib/data/updates";

type Props = { params: Promise<{ brand: string }> };

export default async function BrandOverview({ params }: Props) {
  const v = await viewerFor((await params).brand);
  const [cover, updates] = await Promise.all([listChannelCover(v), listUpdates(v)]);
  const today = todayIn(v.brandTimezone);
  const latestByChannel = new Map<string, Date>();
  for (const u of updates) if (!latestByChannel.has(u.channel.slug)) latestByChannel.set(u.channel.slug, u.observedOn);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{v.brandName}</h1>
          <p className="sub">
            You&apos;re here as {ROLE_LABEL[v.role].toLowerCase()}
            {v.agencyName ? ` for ${v.agencyName}` : ""}.
          </p>
        </div>
        <Link className="btn" href={`/b/${v.brandSlug}/updates/new`}>Post an update</Link>
      </div>

      <section className="section">
        <h2>Who covers what</h2>
        <div className="grid">
          {cover.map((c) => {
            const last = latestByChannel.get(c.slug);
            return (
              <Link key={c.id} href={`/b/${v.brandSlug}/updates?channel=${c.slug}`} className="card update channel-card">
                <h3>{c.name}</h3>
                {c.agencies.length > 0 ? (
                  c.agencies.map((a) => (
                    <p key={a.id}>
                      <span className="agency">{a.name}</span>
                      <span className="muted small"> since {formatDay(a.since, today)}</span>
                    </p>
                  ))
                ) : (
                  <p><span className="agency">Brand team</span></p>
                )}
                <p className="meta">{last ? `Last update ${ago(last, today)}` : "No updates yet"}</p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="section">
        <div className="page-head" style={{ marginBottom: 14 }}>
          <h2>Latest updates</h2>
          <Link href={`/b/${v.brandSlug}/updates`}>See all updates</Link>
        </div>
        {updates.length === 0 ? (
          <div className="card empty">No updates yet. Post the first one.</div>
        ) : (
          <div className="stack">
            {updates.slice(0, 5).map((u) => (
              <UpdateCard key={u.id} u={u} brandSlug={v.brandSlug} today={today} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
