import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ArrowUpRight } from "lucide-react";
import type { Coverage, OutcomeScore, OutcomeUnit } from "@prisma/client";
import { ActionForm } from "@/components/ActionForm";
import { TargetChart } from "@/components/charts";
import { Day, Empty, Field, MonthBar, PageHead, Pill, Progress, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { formatMonth, monthEnd, monthStart, parseMonth, toDay, toMonth } from "@/lib/dates";
import { brandProfile, COVERAGE_LABEL, formatOutcome, listFollowUps, listScores, progress, UNIT_LABEL } from "@/lib/data/review";
import { today as todayOf } from "@/lib/data/shared";
import { outcomeTrend } from "@/lib/data/trends";
import { addFollowUpAction, saveProfileAction, saveScoreAction, updateFollowUpAction } from "./actions";

export const metadata: Metadata = { title: "Account review" };

type Props = { params: Promise<{ brand: string }>; searchParams: Promise<{ month?: string }> };

const COVERAGE_TONE: Record<Coverage, "good" | "warn" | undefined> = { reconciled: "good", partial: "warn", missing: undefined };

function ScoreFields({ s, unit, metric, source, owner, month }: { s?: OutcomeScore; unit: OutcomeUnit; metric: string; source: string; owner: string; month: Date }) {
  const id = s?.id ?? "new";
  return (
    <>
      <div className="row">
        <Field label="Outcome" name={`metric-${id}`}><input id={`metric-${id}`} name="metric" type="text" required maxLength={80} defaultValue={s?.metric ?? metric} /></Field>
        <Field label="Measured in" name={`unit-${id}`}>
          <select id={`unit-${id}`} name="unit" defaultValue={s?.unit ?? unit}>
            {(Object.keys(UNIT_LABEL) as OutcomeUnit[]).map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
          </select>
        </Field>
      </div>
      <div className="row">
        <Field label="Target for the month" name={`target-${id}`}><input id={`target-${id}`} name="target" type="number" step="any" min={0} required defaultValue={s?.target ?? ""} /></Field>
        <Field label="Figure so far" name={`observed-${id}`} optional><input id={`observed-${id}`} name="observed" type="number" step="any" min={0} defaultValue={s?.observed ?? ""} /></Field>
      </div>
      <div className="row">
        <Field label="How complete is it" name={`coverage-${id}`}>
          <select id={`coverage-${id}`} name="coverage" defaultValue={s?.coverage ?? "missing"}>
            {(Object.keys(COVERAGE_LABEL) as Coverage[]).map((c) => <option key={c} value={c}>{COVERAGE_LABEL[c]}</option>)}
          </select>
        </Field>
        <Field label="Figure covers up to" name={`dataThrough-${id}`} optional>
          <input id={`dataThrough-${id}`} name="dataThrough" type="date" min={toDay(month)} max={toDay(monthEnd(month))} defaultValue={s?.dataThrough ? toDay(s.dataThrough) : ""} />
        </Field>
      </div>
      <div className="row">
        <Field label="Source or report" name={`source-${id}`}><input id={`source-${id}`} name="source" type="text" required maxLength={160} defaultValue={s?.source ?? source} /></Field>
        <Field label="Who owns the figure" name={`dataOwner-${id}`}><input id={`dataOwner-${id}`} name="dataOwner" type="text" required maxLength={80} defaultValue={s?.dataOwner ?? owner} /></Field>
      </div>
    </>
  );
}

export default async function ReviewPage({ params, searchParams }: Props) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const month = parseMonth((await searchParams).month) ?? monthStart(t);
  const ym = toMonth(month);
  const [profile, scores, followUps, trend] = await Promise.all([brandProfile(v), listScores(v, month), listFollowUps(v, month), outcomeTrend(v)]);
  const team = can(v, "review_account");
  const lead = can(v, "decide");
  const unit = profile.outcomeUnit ?? "money";

  return (
    <>
      <PageHead title="Account review" sub="The business numbers and the commitments behind the monthly report.">
        <Link className="btn secondary" href={`/b/${v.brandSlug}/report?month=${ym}`}>Open the monthly report<ArrowUpRight aria-hidden /></Link>
      </PageHead>

      <section className="hero">
        <div>
          <p className="eyebrow">{profile.businessModel ?? "Account setup"}</p>
          <h2>{profile.goal?.title ?? "No current goal yet"}</h2>
          <dl className="hero-facts">
            <div><dt>Judged on</dt><dd>{profile.outcomeMetric ?? "Not set"}</dd></div>
            <div><dt>Figures from</dt><dd>{profile.outcomeSource ?? "Not set"}</dd></div>
            <div><dt>Reported by</dt><dd>{profile.reportingOwner ?? "Not set"}</dd></div>
          </dl>
        </div>
        {team && (
          <details className="more on-dark">
            <summary>Change the setup</summary>
            <ActionForm action={saveProfileAction.bind(null, v.brandSlug)} submit="Save setup">
              <Field label="How the business makes money" name="businessModel" optional><input id="businessModel" name="businessModel" type="text" maxLength={80} defaultValue={profile.businessModel ?? ""} placeholder="e.g. Online retail" /></Field>
              <div className="row">
                <Field label="The number the brand is judged on" name="outcomeMetric"><input id="outcomeMetric" name="outcomeMetric" type="text" required maxLength={80} defaultValue={profile.outcomeMetric ?? ""} /></Field>
                <Field label="Measured in" name="outcomeUnit">
                  <select id="outcomeUnit" name="outcomeUnit" defaultValue={unit}>
                    {(Object.keys(UNIT_LABEL) as OutcomeUnit[]).map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
                  </select>
                </Field>
              </div>
              <Field label="Where the figure comes from" name="outcomeSource"><input id="outcomeSource" name="outcomeSource" type="text" required maxLength={160} defaultValue={profile.outcomeSource ?? ""} /></Field>
              <Field label="Who reports it" name="reportingOwner"><input id="reportingOwner" name="reportingOwner" type="text" required maxLength={80} defaultValue={profile.reportingOwner ?? ""} /></Field>
            </ActionForm>
          </details>
        )}
      </section>

      {trend && trend.points.length > 1 && (
        <Section title={`${trend.metric}, month by month`}>
          <div className="card">
            <TargetChart points={trend.points.map((p) => ({ label: p.label, target: p.target, observed: p.observed, partial: p.coverage !== "reconciled" }))} unit={trend.unit} metric={trend.metric} height={220} />
          </div>
        </Section>
      )}

      <MonthBar month={month} />

      <Section title={`Business outcomes, ${formatMonth(month)}`}>
        {scores.length === 0 ? (
          <Empty>No figures for {formatMonth(month)} yet.{profile.reportingOwner ? ` Waiting on ${profile.reportingOwner}.` : ""}</Empty>
        ) : (
          <div className="grid wide">
            {scores.map((s) => {
              const p = progress(s);
              return (
                <article key={s.id} className="card score">
                  <div className="score-top">
                    <h3>{s.metric}</h3>
                    <Pill tone={COVERAGE_TONE[s.coverage]}>{COVERAGE_LABEL[s.coverage]}</Pill>
                  </div>
                  <p className="figure">
                    {s.observed === null ? <span className="big none">No figure yet</span> : <span className="big">{formatOutcome(s.observed, s.unit)}</span>}
                    <span className="of">{s.observed === null ? "Target" : "of"} {formatOutcome(s.target, s.unit)}{s.observed === null ? "" : " target"}</span>
                  </p>
                  <Progress value={p} label={s.metric} />
                  <p className="by">
                    {s.dataThrough ? <>Up to <Day d={s.dataThrough} today={t} />. </> : null}
                    {s.source}. Owner: {s.dataOwner}.
                  </p>
                  {team && (
                    <details className="more">
                      <summary>Change</summary>
                      <ActionForm action={saveScoreAction.bind(null, v.brandSlug, ym, s.id)} submit="Save">
                        <ScoreFields s={s} unit={unit} metric="" source="" owner="" month={month} />
                      </ActionForm>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        )}
        {team && (
          <details className="card more" style={{ marginTop: 14 }}>
            <summary>Add an outcome for {formatMonth(month)}</summary>
            <ActionForm action={saveScoreAction.bind(null, v.brandSlug, ym, null)} submit="Add outcome">
              <input type="hidden" name="key" value={randomUUID()} />
              <ScoreFields unit={unit} metric={profile.outcomeMetric ?? ""} source={profile.outcomeSource ?? ""} owner={profile.reportingOwner ?? ""} month={month} />
            </ActionForm>
          </details>
        )}
      </Section>

      <Section title="Decisions and follow-up">
        {followUps.length === 0 ? (
          <Empty>No decisions waiting on follow-up in {formatMonth(month)}.</Empty>
        ) : (
          <div className="stack-cards">
            {followUps.map((d) => {
              const done = d.doneOn && d.doneOn <= monthEnd(month);
              const late = !d.doneOn && d.reviewBy && d.reviewBy < t;
              return (
                <article key={d.id} className="card follow">
                  <div className="follow-head">
                    <div>
                      <h3>{d.title}</h3>
                      <p className="meta-line">
                        <span>{d.owner ?? "No owner"}</span>
                        <span aria-hidden>·</span>
                        <span>Raised <Day d={d.decidedOn} today={t} /></span>
                        {d.reviewBy && (<><span aria-hidden>·</span><span>Check by <Day d={d.reviewBy} today={t} /></span></>)}
                        {d.proposal && (<><span aria-hidden>·</span><Link href={`/b/${v.brandSlug}/proposals/${d.proposal.id}`}>From a proposal</Link></>)}
                      </p>
                    </div>
                    {done ? <Pill tone="good">Done <Day d={d.doneOn} today={t} /></Pill> : late ? <Pill tone="bad">Overdue</Pill> : <Pill>Open</Pill>}
                  </div>
                  {done && d.doneNote && <p className="result-note">{d.doneNote}</p>}
                  {lead && !done && (
                    <details className="more">
                      <summary>Update</summary>
                      <ActionForm action={updateFollowUpAction.bind(null, v.brandSlug, d.id)} submit="Save">
                        <div className="row">
                          <Field label="Who follows it up" name={`owner-${d.id}`}><input id={`owner-${d.id}`} name="owner" type="text" required maxLength={80} defaultValue={d.owner ?? ""} /></Field>
                          <Field label="Check by" name={`reviewBy-${d.id}`}><input id={`reviewBy-${d.id}`} name="reviewBy" type="date" required defaultValue={d.reviewBy ? toDay(d.reviewBy) : ""} /></Field>
                        </div>
                        <Field label="Done on" name={`doneOn-${d.id}`} optional hint="Fill this in with what came of it to close the follow-up."><input id={`doneOn-${d.id}`} name="doneOn" type="date" max={toDay(t)} /></Field>
                        <Field label="What came of it" name={`doneNote-${d.id}`} optional><textarea id={`doneNote-${d.id}`} name="doneNote" maxLength={2000} /></Field>
                      </ActionForm>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        )}
        {lead && (
          <details className="card more" style={{ marginTop: 14 }}>
            <summary>Record a decision to follow up</summary>
            <ActionForm action={addFollowUpAction.bind(null, v.brandSlug)} submit="Record decision">
              <input type="hidden" name="key" value={randomUUID()} />
              <Field label="What was decided or promised" name="fu-title"><input id="fu-title" name="title" type="text" required maxLength={200} /></Field>
              <div className="row">
                <Field label="Who follows it up" name="fu-owner"><input id="fu-owner" name="owner" type="text" required maxLength={80} /></Field>
                <Field label="Raised on" name="fu-decidedOn"><input id="fu-decidedOn" name="decidedOn" type="date" required max={toDay(t)} defaultValue={toDay(t)} /></Field>
                <Field label="Check by" name="fu-reviewBy"><input id="fu-reviewBy" name="reviewBy" type="date" required defaultValue={toDay(new Date(t.getTime() + 7 * 86_400_000))} /></Field>
              </div>
              <Field label="Why" name="fu-reason" optional><textarea id="fu-reason" name="reason" maxLength={2000} /></Field>
            </ActionForm>
          </details>
        )}
      </Section>
    </>
  );
}
