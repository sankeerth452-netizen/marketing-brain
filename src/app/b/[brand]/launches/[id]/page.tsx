import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { DraftButton } from "@/components/DraftButton";
import { Day, Field, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { formatDay, toDay } from "@/lib/dates";
import { launchReport, launchSeries } from "@/lib/data/analytics";
import { getLaunch, RESULT_LABEL, STRENGTH_LABEL } from "@/lib/data/launches";
import { namesFor, today as todayOf } from "@/lib/data/shared";
import { TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { draftOutcomeAction } from "../../assist-actions";
import { addOutcome, approve, release } from "../actions";
import { LaunchChart } from "./Chart";

export const metadata: Metadata = { title: "Launch" };

const n = (x: number) => Math.round(x).toLocaleString("en-AU");

export default async function LaunchPage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const l = await getLaunch(v, id);
  if (!l) notFound();
  const t = todayOf(v);
  const [report, series, names] = await Promise.all([launchReport(v, l), launchSeries(v, l), namesFor(v, [l.createdById, l.implementerId, l.outcome?.reviewedById, l.outcome?.approvedById, ...l.tasks.map((k) => k.implementerId)])]);
  const b = `/b/${v.brandSlug}`;
  const o = l.outcome;
  const fd = (day: string) => formatDay(new Date(`${day}T00:00:00Z`), t);

  return (
    <>
      <PageHead title={l.title} sub={<>{l.targets.join(", ")} · measured by {l.kpi}</>} back={{ href: `${b}/launches`, label: "Launches and results" }} />
      <div className="card">
        <dl className="kv">
          <dt>Went live</dt><dd><Day d={l.releasedOn} today={t} /></dd>
          <dt>Review</dt><dd><Day d={l.reviewOn} today={t} />{!o && l.reviewOn && l.reviewOn <= t && <> <Pill tone="bad">Due</Pill></>}</dd>
          <dt>Comparison</dt><dd>{l.comparison === "new_page" ? "A new page (no before figure)" : "Before and after on the same pages"} · good means the figure going {l.direction}</dd>
          <dt>Recorded by</dt><dd>{names.get(l.createdById)}{l.implementerId && <> · made by {names.get(l.implementerId)}</>}</dd>
          {l.campaign && <><dt>Campaign</dt><dd><Link href={`${b}/campaigns/${l.campaign.id}`}>{l.campaign.name}</Link></dd></>}
        </dl>
      </div>

      <Section title="What the figures show">
        <div className="card">
          {report.baseline && report.current && report.change ? (
            <>
              <div className="stats">
                <div><div className="stat-label">{report.newPage ? "Before (new page)" : "Before"}: {fd(report.baseline.from)} to {fd(report.baseline.to)}</div><div className="stat">{n(report.baseline.total)}</div><div className="small muted">{n(report.baseline.perDay)} a day</div></div>
                <div><div className="stat-label">After: {fd(report.current.from)} to {fd(report.current.to)}</div><div className="stat">{n(report.current.total)}</div><div className="small muted">{n(report.current.perDay)} a day</div></div>
                <div>
                  <div className="stat-label">Change</div>
                  <div className="stat">{report.change.absolute >= 0 ? "+" : ""}{n(report.change.absolute)}</div>
                  <div className="small muted">{report.change.percent === null ? "No percentage (no before figure)" : `${report.change.percent >= 0 ? "+" : ""}${report.change.percent.toFixed(1)}%`}{report.change.intended !== null && <> · {report.change.intended ? "the way you wanted" : "the opposite way"}</>}</div>
                </div>
              </div>
              {l.releasedOn && <div style={{ marginTop: 16 }}><LaunchChart series={series} releasedOn={toDay(l.releasedOn)} label={report.metric} /></div>}
            </>
          ) : null}
          {report.flags.length > 0 && (
            <ul style={{ margin: "14px 0 0", paddingLeft: 18 }}>
              {report.flags.map((f, i) => <li key={i} className="small">{f.text}</li>)}
            </ul>
          )}
          <p className="small muted" style={{ marginTop: 12 }}>
            {report.definition}{report.source && <> Source: {report.source}{report.dataThrough && <>, figures up to {fd(report.dataThrough)}</>}.</>} A change in the figures shows what happened after release, not proof that this change caused it.
          </p>
        </div>
      </Section>

      <Section title="Tasks under this change">
        <div className="card">
          {l.tasks.length === 0 ? <p className="muted small">No tasks linked. Link tasks from their own page.</p> : (
            <ul className="list-plain">
              {l.tasks.map((k) => <li key={k.id}><Link href={`${b}/tasks/${k.id}`}>{k.title}</Link><div className="meta-line">{TASK_STATUS_LABEL[k.status]}{k.completedOn && <> · finished <Day d={k.completedOn} today={t} /></>}{k.implementerId && <> · by {names.get(k.implementerId)}</>}</div></li>)}
            </ul>
          )}
        </div>
      </Section>

      {!l.releasedOn && (
        <Section title="It's live">
          <div className="card" style={{ maxWidth: 560 }}>
            <ActionForm action={release.bind(null, v.brandSlug, l.id)} submit="Record release">
              <div className="row">
                <Field label="Went live on" name="releasedOn"><input id="releasedOn" name="releasedOn" type="date" max={toDay(t)} defaultValue={toDay(t)} required /></Field>
                <Field label="Review on" name="reviewOn" optional hint="Four weeks later if empty."><input id="reviewOn" name="reviewOn" type="date" /></Field>
              </div>
            </ActionForm>
          </div>
        </Section>
      )}

      <Section title="Reviewed result">
        {o ? (
          <div className="card">
            <div className="actions" style={{ marginBottom: 10 }}>
              <Pill tone={o.result === "gain" ? "good" : o.result === "decline" ? "bad" : "warn"}>{RESULT_LABEL[o.result]}</Pill>
              <Pill>{STRENGTH_LABEL[o.strength]}</Pill>
              {o.approved ? <Pill tone="good">Approved by {names.get(o.approvedById ?? "") ?? "the brand lead"}</Pill> : <Pill tone="warn">Waiting for the brand lead</Pill>}
            </div>
            <p className="pre">{o.summary}</p>
            {o.caveat && <p className="callout warn" style={{ marginTop: 10 }}>Caveat: {o.caveat}</p>}
            <dl className="kv small" style={{ marginTop: 10 }}>
              {o.baseline && <><dt>Before</dt><dd>{o.baseline}</dd></>}
              {o.current && <><dt>After</dt><dd>{o.current}</dd></>}
              <dt>Reviewed</dt><dd><Day d={o.reviewedOn} today={t} /> by {names.get(o.reviewedById)}</dd>
            </dl>
            {!o.approved && can(v, "approve_outcome") && <div style={{ marginTop: 12 }}><ActionForm action={approve.bind(null, v.brandSlug, o.id)} submit="Approve this result" className="actions" buttonClass="btn secondary" /></div>}
          </div>
        ) : l.releasedOn ? (
          <div className="card" style={{ maxWidth: 720 }}>
            <ActionForm action={addOutcome.bind(null, v.brandSlug, l.id)} submit="Record result">
              <DraftButton action={draftOutcomeAction.bind(null, v.brandSlug, l.id)} label="Draft the result" hint="Fills the form from the figures above and their warnings." />
              <div className="row">
                <Field label="Result" name="result">
                  <select id="result" name="result" defaultValue="" required>
                    <option value="" disabled>Choose…</option>
                    <option value="gain">Gain</option><option value="decline">Decline</option><option value="flat">No clear change</option><option value="inconclusive">Inconclusive</option>
                  </select>
                </Field>
                <Field label="How strong is the evidence" name="strength">
                  <select id="strength" name="strength" defaultValue="" required>
                    <option value="" disabled>Choose…</option>
                    <option value="strong">Strong</option><option value="moderate">Moderate</option><option value="weak">Weak</option>
                  </select>
                </Field>
              </div>
              <Field label="What happened" name="summary"><textarea id="summary" name="summary" required maxLength={3000} style={{ minHeight: 80 }} defaultValue={report.change && report.baseline && report.current ? `${report.metric} went from ${n(report.baseline.total)} to ${n(report.current.total)}${report.change.percent !== null ? ` (${report.change.percent >= 0 ? "+" : ""}${report.change.percent.toFixed(1)}%)` : ""} between ${fd(report.baseline.from)} and ${fd(report.current.to)}.` : ""} /></Field>
              <Field label="Caveats" name="caveat" optional hint="Anything else that changed at the same time, too little data, and so on."><textarea id="caveat" name="caveat" maxLength={2000} style={{ minHeight: 60 }} defaultValue={report.flags.filter((f) => ["volume", "overlap", "tracking", "short"].includes(f.kind)).map((f) => f.text).join(" ")} /></Field>
              <div className="row">
                <Field label="Before" name="baseline" optional><input id="baseline" name="baseline" type="text" maxLength={100} /></Field>
                <Field label="After" name="current" optional><input id="current" name="current" type="text" maxLength={100} /></Field>
              </div>
              <Field label="Reviewed on" name="reviewedOn"><input id="reviewedOn" name="reviewedOn" type="date" max={toDay(t)} defaultValue={toDay(t)} required /></Field>
            </ActionForm>
          </div>
        ) : <p className="muted small">Record the release date first.</p>}
      </Section>
    </>
  );
}
