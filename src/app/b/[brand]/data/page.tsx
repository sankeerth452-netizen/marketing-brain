import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Day, Field, PageHead, Pill, Progress, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { isBrandLead, isBrandStaff } from "@/lib/access/viewer";
import { claudeAvailable, MODEL } from "@/lib/ai/claude";
import { googleAccountEmail } from "@/lib/analytics/google";
import { formatDay, toDay } from "@/lib/dates";
import { listSources, SOURCE_LABEL } from "@/lib/data/analytics";
import { assistantFreshness } from "@/lib/data/brandAssistant";
import { addDays, today as todayOf } from "@/lib/data/shared";
import { aiMonthlyLimitUsd, aiSpendThisMonthUsd, usageSummary } from "@/lib/data/usage";
import { connectSource, importAssistant, noteTracking, refreshSource } from "./actions";

export const metadata: Metadata = { title: "Data sources" };

const FEATURE: Record<string, string> = { chat_facts: "Brand chat (shared facts)", chat_answer: "Brand chat (answers)", brief_import: "Reading briefs", similar_work: "Similar-work check", weekly_briefing: "Weekly briefing", proposal_draft: "Proposal drafts", result_draft: "Result drafts", report_draft: "Report summary drafts" };

export default async function DataPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  if (!isBrandStaff(v)) notFound();
  const t = todayOf(v);
  const [sources, assistant, usage] = await Promise.all([listSources(v), assistantFreshness(v), isBrandLead(v) ? usageSummary(v, addDays(t, -30)) : Promise.resolve([])]);
  const totalCost = usage.reduce((n, u) => n + u.costMicros, 0) / 1_000_000;
  const [monthSpend, monthLimit] = [isBrandLead(v) ? await aiSpendThisMonthUsd(v.brandId) : 0, aiMonthlyLimitUsd()];
  const google = googleAccountEmail();
  return (
    <>
      <PageHead title="Data sources" sub="Where launch results come from, and the signals imported from the Brand Assistant." />

      <Section title="Website figures">
        <div className="stack">
          {sources.map((s) => {
            const last = s.runs[0];
            return (
              <div key={s.id} className="card">
                <div className="actions" style={{ justifyContent: "space-between" }}>
                  <div>
                    <strong>{SOURCE_LABEL[s.kind]}</strong> <span className="muted small">{s.property}</span>
                    <div className="meta-line">
                      {s.status === "ok" ? <Pill tone="good">Working</Pill> : <Pill tone="bad">Problem</Pill>}
                      <span>Figures up to <Day d={s.dataThrough} today={t} /></span>
                      {s.lastSuccessAt && <span>last refreshed <Day d={s.lastSuccessAt} today={t} /></span>}
                    </div>
                  </div>
                  <ActionForm action={refreshSource.bind(null, v.brandSlug, s.id)} submit="Refresh now" pending="Refreshing…" className="actions" buttonClass="btn secondary" />
                </div>
                {s.lastError && <p className="callout warn small" style={{ marginTop: 10 }}>{s.lastError}</p>}
                {s.gaps.length > 0 && <p className="small" style={{ marginTop: 8 }}>Missing days in the last 30: {s.gaps.slice(0, 8).map((g) => formatDay(new Date(`${g}T00:00:00Z`), t)).join(", ")}{s.gaps.length > 8 ? ` and ${s.gaps.length - 8} more` : ""}.</p>}
                {s.kind === "sample" && <p className="small muted" style={{ marginTop: 8 }}>These are made-up figures so you can see how results work. Connect Google Analytics or Search Console for real ones.</p>}
                {last && <p className="small muted" style={{ marginTop: 6 }}>Last run: {last.status}, {last.rows.toLocaleString("en-AU")} rows for {formatDay(last.fromDay, t)} to {formatDay(last.toDay, t)}.</p>}
                <details className="more" style={{ marginTop: 10 }}>
                  <summary>Tracking changes ({s.notes.length})</summary>
                  <ul className="list-plain">
                    {s.notes.map((n) => <li key={n.id}><Day d={n.day} today={t} />: {n.note}</li>)}
                  </ul>
                  <ActionForm action={noteTracking.bind(null, v.brandSlug, s.id)} submit="Add note" className="fields">
                    <div className="row">
                      <Field label="Date" name="day"><input id="day" name="day" type="date" required max={toDay(t)} /></Field>
                      <Field label="What changed in tracking" name="note"><input id="note" name="note" type="text" required maxLength={500} placeholder="e.g. Cookie banner changed" /></Field>
                    </div>
                  </ActionForm>
                </details>
              </div>
            );
          })}
          {sources.length === 0 && <p className="muted small">No sources connected.</p>}
        </div>
        <details className="card more" style={{ marginTop: 12 }}>
          <summary>Connect a source</summary>
          {google ? (
            <p className="small" style={{ marginBottom: 10 }}>First give <strong>{google}</strong> read access: in Google Analytics as a Viewer on the property, and in Search Console as a user on the site.</p>
          ) : (
            <p className="callout warn small" style={{ marginBottom: 10 }}>Google isn&apos;t set up on this server yet. An administrator adds a Google service-account key to the server settings; you then give that account read access to your Analytics property and Search Console site.</p>
          )}
          <ActionForm action={connectSource.bind(null, v.brandSlug)} submit="Connect">
            <div className="row">
              <Field label="Source" name="kind">
                <select id="kind" name="kind" defaultValue="ga4"><option value="ga4">Google Analytics 4</option><option value="search_console">Google Search Console</option><option value="sample">Sample figures (for trying it out)</option></select>
              </Field>
              <Field label="Property ID or site" name="property" hint="GA4: the number, like 312345678. Search Console: https://www.example.com/ or sc-domain:example.com."><input id="property" name="property" type="text" required maxLength={300} /></Field>
            </div>
          </ActionForm>
        </details>
      </Section>

      <Section title="Brand Assistant signals">
        <div className="card">
          <dl className="kv">
            <dt>Imported records</dt><dd>{assistant.count}</dd>
            <dt>Last import</dt><dd><Day d={assistant.lastImportAt} today={t} /></dd>
            <dt>Dataset version</dt><dd>{assistant.datasetVersion ?? "none yet"}</dd>
            <dt>Newest signal</dt><dd><Day d={assistant.newestObservation} today={t} /></dd>
          </dl>
          <p className="small muted" style={{ marginTop: 10 }}>Signals arrive as shared updates on the brand&apos;s channels, each with its evidence link and dataset version. Importing the same record again updates it rather than adding a copy. A feed is pulled each night if one is set up.</p>
          <details className="more" style={{ marginTop: 10 }}>
            <summary>Import a file</summary>
            <ActionForm action={importAssistant.bind(null, v.brandSlug)} submit="Import" pending="Importing…">
              <Field label="JSON file from the Brand Assistant" name="file" optional><input id="file" name="file" type="file" accept=".json,application/json" /></Field>
              <Field label="Or paste the JSON" name="text" optional><textarea id="text" name="text" maxLength={2000000} style={{ minHeight: 100 }} /></Field>
            </ActionForm>
          </details>
        </div>
      </Section>

      {isBrandLead(v) && (
        <Section title="AI use in the last 30 days">
          <div className="card">
            {!claudeAvailable() ? <p className="small muted">Claude isn&apos;t connected, so the briefing, drafts, chat and brief reading use simple rules and cost nothing. Once it&apos;s connected, each brand has a monthly limit of US${monthLimit.toFixed(0)}; past it, features go back to simple rules until the next month.</p> : (
              <>
                <p className="small muted" style={{ marginBottom: 8 }}>Model: {MODEL}. Estimated cost: US${totalCost.toFixed(2)}.</p>
                <p className="small" style={{ marginBottom: 6 }}>This month: US${monthSpend.toFixed(2)} of the US${monthLimit.toFixed(0)} monthly limit.{monthSpend >= monthLimit ? " The limit is reached, so features use simple rules until next month." : ""}</p>
                <Progress value={Math.min(1, monthSpend / monthLimit)} label="This month's AI spend against the limit" />
                <table className="list">
                  <thead><tr><th>Feature</th><th>Uses</th><th>Estimated cost</th></tr></thead>
                  <tbody>
                    {usage.map((u) => <tr key={u.feature}><td>{FEATURE[u.feature] ?? u.feature}</td><td>{u.calls}</td><td>US${(u.costMicros / 1_000_000).toFixed(2)}</td></tr>)}
                    {usage.length === 0 && <tr><td colSpan={3} className="muted">None yet.</td></tr>}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </Section>
      )}
    </>
  );
}
