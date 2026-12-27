import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Day, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { aiScorecard, listConnections, type ConnectionState } from "@/lib/data/connections";
import { today as todayOf } from "@/lib/data/shared";
import { checkNow } from "./actions";

export const metadata: Metadata = { title: "Connections" };

const STATE: Record<ConnectionState, { label: string; tone?: "good" | "warn" | "bad" | "info" }> = {
  working: { label: "Working", tone: "good" },
  partial: { label: "Free stand-in", tone: "info" },
  off: { label: "Not connected" },
  problem: { label: "Problem", tone: "bad" },
};

const Score = ({ label, n, of, none }: { label: string; n: number; of: number; none: string }) => (
  <div>
    <div className="stat-label">{label}</div>
    {of ? <><div className="stat">{Math.round((n / of) * 100)}%</div><p className="small muted">{n} of {of}</p></> : <p className="small muted" style={{ marginTop: 10 }}>{none}</p>}
  </div>
);

export default async function ConnectionsPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  if (!can(v, "manage_data")) notFound();
  const t = todayOf(v);
  const [list, score] = await Promise.all([listConnections(v), aiScorecard(v)]);
  const on = list.filter((c) => c.state === "working").length;
  return (
    <>
      <PageHead title="Connections" sub={`What Marketing Brain is connected to, what each connection adds and what it costs. ${on} of ${list.length} ${on === 1 ? "is" : "are"} fully working; everything else has a free stand-in or can wait.`} />

      <div className="stack">
        {list.map((c) => (
          <section key={c.id} className="card connection" aria-labelledby={`c-${c.id}`}>
            <div className="connection-head">
              <h2 id={`c-${c.id}`}>{c.name}</h2>
              <Pill tone={STATE[c.state].tone}>{STATE[c.state].label}</Pill>
              <span className="spacer" />
              <span className="small muted">{c.cost}</span>
            </div>
            <p>{c.status}</p>
            <p className="small muted">{c.adds}</p>
            {c.lastCheck && <p className={`small ${c.lastCheck.ok ? "" : "notice error"}`} style={{ marginTop: 8 }}><strong>Last checked <Day d={c.lastCheck.at} today={t} />:</strong> {c.lastCheck.note}</p>}
            {c.steps.length > 0 && (
              <details className="more" style={{ marginTop: 10 }}>
                <summary>How to connect it</summary>
                <ol className="steps">{c.steps.map((s) => <li key={s}>{s}</li>)}</ol>
              </details>
            )}
            {(c.check || c.link) && (
              <div className="actions" style={{ marginTop: 12 }}>
                {c.check && <ActionForm action={checkNow.bind(null, v.brandSlug, c.id)} submit={c.check} pending="Checking…" className="actions" buttonClass="btn secondary" />}
                {c.link && <Link className="small" href={c.link.href}>{c.link.label}</Link>}
              </div>
            )}
          </section>
        ))}
      </div>

      <Section title="How useful the AI is">
        <div className="card stats">
          <Score label="Brand chat answers that helped" n={score.answers.helpful} of={score.answers.rated} none="Nobody has rated an answer yet." />
          <Score label="Similar work that was relevant" n={score.similar.used} of={score.similar.shown} none="No matches have been judged yet." />
          <Score label="Suggestions that were agreed" n={score.suggestions.agreed} of={score.suggestions.decided} none="No saved suggestion has been decided yet." />
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>Counted from what people press as they work. Conversations stay private, so nobody&apos;s questions are shown here.</p>
      </Section>
    </>
  );
}
