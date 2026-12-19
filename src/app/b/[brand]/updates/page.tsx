import type { Metadata } from "next";
import Link from "next/link";
import { UpdateCard } from "@/components/UpdateCard";
import { viewerFor } from "@/lib/access/page";
import { todayIn } from "@/lib/dates";
import { listChannelCover } from "@/lib/data/channels";
import { listUpdates } from "@/lib/data/updates";

export const metadata: Metadata = { title: "Updates" };

type Props = { params: Promise<{ brand: string }>; searchParams: Promise<{ channel?: string }> };

export default async function UpdatesPage({ params, searchParams }: Props) {
  const v = await viewerFor((await params).brand);
  const { channel } = await searchParams;
  const channels = await listChannelCover(v);
  const active = channels.find((c) => c.slug === channel)?.slug;
  const updates = await listUpdates(v, { channel: active });
  const today = todayIn(v.brandTimezone);
  const base = `/b/${v.brandSlug}/updates`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Updates</h1>
          <p className="sub">What each channel is seeing, newest first. You only see what has been shared with you.</p>
        </div>
        <Link className="btn" href={`${base}/new`}>Post an update</Link>
      </div>
      <nav className="chips" aria-label="Filter by channel">
        <Link className="chip" href={base} aria-current={!active ? "true" : undefined}>All channels</Link>
        {channels.map((c) => (
          <Link key={c.id} className="chip" href={`${base}?channel=${c.slug}`} aria-current={active === c.slug ? "true" : undefined}>
            {c.name}
          </Link>
        ))}
      </nav>
      {updates.length === 0 ? (
        <div className="card empty">Nothing here yet.</div>
      ) : (
        <div className="stack">
          {updates.map((u) => (
            <UpdateCard key={u.id} u={u} brandSlug={v.brandSlug} today={today} />
          ))}
        </div>
      )}
    </>
  );
}
