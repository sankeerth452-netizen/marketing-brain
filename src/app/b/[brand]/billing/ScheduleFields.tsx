import { Field } from "@/components/ui";

type Opt = { id: string; name: string };
export type ScheduleValues = { label?: string; kind?: string; payer?: string; agencyId?: string; channelId?: string; currency?: string; amount?: string; cadence?: string; startsOn?: string; endsOn?: string; nextInvoiceOn?: string; paymentTermsDays?: string; planned?: string; actual?: string };

/** The fields of a fee or media-spend schedule. */
export function ScheduleFields({ agencies, channels, values = {}, pickAgency }: { agencies: Opt[]; channels: Opt[]; values?: ScheduleValues; pickAgency: boolean }) {
  return (
    <>
      <Field label="Name" name="label"><input id="label" name="label" type="text" required maxLength={140} defaultValue={values.label} placeholder="e.g. SEO retainer" /></Field>
      <div className="row">
        <Field label="Type" name="kind">
          <select id="kind" name="kind" defaultValue={values.kind ?? "agency_fee"}><option value="agency_fee">Agency fee</option><option value="media_spend">Media spend</option></select>
        </Field>
        <Field label="Who pays" name="payer">
          <select id="payer" name="payer" defaultValue={values.payer ?? "agency_billable"}><option value="agency_billable">Billed by the agency</option><option value="client_paid">Paid by the brand directly (for example ad platforms)</option></select>
        </Field>
      </div>
      <div className="row">
        {pickAgency && (
          <Field label="Agency" name="agencyId" optional>
            <select id="agencyId" name="agencyId" defaultValue={values.agencyId ?? ""}><option value="">None</option>{agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          </Field>
        )}
        <Field label="Channel" name="channelId" optional>
          <select id="channelId" name="channelId" defaultValue={values.channelId ?? ""}><option value="">None</option>{channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </Field>
      </div>
      <div className="row">
        <Field label="Amount each time" name="amount"><input id="amount" name="amount" type="number" min={0} step="0.01" required defaultValue={values.amount} /></Field>
        <Field label="Currency" name="currency"><input id="currency" name="currency" type="text" maxLength={3} defaultValue={values.currency ?? "AUD"} /></Field>
        <Field label="How often" name="cadence">
          <select id="cadence" name="cadence" defaultValue={values.cadence ?? "monthly"}><option value="monthly">Monthly</option><option value="annual">Yearly</option><option value="one_off">One-off</option></select>
        </Field>
      </div>
      <div className="row">
        <Field label="Starts" name="startsOn"><input id="startsOn" name="startsOn" type="date" required defaultValue={values.startsOn} /></Field>
        <Field label="Ends" name="endsOn" optional><input id="endsOn" name="endsOn" type="date" defaultValue={values.endsOn} /></Field>
      </div>
      <div className="row">
        <Field label="Next invoice date" name="nextInvoiceOn" optional hint="Only for fees the agency bills. Invoice drafts are made from this date."><input id="nextInvoiceOn" name="nextInvoiceOn" type="date" defaultValue={values.nextInvoiceOn} /></Field>
        <Field label="Payment terms (days)" name="paymentTermsDays"><input id="paymentTermsDays" name="paymentTermsDays" type="number" min={0} max={120} defaultValue={values.paymentTermsDays ?? "14"} /></Field>
      </div>
      <div className="row">
        <Field label="Media: planned this month" name="planned" optional><input id="planned" name="planned" type="number" min={0} step="0.01" defaultValue={values.planned} /></Field>
        <Field label="Media: actually spent" name="actual" optional><input id="actual" name="actual" type="number" min={0} step="0.01" defaultValue={values.actual} /></Field>
      </div>
    </>
  );
}
