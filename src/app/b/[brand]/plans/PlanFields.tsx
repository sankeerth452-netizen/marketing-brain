import type { ChannelPlanVersion } from "@prisma/client";
import { Field } from "@/components/ui";
import { toDay } from "@/lib/dates";

type Props = {
  current?: ChannelPlanVersion;
  messages: { lineageId: string; title: string }[];
  people: { id: string; name: string; agencyName: string | null }[];
  defaults?: { startsOn?: string; endsOn?: string; launchOn?: string };
  requireNote?: boolean;
};

/** The fields of a channel plan: objective, audience, message, timing, assets, owner. */
export function PlanFields({ current, messages, people, defaults, requireNote }: Props) {
  const d = (x: Date | null | undefined) => (x ? toDay(x) : "");
  return (
    <>
      <Field label="Plan title" name="title"><input id="title" name="title" type="text" required maxLength={140} defaultValue={current?.title} /></Field>
      <Field label="Objective" name="objective"><input id="objective" name="objective" type="text" required maxLength={500} defaultValue={current?.objective} /></Field>
      <Field label="Who it's for" name="audience"><input id="audience" name="audience" type="text" required maxLength={300} defaultValue={current?.audience} /></Field>
      <div className="row">
        <Field label="Approved brand message" name="messageLineageId" hint="Pick one of the brand's approved messages where you can.">
          <select id="messageLineageId" name="messageLineageId" defaultValue={current?.messageLineageId ?? ""}>
            <option value="">None of these (write your own)</option>
            {messages.map((m) => <option key={m.lineageId} value={m.lineageId}>{m.title}</option>)}
          </select>
        </Field>
        <Field label="Message in your words" name="message" hint="Used only when no approved message is picked.">
          <input id="message" name="message" type="text" required maxLength={300} defaultValue={current?.message} />
        </Field>
      </div>
      <Field label="Brief" name="brief" optional><textarea id="brief" name="brief" maxLength={5000} defaultValue={current?.brief} /></Field>
      <Field label="Assets" name="assets" optional hint="What you'll produce or need, e.g. three 15-second videos."><input id="assets" name="assets" type="text" maxLength={1000} defaultValue={current?.assets} /></Field>
      <div className="row">
        <Field label="Starts" name="startsOn"><input id="startsOn" name="startsOn" type="date" required defaultValue={d(current?.startsOn) || defaults?.startsOn} /></Field>
        <Field label="Ends" name="endsOn"><input id="endsOn" name="endsOn" type="date" required defaultValue={d(current?.endsOn) || defaults?.endsOn} /></Field>
      </div>
      <div className="row">
        <Field label="Launch date" name="launchOn" optional><input id="launchOn" name="launchOn" type="date" defaultValue={d(current?.launchOn) || defaults?.launchOn} /></Field>
        <Field label="Status" name="status">
          <select id="status" name="status" defaultValue={current?.status ?? "planned"}>
            <option value="planned">Planned</option>
            <option value="live">Live</option>
            <option value="reviewed">Reviewed</option>
          </select>
        </Field>
      </div>
      <Field label="Owner" name="ownerId">
        <select id="ownerId" name="ownerId" defaultValue={current?.ownerId ?? ""}>
          <option value="">Me</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.agencyName ? ` (${p.agencyName})` : " (brand team)"}</option>)}
        </select>
      </Field>
      <Field label="What changed" name="changeNote" optional={!requireNote} hint="Shown to the other teams in the plan's history.">
        <input id="changeNote" name="changeNote" type="text" maxLength={500} required={requireNote} />
      </Field>
    </>
  );
}
