import { Field } from "@/components/ui";

type Props = {
  plans: { id: string; label: string; brief: string }[];
  channels: { id: string; name: string }[];
  owners: { id: string; name: string; lead: boolean }[];
  messages: { lineageId: string; title: string }[];
  sources: { id: string; title: string; channel: string; date: string }[];
  values: { title?: string; rationale?: string; change?: string; targetPlanId?: string; newBrief?: string; newLaunchOn?: string; newMessageLineageId?: string; dueOn?: string; decisionOwnerId?: string; sourceIds?: string[]; receivingChannelIds?: string[] };
  lockPlan?: boolean;
  showOwner?: boolean;
};

/** The fields of a proposal: what, why, which plan, the new wording, sources, who decides, by when. */
export function ProposalFields({ plans, channels, owners, messages, sources, values, lockPlan, showOwner = true }: Props) {
  return (
    <>
      <Field label="The change, in a line" name="title"><input id="title" name="title" type="text" required maxLength={160} defaultValue={values.title} /></Field>
      <Field label="Why" name="rationale" hint="Say what other teams found. The findings you tick below are kept with the proposal.">
        <textarea id="rationale" name="rationale" required maxLength={3000} defaultValue={values.rationale} style={{ minHeight: 90 }} />
      </Field>
      <Field label="What would change" name="change"><textarea id="change" name="change" required maxLength={5000} defaultValue={values.change} style={{ minHeight: 90 }} /></Field>
      {lockPlan ? (
        <input type="hidden" name="targetPlanId" value={values.targetPlanId ?? ""} />
      ) : (
        <Field label="Which plan it changes" name="targetPlanId" optional>
          <select id="targetPlanId" name="targetPlanId" defaultValue={values.targetPlanId ?? ""}>
            <option value="">Not a plan change</option>
            {plans.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </Field>
      )}
      <Field label="The plan's brief with the change written in" name="newBrief" optional hint="If approved, this becomes the plan's brief in a new version.">
        <textarea id="newBrief" name="newBrief" maxLength={5000} defaultValue={values.newBrief ?? plans.find((p) => p.id === values.targetPlanId)?.brief} />
      </Field>
      <div className="row">
        <Field label="New launch date" name="newLaunchOn" optional><input id="newLaunchOn" name="newLaunchOn" type="date" defaultValue={values.newLaunchOn} /></Field>
        <Field label="Switch to an approved message" name="newMessageLineageId" optional>
          <select id="newMessageLineageId" name="newMessageLineageId" defaultValue={values.newMessageLineageId ?? ""}>
            <option value="">Keep the current message</option>
            {messages.map((m) => <option key={m.lineageId} value={m.lineageId}>{m.title}</option>)}
          </select>
        </Field>
      </div>
      {sources.length > 0 && (
        <fieldset className="field">
          <legend>Findings it&apos;s based on</legend>
          <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--line)", borderRadius: 8, padding: "6px 10px" }}>
            {sources.map((s) => (
              <label key={s.id} className="check" style={{ padding: "4px 0" }}>
                <input type="checkbox" name="sourceIds" value={s.id} defaultChecked={values.sourceIds?.includes(s.id)} />
                <span>{s.title} <span className="muted small">· {s.channel}, {s.date}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className="field">
        <legend>Other channels to tell</legend>
        <div className="actions">
          {channels.map((c) => (
            <label key={c.id} className="check"><input type="checkbox" name="receivingChannelIds" value={c.id} defaultChecked={values.receivingChannelIds?.includes(c.id)} /> {c.name}</label>
          ))}
        </div>
      </fieldset>
      <div className="row">
        {showOwner && (
          <Field label="Who decides" name="decisionOwnerId">
            <select id="decisionOwnerId" name="decisionOwnerId" defaultValue={values.decisionOwnerId ?? owners.find((o) => o.lead)?.id}>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}{o.lead ? " (brand lead)" : ""}</option>)}
            </select>
          </Field>
        )}
        <Field label="Decision needed by" name="dueOn" optional hint="Three days from now if left empty."><input id="dueOn" name="dueOn" type="date" defaultValue={values.dueOn} /></Field>
      </div>
    </>
  );
}
