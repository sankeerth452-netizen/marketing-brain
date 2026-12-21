import Link from "next/link";
import { ago } from "@/lib/dates";
import type { Activity } from "@/lib/data/trends";
import { Avatar, channelClass } from "./ui";

/** Who did what lately, newest first, as a quiet timeline. */
export function ActivityFeed({ items, today }: { items: Activity[]; today: Date }) {
  if (items.length === 0) return <p className="muted small">Nothing has happened here yet.</p>;
  return (
    <ol className="feed">
      {items.map((a) => (
        <li key={a.id} className={a.channelSlug ? channelClass(a.channelSlug) : undefined}>
          <Avatar name={a.who} size={30} />
          <div className="feed-body">
            <p><strong>{a.who}</strong> {a.verb} <Link href={a.href}>{a.title}</Link></p>
            <p className="feed-when">{ago(a.on, today)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
