import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can, isBrandStaff } from "@/lib/access/viewer";
import { CADENCE_LABEL, INVOICE_STATUS_LABEL, ledger, money, PAYER_LABEL } from "@/lib/data/billing";
import { appointedAgencies } from "@/lib/data/channels";
import { brandChannels, today as todayOf } from "@/lib/data/shared";
import { addSchedule, draftInvoices, moveInvoice } from "./actions";
import { ScheduleFields } from "./ScheduleFields";

export const metadata: Metadata = { title: "Billing" };

export default async function BillingPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const l = await ledger(v);
  if (!l) notFound();
  const t = todayOf(v);
  const editor = can(v, "edit_finance");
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
