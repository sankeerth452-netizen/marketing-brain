import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Day, Field, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { toDay } from "@/lib/dates";
import { addDays, today as todayOf } from "@/lib/data/shared";
import { STRATEGY_KIND_SINGULAR, strategyHistory } from "@/lib/data/strategy";
import { retireItem, reviseItem } from "../actions";
import { StrategyFields } from "../StrategyFields";

export const metadata: Metadata = { title: "Strategy item" };

type Props = { params: Promise<{ brand: string; lineage: string }> };

export default async function StrategyItemPage({ params }: Props) {
  const { brand, lineage } = await params;
  const v = await viewerFor(brand);
  const history = await strategyHistory(v, lineage);
  if (!history) notFound();
  const t = todayOf(v);
  const current = history[0];
  const retired = !!current.effectiveTo && current.effectiveTo < t;
  const live = history.find((h) => h.effectiveFrom <= t && (!h.effectiveTo || h.effectiveTo >= t));

  return (
    <>
      <PageHead title={current.title} sub={`${STRATEGY_KIND_SINGULAR[current.kind]} · ${history.length} version${history.length === 1 ? "" : "s"}`} back={{ href: `/b/${v.brandSlug}/strategy`, label: "Strategy and memory" }} />
      {retired && <p className="callout warn">No longer in effect since <Day d={current.effectiveTo} today={t} />.</p>}

      <Section title="History">
        <ol className="timeline">
          {history.map((h) => (
            <li key={h.id}>
              <div className="item-title">
                Version {h.version}: {h.title} {h === live && <Pill tone="good">In effect now</Pill>}
                {h.effectiveFrom > t && <Pill tone="info">Starts later</Pill>}
              </div>
              <div className="meta-line">
                From <Day d={h.effectiveFrom} today={t} />
                {h.effectiveTo ? <> to <Day d={h.effectiveTo} today={t} /></> : " onwards"}
              </div>
              {h.body && <p className="small pre" style={{ marginTop: 6 }}>{h.body}</p>}
              {(h.metric || h.baseline || h.target) && (
                <dl className="kv small" style={{ marginTop: 8 }}>
                  {h.metric && <><dt>Measured by</dt><dd>{h.metric}</dd></>}
                  {h.baseline && <><dt>Where we started</dt><dd>{h.baseline}</dd></>}
                  {h.target && <><dt>Target</dt><dd>{h.target}</dd></>}
                  {h.happensOn && <><dt>Date</dt><dd><Day d={h.happensOn} today={t} /></dd></>}
                </dl>
              )}
              <p className="small muted pre" style={{ marginTop: 6 }}>Why: {h.reason}</p>
            </li>
          ))}
        </ol>
      </Section>

      {can(v, "edit_strategy") && !retired && (
        <Section title="Change it">
          <div className="cols-2">
            <div className="card">
              <ActionForm action={reviseItem.bind(null, v.brandSlug, lineage, current.version)} submit="Save as a new version">
                <StrategyFields item={current} today={toDay(t > current.effectiveFrom ? t : addDays(current.effectiveFrom, 1))} fixedKind={current.kind} />
              </ActionForm>
            </div>
            <div className="card">
              <h3 style={{ marginBottom: 10 }}>Retire it</h3>
              <p className="small muted" style={{ marginBottom: 12 }}>It stops applying from today and stays in the history.</p>
              <ActionForm action={retireItem.bind(null, v.brandSlug, lineage)} submit="Retire" buttonClass="btn danger">
                <Field label="Why it no longer applies" name="reason"><textarea id="reason" name="reason" required style={{ minHeight: 70 }} /></Field>
              </ActionForm>
            </div>
          </div>
        </Section>
      )}
    </>
  );
}
