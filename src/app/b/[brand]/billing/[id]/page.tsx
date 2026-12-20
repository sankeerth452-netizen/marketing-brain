import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/ActionForm";
import { Day, Field, PageHead, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can, isBrandStaff } from "@/lib/access/viewer";
import { toDay } from "@/lib/dates";
import { CADENCE_LABEL, ledger, money, PAYER_LABEL } from "@/lib/data/billing";
import { appointedAgencies } from "@/lib/data/channels";
import { brandChannels, namesFor, today as todayOf, dayOf } from "@/lib/data/shared";
import { editSchedule } from "../actions";
import { ScheduleFields } from "../ScheduleFields";

export const metadata: Metadata = { title: "Billing schedule" };

const dollars = (c: number | null) => (c === null ? undefined : (c / 100).toFixed(2));

export default async function SchedulePage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const l = await ledger(v);
  const s = l?.schedules.find((x) => x.id === id);
  if (!s) notFound();
  const t = todayOf(v);
  const editor = can(v, "edit_finance");
  const [agencies, channels, names] = await Promise.all([editor ? appointedAgencies(v) : [], editor ? brandChannels(v) : [], namesFor(v, s.history.map((h) => h.changedById))]);
  return (
    <>
      <PageHead title={s.label} sub={`${money(s.amountCents, s.currency)} ${CADENCE_LABEL[s.cadence].toLowerCase()} · ${PAYER_LABEL[s.payer]}`} back={{ href: `/b/${v.brandSlug}/billing`, label: "Billing" }} />
      <div className="card">
        <dl className="kv">
          <dt>Agency</dt><dd>{s.agency?.name ?? "None"}</dd>
          <dt>Channel</dt><dd>{s.channel?.name ?? "None"}</dd>
          <dt>Runs</dt><dd><Day d={s.startsOn} today={t} /> to {s.endsOn ? <Day d={s.endsOn} today={t} /> : "ongoing"}</dd>
          <dt>Next invoice</dt><dd><Day d={s.nextInvoiceOn} today={t} /></dd>
          <dt>Payment terms</dt><dd>{s.paymentTermsDays} days</dd>
          {s.kind === "media_spend" && <><dt>Planned / spent</dt><dd>{s.plannedCents !== null ? money(s.plannedCents, s.currency) : "not set"} / {s.actualCents !== null ? money(s.actualCents, s.currency) : "not set"}</dd></>}
        </dl>
      </div>
      <Section title="History">
        <div className="card">
          <ul className="list-plain">
            {s.history.map((h) => <li key={h.id}>{h.summary}<div className="meta-line"><Day d={dayOf(v, h.createdAt)} today={t} /> · {names.get(h.changedById) ?? "someone"}</div></li>)}
          </ul>
        </div>
      </Section>
      {editor && (
        <Section title="Change it">
          <details className="card more">
            <summary>Edit this schedule</summary>
            <ActionForm action={editSchedule.bind(null, v.brandSlug, s.id)} submit="Save changes">
              <ScheduleFields agencies={agencies} channels={channels} pickAgency={isBrandStaff(v)} values={{ label: s.label, kind: s.kind, payer: s.payer, agencyId: s.agencyId ?? undefined, channelId: s.channelId ?? undefined, currency: s.currency, amount: dollars(s.amountCents), cadence: s.cadence, startsOn: toDay(s.startsOn), endsOn: s.endsOn ? toDay(s.endsOn) : undefined, nextInvoiceOn: s.nextInvoiceOn ? toDay(s.nextInvoiceOn) : undefined, paymentTermsDays: String(s.paymentTermsDays), planned: dollars(s.plannedCents), actual: dollars(s.actualCents) }} />
              <Field label="What changed" name="summary"><input id="summary" name="summary" type="text" required maxLength={300} placeholder="e.g. Retainer raised from July" /></Field>
            </ActionForm>
          </details>
        </Section>
      )}
    </>
  );
}
