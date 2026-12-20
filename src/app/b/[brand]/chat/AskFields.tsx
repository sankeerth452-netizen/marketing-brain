import { Field } from "@/components/ui";

type Props = {
  perspectives: { id: string | null; name: string }[];
  defaultPerspective: string | null;
  campaigns: { id: string; name: string }[];
  question?: string;
};

/** Question, point of view, campaign and dates for a new conversation. */
export function AskFields({ perspectives, defaultPerspective, campaigns, question }: Props) {
  return (
    <>
      <Field label="Your question" name="question">
        <textarea id="question" name="question" required maxLength={1000} defaultValue={question} placeholder="e.g. What are the other teams seeing that should change my shoot brief?" style={{ minHeight: 80 }} />
      </Field>
      <div className="row">
        <Field label="Answer for" name="channelId" hint="Answers focus on what matters to this channel.">
          <select id="channelId" name="channelId" defaultValue={defaultPerspective ?? ""}>
            {perspectives.map((p) => <option key={p.id ?? "brand"} value={p.id ?? ""}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="Campaign" name="campaignId" optional>
          <select id="campaignId" name="campaignId" defaultValue="">
            <option value="">All campaigns</option>
            {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="row">
        <Field label="Updates from" name="from" optional hint="The last 60 days if empty."><input id="from" name="from" type="date" /></Field>
        <Field label="Updates to" name="to" optional><input id="to" name="to" type="date" /></Field>
      </div>
    </>
  );
}
