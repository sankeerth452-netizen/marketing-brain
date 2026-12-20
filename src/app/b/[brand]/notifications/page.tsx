import type { Metadata } from "next";
import Link from "next/link";
import { Day, Empty, PageHead } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { listNotifications } from "@/lib/data/notifications";
import { today as todayOf, dayOf } from "@/lib/data/shared";
import { dismiss, readAll } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const all = await listNotifications(v, 100);
  const unread = all.filter((n) => !n.readAt).length;
  const safe = (link: string) => (link.startsWith(`/b/${v.brandSlug}/`) ? link : `/b/${v.brandSlug}`);
  return (
    <>
      <PageHead title="Notifications" sub="Decisions waiting for you, plan changes that affect your channel, reviews coming due and teams that have gone quiet.">
        {unread > 0 && <form action={readAll.bind(null, v.brandSlug)}><button className="btn secondary" type="submit">Mark all as read</button></form>}
      </PageHead>
      {all.length === 0 ? <Empty>Nothing yet.</Empty> : (
        <div className="card">
          <ul className="list-plain">
            {all.map((n) => (
              <li key={n.id} style={{ display: "flex", gap: 12, alignItems: "baseline", justifyContent: "space-between" }}>
                <div>
                  <Link href={safe(n.link)} style={{ fontWeight: n.readAt ? 400 : 650 }}>{n.title}</Link>
                  <div className="meta-line"><Day d={dayOf(v, n.createdAt)} today={t} withAgo />{!n.readAt && <span>new</span>}</div>
                </div>
                <form action={dismiss.bind(null, v.brandSlug, n.id)}><button className="btn quiet" type="submit" aria-label={`Dismiss: ${n.title}`}>Dismiss</button></form>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
