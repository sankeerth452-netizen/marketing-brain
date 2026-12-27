import Link from "next/link";
import { Channel, Pill } from "@/components/ui";
import { formatDay } from "@/lib/dates";
import type { ShownRecord, Stored } from "@/lib/data/chat";

const POINT: Record<string, { label: string; tone: "good" | "warn" | "info" }> = {
  observation: { label: "Seen", tone: "good" },
  hypothesis: { label: "Idea to test", tone: "warn" },
  recommendation: { label: "Suggested", tone: "info" },
};

function Cites({ refs, visible, today }: { refs: string[]; visible: Map<string, ShownRecord>; today: Date }) {
  const shown = refs.map((r) => visible.get(r)).filter((x): x is ShownRecord => !!x);
  if (!shown.length) return null;
  return (
    <span className="actions" style={{ gap: 6, marginTop: 4 }}>
      {shown.map((r) => (
        <Link key={r.ref} href={r.link} className="cite" title={r.title}>
          {r.title.length > 48 ? `${r.title.slice(0, 46)}…` : r.title}{r.date ? `, ${formatDay(r.date, today)}` : ""}
        </Link>
      ))}
    </span>
  );
}

export function Answer({ stored, visible, today, hidden, brandSlug }: { stored: Stored; visible: Map<string, ShownRecord>; today: Date; hidden: number; brandSlug: string }) {
  if (stored.evidence) {
    return (
      <div className="answer">
        <p>These are the records behind the previous answer, as you can see them now:</p>
        {stored.evidence.length === 0 ? <p className="muted">None of them are available to you any more.</p> : (
          <ul className="list-plain">
            {stored.evidence.map((r) => {
              const x = visible.get(r);
              return x ? <li key={r}><Link href={x.link}>{x.title}</Link><div className="meta-line">{x.channel ?? "Brand-wide"}{x.date && <> · {formatDay(x.date, today)}</>}</div></li> : null;
            })}
          </ul>
        )}
        {stored.note && <p className="small muted">{stored.note}</p>}
      </div>
    );
  }
  const a = stored.answer;
  if (!a) return <p className="muted">{stored.note}</p>;
  const advice = a.byChannel.some((c) => c.relevance || c.nextStep);
  // When the answer is simply what the first record says, show it once, in full, with its source.
  const [first] = a.points;
  const lead = first && first.text.startsWith(a.headline.replace(/ \d+ more [^.]* below\.$/, "").replace(/[.…]+$/, "")) ? first : null;
  const points = lead ? a.points.slice(1) : a.points;
  const planId = a.proposal?.planRef.replace(/^plan:/, "");
  const sources = a.proposal?.sourceRefs.map((r) => r.replace(/^update:/, "")).join(",");
  const proposeHref = a.proposal
    ? `/b/${brandSlug}/proposals/new?plan=${planId}&sources=${sources}&title=${encodeURIComponent(a.proposal.title.slice(0, 160))}&change=${encodeURIComponent(a.proposal.change.slice(0, 1500))}&brief=${encodeURIComponent(a.proposal.newBrief.slice(0, 2500))}&rationale=${encodeURIComponent("Suggested in Brand chat from other teams' findings.")}`
    : null;
  return (
    <div className="answer">
      <p style={{ fontSize: 16 }}>{lead ? lead.text : a.headline}</p>
      {lead && <Cites refs={lead.refs} visible={visible} today={today} />}
      {hidden > 0 && <p className="callout warn" style={{ marginTop: 10 }}>{hidden} part{hidden === 1 ? "" : "s"} of this answer relied on records you can no longer see, so {hidden === 1 ? "it is" : "they are"} hidden.</p>}
      {!!stored.removed && <p className="small muted" style={{ marginTop: 6 }}>{stored.removed} statement{stored.removed === 1 ? " was" : "s were"} left out because no record you can see supports {stored.removed === 1 ? "it" : "them"}.</p>}

      {points.length > 0 && (
        <>
          <h3>{lead ? "Also on record" : "What the records show"}</h3>
          {points.map((p, i) => (
            <div key={i} className="point">
              <Pill tone={POINT[p.type].tone}>{POINT[p.type].label}</Pill>
              <div>
                <div>{p.text}</div>
                <Cites refs={p.refs} visible={visible} today={today} />
              </div>
            </div>
          ))}
        </>
      )}

      {a.byChannel.length > 0 && (
        <>
          <h3>Channel by channel</h3>
          <table className="list">
            <thead><tr><th style={{ width: "14%" }}>Channel</th><th>Planned or live</th><th>What changed</th>{advice && <><th>Why it matters to you</th><th>Next step</th></>}</tr></thead>
            <tbody>
              {a.byChannel.map((c, i) => (
                <tr key={i} style={{ verticalAlign: "top" }}>
                  <td><Channel name={c.channel} /><Cites refs={c.refs.slice(0, 2)} visible={visible} today={today} /></td>
                  <td className="small" style={{ whiteSpace: "normal" }}>{c.plannedOrLive}</td>
                  <td className="small" style={{ whiteSpace: "normal" }}>{c.changed}</td>
                  {advice && <><td className="small" style={{ whiteSpace: "normal" }}>{c.relevance}</td><td className="small" style={{ whiteSpace: "normal" }}>{c.nextStep}</td></>}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {a.approvedMessage && (
        <>
          <h3>Approved brand message that fits</h3>
          <p>&quot;{a.approvedMessage.text}&quot; <Cites refs={[a.approvedMessage.ref]} visible={visible} today={today} /></p>
        </>
      )}

      {a.gaps.length > 0 && (
        <>
          <h3>What the records don&apos;t show</h3>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{a.gaps.map((g, i) => <li key={i} className="small">{g}</li>)}</ul>
        </>
      )}

      {a.proposal && proposeHref && (
        <div className="callout" style={{ marginTop: 16 }}>
          <strong>Suggested change to your plan:</strong> {a.proposal.title}
          <p className="small" style={{ marginTop: 4 }}>{a.proposal.change}</p>
          <div style={{ marginTop: 8 }}><Link className="btn secondary" href={proposeHref}>Propose this change</Link></div>
        </div>
      )}
      {!!stored.searched && <p className="small muted" style={{ marginTop: 14 }}>Looked through {stored.searched} records you can see.</p>}
    </div>
  );
}
