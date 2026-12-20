import type { StrategyItem, StrategyKind } from "@prisma/client";
import { Field } from "@/components/ui";
import { toDay } from "@/lib/dates";
import { STRATEGY_KIND_SINGULAR, STRATEGY_KINDS } from "@/lib/data/strategy";

/** The fields for adding or changing a strategy item. */
export function StrategyFields({ item, today, fixedKind }: { item?: StrategyItem; today: string; fixedKind?: StrategyKind }) {
  return (
    <>
      {fixedKind ? (
        <input type="hidden" name="kind" value={fixedKind} />
      ) : (
        <Field label="What kind of item" name="kind">
          <select id="kind" name="kind" defaultValue={item?.kind ?? ""} required>
            <option value="" disabled>Choose…</option>
            {STRATEGY_KINDS.map((k) => <option key={k} value={k}>{STRATEGY_KIND_SINGULAR[k]}</option>)}
          </select>
        </Field>
      )}
      <Field label="Title" name="title">
        <input id="title" name="title" type="text" required maxLength={200} defaultValue={item?.title} />
      </Field>
      <Field label="Details" name="body" optional>
        <textarea id="body" name="body" maxLength={3000} defaultValue={item?.body} style={{ minHeight: 90 }} />
      </Field>
      <div className="row">
        <Field label="How it's measured" name="metric" optional hint="For goals and success measures.">
          <input id="metric" name="metric" type="text" maxLength={200} defaultValue={item?.metric ?? ""} />
        </Field>
        <Field label="Date it happens" name="happensOn" optional hint="For commercial moments.">
          <input id="happensOn" name="happensOn" type="date" defaultValue={item?.happensOn ? toDay(item.happensOn) : ""} />
        </Field>
      </div>
      <div className="row">
        <Field label="Where we started" name="baseline" optional>
          <input id="baseline" name="baseline" type="text" maxLength={100} defaultValue={item?.baseline ?? ""} />
        </Field>
        <Field label="Target" name="target" optional>
          <input id="target" name="target" type="text" maxLength={100} defaultValue={item?.target ?? ""} />
        </Field>
      </div>
      <div className="row">
        <Field label="Takes effect on" name="effectiveFrom" hint={item ? "Must be after the current version started." : "Leave as today unless it starts later."}>
          <input id="effectiveFrom" name="effectiveFrom" type="date" defaultValue={today} required />
        </Field>
        <div />
      </div>
      <Field label="Why" name="reason" hint="Kept with this version, so the team can see the reasoning later.">
        <textarea id="reason" name="reason" required maxLength={1000} style={{ minHeight: 70 }} />
      </Field>
    </>
  );
}
