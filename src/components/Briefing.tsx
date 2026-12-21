// This week's briefing: what needs attention, what the teams learned, and suggested next steps,
// each linked to the records it came from. Written by Claude when someone asks (kept for the week),
// otherwise put together with plain rules from the same records.
import Link from "next/link";
import type { Briefing as BriefingData } from "@/lib/data/assist";
import { BriefingWrite } from "./BriefingWrite";

export function Briefing({ data, canWrite, writeAction, href }: { data: BriefingData; canWrite: boolean; writeAction: () => Promise<{ error?: string; done?: string }>; href?: string }) {
  const claude = data.provider === "claude";
  return (
    <section className="card briefing" aria-labelledby="briefing-h">
      <div className="card-head">
        <div>
          <h2 id="briefing-h">This week&apos;s briefing</h2>
          <p className="card-sub">
            <span className={`ai-chip${claude ? " is-claude" : ""}`}>{claude ? "Claude" : "Simple rules"}</span>
            {claude ? "Written by Claude from this week's records." : "Put together from this week's records."} Every point links to where it came from.
          </p>
        </div>
        <div className="briefing-actions">
          {canWrite && <BriefingWrite action={writeAction} again={claude} />}
          {href && <Link className="card-link" href={href}>This week</Link>}
        </div>
      </div>
      <p className="briefing-headline">{data.headline}</p>
      <div className="briefing-body">
        <ul className="briefing-points">
          {data.points.map((p, i) => (
            <li key={i}>
              <span>{p.text}</span>
              {p.links.length > 0 && <span className="briefing-links">{p.links.map((l) => <Link key={l.href + l.label} href={l.href}>{l.label}</Link>)}</span>}
            </li>
          ))}
        </ul>
        {data.next.length > 0 && (
          <div className="briefing-next">
            <h3>Suggested next steps</h3>
            <ol>
              {data.next.map((p, i) => (
                <li key={i}>
                  <span>{p.text}</span>
                  {p.links[0] && <Link href={p.links[0].href}>Open</Link>}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </section>
  );
}
