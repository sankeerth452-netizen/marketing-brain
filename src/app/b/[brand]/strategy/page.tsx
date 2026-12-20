import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, Empty, Field, PageHead, Pill, Section, safeHref } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { parseDay, toDay } from "@/lib/dates";
import { today as todayOf } from "@/lib/data/shared";
import { DECISION_LABEL, listDecisions, listStrategy, STRATEGY_KIND_LABEL, STRATEGY_KINDS } from "@/lib/data/strategy";
import { addDecision, addItem } from "./actions";
import { StrategyFields } from "./StrategyFields";

export const metadata: Metadata = { title: "Strategy and memory" };

type Props = { params: Promise<{ brand: string }>; searchParams: Promise<{ asOf?: string }> };

export default async function StrategyPage({ params, searchParams }: Props) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const { asOf } = await searchParams;
  const when = (asOf && parseDay(asOf)) || null;
  const [items, decisions] = await Promise.all([listStrategy(v, when ?? undefined), listDecisions(v)]);
  const lead = can(v, "edit_strategy");
  const base = `/b/${v.brandSlug}/strategy`;
  const quarterAgo = toDay(new Date(t.getTime() - 91 * 86_400_000));

  return (
    <>
      <PageHead title="Strategy and memory" sub="What the brand is aiming for, who it's for, what it says and why. Every change keeps the old version and the reason." />

      <form className="card actions" method="get" style={{ marginBottom: 20 }}>
        <label htmlFor="asOf" className="small" style={{ fontWeight: 600 }}>Show the strategy as it stood on</label>
        <input id="asOf" name="asOf" type="date" defaultValue={when ? toDay(when) : ""} max={toDay(t)} style={{ width: 180 }} />
        <button className="btn secondary" type="submit">Show</button>
        <Link href={`${base}?asOf=${quarterAgo}`} className="small">Three months ago</Link>
        {when && <Link href={base} className="small">Back to today</Link>}
      </form>
      {when && <p className="callout" style={{ marginBottom: 20 }}>Showing what applied on <Day d={when} today={t} />. Items changed or retired since then are shown as they were.</p>}

      {STRATEGY_KINDS.map((k) => {
        const list = items.filter((i) => i.kind === k);
        return (
          <Section key={k} title={STRATEGY_KIND_LABEL[k]}>
            {list.length === 0 ? (
              <p className="muted small">Nothing recorded.</p>
            ) : (
              <div className="grid wide">
                {list.map((i) => (
                  <Link key={i.id} href={`${base}/${i.lineageId}`} className="card update">
                    <div className="top">
                      <span>Version {i.version}</span>
                      <span aria-hidden>·</span>
                      <span>since <Day d={i.effectiveFrom} today={t} /></span>
                    </div>
                    <h3>{i.title}</h3>
                    {i.body && <p className="excerpt">{i.body}</p>}
                    {(i.target || i.metric || i.happensOn) && (
                      <p className="by">
                        {i.metric && <>{i.metric}. </>}
                        {i.baseline && <>From {i.baseline} </>}
                        {i.target && <>to {i.target}. </>}
                        {i.happensOn && <>On <Day d={i.happensOn} today={t} />.</>}
                      </p>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </Section>
        );
      })}

      <Section title="Decisions and why">
        {decisions.length === 0 ? (
          <Empty>No decisions recorded yet.</Empty>
        ) : (
          <div className="card" id="decisions">
            <ul className="list-plain">
              {decisions.map((d) => (
                <li key={d.id}>
                  <div className="item-title">{d.title}</div>
                  <div className="meta-line">
                    <Pill tone={d.outcome === "approved" ? "good" : d.outcome === "rejected" ? "bad" : undefined}>{DECISION_LABEL[d.outcome]}</Pill>
                    <Day d={d.decidedOn} today={t} />
                    {d.proposal && <Link href={`/b/${v.brandSlug}/proposals/${d.proposal.id}`}>From a proposal</Link>}
                    {safeHref(d.sourceUrl) && <a href={d.sourceUrl!} target="_blank" rel="noopener noreferrer nofollow">Source</a>}
                  </div>
                  <p className="small" style={{ marginTop: 4 }}>{d.reason}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {lead && (
        <Section title="Add to the strategy">
          <div className="cols-2">
            <details className="card more">
              <summary>Add a goal, audience, message or moment</summary>
              <ActionForm action={addItem.bind(null, v.brandSlug)} submit="Add">
                <input type="hidden" name="key" value={randomUUID()} />
                <StrategyFields today={toDay(t)} />
              </ActionForm>
            </details>
            <details className="card more">
              <summary>Record a decision</summary>
              <ActionForm action={addDecision.bind(null, v.brandSlug)} submit="Record decision">
                <input type="hidden" name="key" value={randomUUID()} />
                <Field label="What was decided" name="title"><input id="title" name="title" type="text" required maxLength={200} /></Field>
                <div className="row">
                  <Field label="Outcome" name="outcome">
                    <select id="outcome" name="outcome" defaultValue="approved">
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                      <option value="superseded">Superseded</option>
                    </select>
                  </Field>
                  <Field label="Decided on" name="decidedOn"><input id="decidedOn" name="decidedOn" type="date" defaultValue={toDay(t)} max={toDay(t)} required /></Field>
                </div>
                <Field label="Why" name="reason"><textarea id="reason" name="reason" required style={{ minHeight: 80 }} /></Field>
                <Field label="Link to the source" name="sourceUrl" optional><input id="sourceUrl" name="sourceUrl" type="url" placeholder="https://" /></Field>
              </ActionForm>
            </details>
          </div>
        </Section>
      )}
    </>
  );
}
