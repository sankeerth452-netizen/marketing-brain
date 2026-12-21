import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Channel, Day, Field, Money, MonthBar, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can, isBrandStaff } from "@/lib/access/viewer";
import { CADENCE_LABEL, INVOICE_STATUS_LABEL, ledger, money, PAYER_LABEL } from "@/lib/data/billing";
import { appointedAgencies } from "@/lib/data/channels";
import { brandChannels, today as todayOf } from "@/lib/data/shared";
import { formatMonth, monthStart, parseMonth, toMonth } from "@/lib/dates";
import { postableChannels } from "@/lib/data/channels";
import { costTrend, listChannelMonths } from "@/lib/data/spend";
import { addChannelMonthAction, addSchedule, draftInvoices, moveInvoice, updateChannelMonthAction } from "./actions";
import { ScheduleFields } from "./ScheduleFields";
import { CostChart } from "@/components/charts";

export const metadata: Metadata = { title: "Billing" };

const Variance = ({ cents }: { cents: number }) =>
  cents === 0 ? <span className="muted">On plan</span> : <span className={cents > 0 ? "over" : "under"}><Money cents={Math.abs(cents)} /> {cents > 0 ? "over" : "under"}</span>;

export default async function BillingPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ month?: string; edit?: string }> }) {
  const v = await viewerFor((await params).brand);
  const l = await ledger(v);
  if (!l) notFound();
  const t = todayOf(v);
  const editor = can(v, "edit_finance");
  const sp = await searchParams;
  const month = parseMonth(sp.month) ?? monthStart(t);
  const costs = (await listChannelMonths(v, month))!;
  const trend = (await costTrend(v, 7, monthStart(t))) ?? [];
  const editing = editor ? costs.rows.find((c) => c.id === sp.edit) : undefined;
  const costChannels = can(v, "edit_finance") ? (isBrandStaff(v) ? await brandChannels(v) : await postableChannels(v)) : [];
  const [agencies, channels] = editor ? await Promise.all([appointedAgencies(v), brandChannels(v)]) : [[], []];
  const b = `/b/${v.brandSlug}`;
  const invoices = l.schedules.flatMap((s) => s.invoices.map((i) => ({ ...i, schedule: s }))).sort((a, z) => +z.occurrenceOn - +a.occurrenceOn);
  const cur = l.schedules[0]?.currency ?? "AUD";
  return (
    <>
      <PageHead title="Billing" sub={v.agencyId ? `${v.agencyName}'s fees and invoices for this brand. Only people with billing access can see this page.` : "Agency fees, media spend and invoices. Only people with billing access can see this page, and it is never used by Brand chat."} />
      <div className="stats card">
        <div><div className="stat-label">Agency fees a month</div><div className="stat">{money(l.totals.agencyMonthly, cur)}</div><div className="small muted">yearly fees spread by month</div></div>
        <div><div className="stat-label">Media spend planned</div><div className="stat">{money(l.totals.mediaPlanned, cur)}</div><div className="small muted">spent so far {money(l.totals.mediaActual, cur)}</div></div>
        <div><div className="stat-label">Total a month</div><div className="stat">{money(l.totals.investmentMonthly, cur)}</div><div className="small muted">fees plus media, whoever pays it</div></div>
        <div><div className="stat-label">One-off fees</div><div className="stat">{money(l.totals.oneOff, cur)}</div></div>
      </div>

      {trend.length > 1 && (
        <Section title="Costs, month by month">
          <div className="card">
            <CostChart points={trend.map((x) => ({ label: x.month.toLocaleDateString("en-AU", { timeZone: "UTC", month: "short" }), planned: x.plannedCents / 100, actual: x.actualCents / 100, fee: x.feeCents / 100 }))} />
          </div>
        </Section>
      )}

      <Section title={`Monthly channel costs, ${formatMonth(month)}`}>
        <div id="costs" />
        <MonthBar month={month} />
        <div className="card flush">
          <table className="list costs">
            <thead><tr><th scope="col">Channel</th><th scope="col" className="num">Agency fee</th><th scope="col" className="num">Media plan</th><th scope="col" className="num">Media actual</th><th scope="col" className="num">Against plan</th><th scope="col" className="num">Total cost</th>{editor && <th scope="col"><span className="sr-only">Change</span></th>}</tr></thead>
            <tbody>
              {costs.rows.map((c) => (
                <tr key={c.id}>
                  <td><Channel name={c.channel.name} slug={c.channel.slug} /><div className="small muted">{c.agency?.name ?? "Brand team"}{c.mediaPayer === "agency_billable" ? " · media billed by the agency" : ""}</div></td>
                  <td className="num"><Money cents={c.feeCents} /></td>
                  <td className="num"><Money cents={c.plannedCents} /></td>
                  <td className="num"><Money cents={c.actualCents} /></td>
                  <td className="num"><Variance cents={c.actualCents - c.plannedCents} /></td>
                  <td className="num strong"><Money cents={c.feeCents + c.actualCents} /></td>
                  {editor && <td className="row-action"><Link href={`?month=${toMonth(month)}&edit=${c.id}#edit-costs`} aria-label={`Change ${c.channel.name} costs`}>Change</Link></td>}
                </tr>
              ))}
              {costs.rows.length > 0 && (
                <tr className="total">
                  <td>Total</td>
                  <td className="num"><Money cents={costs.totals.feeCents} /></td>
                  <td className="num"><Money cents={costs.totals.plannedCents} /></td>
                  <td className="num"><Money cents={costs.totals.actualCents} /></td>
                  <td className="num"><Variance cents={costs.totals.varianceCents} /></td>
                  <td className="num strong"><Money cents={costs.totals.totalCents} /></td>
                  {editor && <td />}
                </tr>
              )}
              {costs.rows.length === 0 && <tr><td colSpan={editor ? 7 : 6} className="muted">No channel costs recorded for {formatMonth(month)}.</td></tr>}
            </tbody>
          </table>
        </div>
        {editing && (
          <section id="edit-costs" className="card compose" style={{ marginTop: 14 }}>
            <div className="section-head"><h3>Change <Channel name={editing.channel.name} slug={editing.channel.slug} /> costs for {formatMonth(month)}</h3><Link href={`?month=${toMonth(month)}#costs`}>Cancel</Link></div>
            <ActionForm action={updateChannelMonthAction.bind(null, v.brandSlug, editing.id)} submit="Save costs">
              <div className="row three">
                <Field label="Agency fee (A$)" name="ed-fee"><input id="ed-fee" name="fee" type="number" min={0} step="0.01" required defaultValue={editing.feeCents / 100} /></Field>
                <Field label="Media plan (A$)" name="ed-planned"><input id="ed-planned" name="planned" type="number" min={0} step="0.01" required defaultValue={editing.plannedCents / 100} /></Field>
                <Field label="Media actual (A$)" name="ed-actual"><input id="ed-actual" name="actual" type="number" min={0} step="0.01" required defaultValue={editing.actualCents / 100} /></Field>
              </div>
              <Field label="Media paid by" name="ed-payer">
                <select id="ed-payer" name="mediaPayer" defaultValue={editing.mediaPayer}>
                  <option value="client_paid">The brand, directly</option>
                  <option value="agency_billable">The agency, then billed</option>
                </select>
              </Field>
            </ActionForm>
          </section>
        )}
        <p className="small muted" style={{ marginTop: 10 }}>Total cost is the agency fee plus actual media spend, whoever pays it. Media paid directly by the brand never goes on an agency invoice.</p>
        {editor && costChannels.length > 0 && (
          <details className="card more" style={{ marginTop: 14 }}>
            <summary>Add a channel&apos;s costs for a month</summary>
            <ActionForm action={addChannelMonthAction.bind(null, v.brandSlug)} submit="Add costs">
              <input type="hidden" name="key" value={randomUUID()} />
              <div className="row">
                <Field label="Channel" name="cm-channel">
                  <select id="cm-channel" name="channelId" required defaultValue="">
                    <option value="" disabled>Choose a channel</option>
                    {costChannels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
                <Field label="Month" name="cm-month"><input id="cm-month" name="month" type="month" required defaultValue={toMonth(month)} /></Field>
              </div>
              <div className="row three">
                <Field label="Agency fee (A$)" name="cm-fee"><input id="cm-fee" name="fee" type="number" min={0} step="0.01" required defaultValue={0} /></Field>
                <Field label="Media plan (A$)" name="cm-planned"><input id="cm-planned" name="planned" type="number" min={0} step="0.01" required defaultValue={0} /></Field>
                <Field label="Media actual (A$)" name="cm-actual"><input id="cm-actual" name="actual" type="number" min={0} step="0.01" required defaultValue={0} /></Field>
              </div>
              <Field label="Media paid by" name="cm-payer">
                <select id="cm-payer" name="mediaPayer" defaultValue="client_paid">
                  <option value="client_paid">The brand, directly</option>
                  <option value="agency_billable">The agency, then billed</option>
                </select>
              </Field>
            </ActionForm>
          </details>
        )}
      </Section>

      <Section title="Schedules">
        <table className="list">
          <thead><tr><th>Name</th><th>Agency</th><th>Amount</th><th>Who pays</th><th>Next invoice</th></tr></thead>
          <tbody>
            {l.schedules.map((s) => (
              <tr key={s.id}>
                <td><Link href={`${b}/billing/${s.id}`}>{s.label}</Link><div className="small muted">{s.kind === "media_spend" ? "Media spend" : "Agency fee"}{s.channel && ` · ${s.channel.name}`}{s.endsOn && s.endsOn < t && " · ended"}</div></td>
                <td>{s.agency?.name ?? <span className="muted">brand</span>}</td>
                <td>{money(s.amountCents, s.currency)} <span className="small muted">{CADENCE_LABEL[s.cadence].toLowerCase()}</span></td>
                <td className="small">{PAYER_LABEL[s.payer]}</td>
                <td><Day d={s.nextInvoiceOn} today={t} /></td>
              </tr>
            ))}
            {l.schedules.length === 0 && <tr><td colSpan={5} className="muted">No schedules yet.</td></tr>}
          </tbody>
        </table>
      </Section>

      <Section title="Invoices" action={editor ? <ActionForm action={draftInvoices.bind(null, v.brandSlug)} submit="Make drafts for anything due" className="actions" buttonClass="btn secondary" /> : undefined}>
        <table className="list">
          <thead><tr><th>For</th><th>Period</th><th>Amount</th><th>Due</th><th>Status</th>{editor && <th></th>}</tr></thead>
          <tbody>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td>{i.schedule.label}<div className="small muted">{i.schedule.agency?.name}</div></td>
                <td><Day d={i.occurrenceOn} today={t} /></td>
                <td>{money(i.amountCents, i.currency)}</td>
                <td><Day d={i.dueOn} today={t} />{i.status !== "paid" && i.dueOn < t && <> <Pill tone="bad">Overdue</Pill></>}</td>
                <td><Pill tone={i.status === "paid" ? "good" : i.status === "issued" ? "info" : undefined}>{INVOICE_STATUS_LABEL[i.status]}</Pill></td>
                {editor && (
                  <td>
                    {i.status === "draft" && <ActionForm action={moveInvoice.bind(null, v.brandSlug, i.id, "issued")} submit="Mark issued" className="actions" buttonClass="btn quiet" />}
                    {i.status === "issued" && <ActionForm action={moveInvoice.bind(null, v.brandSlug, i.id, "paid")} submit="Mark paid" className="actions" buttonClass="btn quiet" />}
                  </td>
                )}
              </tr>
            ))}
            {invoices.length === 0 && <tr><td colSpan={editor ? 6 : 5} className="muted">No invoices yet. Drafts are made automatically each night for fees the agency bills.</td></tr>}
          </tbody>
        </table>
      </Section>

      {editor && (
        <Section title="Add a schedule">
          <details className="card more">
            <summary>Add an agency fee or media spend</summary>
            <ActionForm action={addSchedule.bind(null, v.brandSlug)} submit="Add">
              <input type="hidden" name="key" value={randomUUID()} />
              <ScheduleFields agencies={agencies} channels={channels} pickAgency={isBrandStaff(v)} />
            </ActionForm>
          </details>
        </Section>
      )}
    </>
  );
}
