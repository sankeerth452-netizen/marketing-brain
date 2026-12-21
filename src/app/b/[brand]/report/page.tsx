import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/ActionForm";
import { DraftButton } from "@/components/DraftButton";
import { PrintButton } from "@/components/PrintButton";
import { Channel, Day, Field, Money, MonthBar, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { formatMonth, monthEnd, monthStart, parseMonth, toMonth } from "@/lib/dates";
import { RESULT_LABEL, STRENGTH_LABEL } from "@/lib/data/launches";
import { COVERAGE_LABEL, formatOutcome, monthlyReport } from "@/lib/data/review";
import { today as todayOf } from "@/lib/data/shared";
import { draftReportAction } from "../assist-actions";
import { saveNoteAction } from "../review/actions";

export const metadata: Metadata = { title: "Monthly report" };

type Props = { params: Promise<{ brand: string }>; searchParams: Promise<{ month?: string; finance?: string }> };

const RESULT_TONE = { gain: "good", decline: "bad", flat: undefined, inconclusive: "warn" } as const;

export default async function ReportPage({ params, searchParams }: Props) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const sp = await searchParams;
  const month = parseMonth(sp.month) ?? monthStart(t);
  const ym = toMonth(month);
  const mayFinance = can(v, "see_finance");
  const wantFinance = mayFinance && sp.finance === "1";
  const r = await monthlyReport(v, month, { includeFinance: wantFinance });

  return (
    <>
      <PageHead title="Monthly report" sub="A client-ready summary of the month. It uses only work shared with the whole brand.">
        <Link className="btn secondary no-print" href={`/b/${v.brandSlug}/review?month=${ym}`}>Account review</Link>
        <PrintButton />
      </PageHead>

      <MonthBar month={month} keep={wantFinance ? "&finance=1" : ""}>
        {mayFinance && (
          <label className="check-inline">
            <input type="checkbox" name="finance" value="1" defaultChecked={wantFinance} />
            Include fees and spend
          </label>
        )}
      </MonthBar>
      {wantFinance && <p className="callout warn no-print">This copy includes restricted fees and spend. Share it only with people allowed to see them.</p>}

      <article className="report" aria-label={`Report for ${formatMonth(month)}`}>
        <header className="report-head">
          <p className="eyebrow">Monthly marketing report</p>
          <h2>{v.brandName}</h2>
          <p className="muted">{formatMonth(month)} · figures in AUD · prepared <Day d={t} today={t} /></p>
        </header>

        <section>
          <h3>Summary</h3>
          {r.note?.body ? <div className="pre">{r.note.body}</div> : <p className="muted">No summary written for this month yet.</p>}
          {r.canWrite && (
            <details className="more no-print">
              <summary>{r.note ? "Edit the summary" : "Write the summary"}</summary>
              <ActionForm action={saveNoteAction.bind(null, v.brandSlug, ym)} submit="Save summary">
                <DraftButton action={draftReportAction.bind(null, v.brandSlug, ym)} label="Draft the summary" hint="Fills in a first draft from this month's figures, results and follow-ups." />
                <Field label="Results, what they mean, and the next decisions" name="body"><textarea id="body" name="body" defaultValue={r.note?.body ?? ""} maxLength={6000} style={{ minHeight: 160 }} /></Field>
              </ActionForm>
            </details>
          )}
        </section>

        <section>
          <h3>Business outcomes</h3>
          {r.scores.length === 0 ? (
            <p className="muted">Waiting on this month&apos;s figures{r.profile.outcomeSource ? ` from ${r.profile.outcomeSource}` : ""}.</p>
          ) : (
            <table className="list">
              <thead><tr><th scope="col">Outcome</th><th scope="col" className="num">Target</th><th scope="col" className="num">Figure</th><th scope="col">How complete</th><th scope="col">Source</th></tr></thead>
              <tbody>
                {r.scores.map((s) => (
                  <tr key={s.id}>
                    <td>{s.metric}</td>
                    <td className="num">{formatOutcome(s.target, s.unit)}</td>
                    <td className="num strong">{formatOutcome(s.observed, s.unit)}</td>
                    <td>{COVERAGE_LABEL[s.coverage]}{s.dataThrough ? <>, to <Day d={s.dataThrough} today={t} /></> : null}</td>
                    <td className="muted">{s.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section>
          <h3>Decisions and follow-up</h3>
          {r.followUps.length === 0 ? (
            <p className="muted">No decisions were waiting on follow-up this month.</p>
          ) : (
            <ul className="report-list">
              {r.followUps.map((d) => (
                <li key={d.id}>
                  <strong>{d.title}</strong>
                  <span className="muted"> · {d.owner ?? "No owner"}{d.reviewBy ? <> · check by <Day d={d.reviewBy} today={t} /></> : null}</span>
                  {d.doneOn && d.doneOn <= monthEnd(month) ? <p>Done <Day d={d.doneOn} today={t} />. {d.doneNote}</p> : <p className="muted">Still open.</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3>Launches and latest results</h3>
          {r.launches.length === 0 ? (
            <p className="muted">Nothing went live or was reviewed this month.</p>
          ) : (
            <ul className="report-list">
              {r.launches.map((l) => (
                <li key={l.id}>
                  <strong>{l.title}</strong>
                  <span className="muted"> · {l.campaign?.name ?? "Brand-wide"}{l.releasedOn ? <> · live <Day d={l.releasedOn} today={t} /></> : null}</span>
                  {l.outcome ? (
                    <p>
                      <Pill tone={RESULT_TONE[l.outcome.result]}>{RESULT_LABEL[l.outcome.result]}</Pill> <span className="muted">{STRENGTH_LABEL[l.outcome.strength]}.</span> {l.outcome.summary}
                      {l.outcome.caveat && <span className="muted"> Worth knowing: {l.outcome.caveat}</span>}
                    </p>
                  ) : (
                    <p className="muted">Result review due <Day d={l.reviewOn} today={t} />.</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3>What one team learned from another</h3>
          {r.uses.length === 0 ? (
            <p className="muted">No team recorded using another team&apos;s finding this month.</p>
          ) : (
            <ul className="report-list">
              {r.uses.map((u) => (
                <li key={u.id}>
                  <Channel name={u.channel.name} /> used <Channel name={u.update.channel.name} />&apos;s finding <strong>&ldquo;{u.update.title}&rdquo;</strong>
                  <p>{u.action}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3>Market insights and suggested responses</h3>
          {r.insights.length === 0 ? (
            <p className="muted">No market insights recorded this month.</p>
          ) : (
            <ul className="report-list">
              {r.insights.map((i) => (
                <li key={i.id}>
                  <strong>{i.title}</strong>
                  <span className="muted"> · <Channel name={i.channel.name} slug={i.channel.slug} /> · <Day d={i.observedOn} today={t} /> · {i.sourceRef}</span>
                  <p>{i.body}</p>
                  {i.response && <p><span className="label-inline">Suggested response</span> {i.response}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>

        {r.finance && (
          <section>
            <h3>Channel investment <Pill tone="info">Restricted</Pill></h3>
            {r.finance.rows.length === 0 ? (
              <p className="muted">No channel costs recorded for this month.</p>
            ) : (
              <table className="list">
                <thead><tr><th scope="col">Channel</th><th scope="col" className="num">Agency fee</th><th scope="col" className="num">Media plan</th><th scope="col" className="num">Media actual</th><th scope="col" className="num">Total cost</th></tr></thead>
                <tbody>
                  {r.finance.rows.map((c) => (
                    <tr key={c.id}>
                      <td><Channel name={c.channel.name} slug={c.channel.slug} /></td>
                      <td className="num"><Money cents={c.feeCents} /></td>
                      <td className="num"><Money cents={c.plannedCents} /></td>
                      <td className="num"><Money cents={c.actualCents} /></td>
                      <td className="num"><Money cents={c.feeCents + c.actualCents} /></td>
                    </tr>
                  ))}
                  <tr className="total">
                    <td>Total</td>
                    <td className="num"><Money cents={r.finance.totals.feeCents} /></td>
                    <td className="num"><Money cents={r.finance.totals.plannedCents} /></td>
                    <td className="num"><Money cents={r.finance.totals.actualCents} /></td>
                    <td className="num"><Money cents={r.finance.totals.totalCents} /></td>
                  </tr>
                </tbody>
              </table>
            )}
          </section>
        )}
      </article>
    </>
  );
}
