import type { Metadata } from "next";
import { Channel, Field, Money, PageHead, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { compareScenarios, scenarioInput } from "@/lib/budget";
import { brandChannels } from "@/lib/data/shared";

export const metadata: Metadata = { title: "Budget scenarios" };

type Props = { params: Promise<{ brand: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const list = (x: string | string[] | undefined) => (Array.isArray(x) ? x : x === undefined ? [] : [x]);
const ROWS = 4;
/** Illustrative starting figures: contribution before media cost per A$1 of extra spend. */
const STARTER: Record<string, string> = { paid_search: "1.30", social: "1.15" };

export default async function BudgetPage({ params, searchParams }: Props) {
  const v = await viewerFor((await params).brand);
  const sp = await searchParams;
  const channels = await brandChannels(v);
  const asked = sp.amount !== undefined;
  const paid = channels.filter((c) => STARTER[c.slug]);
  const names = asked ? list(sp.names) : paid.map((c) => c.name);
  const rates = asked ? list(sp.rates) : paid.map((c) => STARTER[c.slug]);
  const mode = sp.mode === "cut" ? "cut" : "add";
  const amount = asked ? String(sp.amount) : "10000";
  const parsed = asked ? scenarioInput.safeParse({ mode, amount, names, rates }) : null;
  const scenarios = parsed?.success ? compareScenarios(parsed.data) : null;
  const best = scenarios?.[0];
  const slugOf = (name: string) => channels.find((c) => c.name.toLowerCase() === name.toLowerCase())?.slug;

  return (
    <>
      <PageHead title="Budget scenarios" sub="Compare what adding or cutting media spend might do, using your own assumptions. Nothing here is saved and no fees or spend are read from the workspace." />

      <section className="card compose">
        <form method="get" className="fields">
          <fieldset className="segmented" aria-label="Budget change">
            <label className={mode === "add" ? "on" : ""}><input type="radio" name="mode" value="add" defaultChecked={mode === "add"} />Add spend</label>
            <label className={mode === "cut" ? "on" : ""}><input type="radio" name="mode" value="cut" defaultChecked={mode === "cut"} />Cut spend</label>
          </fieldset>
          <Field label="How much (A$)" name="amount"><input id="amount" name="amount" type="number" min={1} step="0.01" required defaultValue={amount} style={{ maxWidth: 220 }} /></Field>
          <div className="rate-grid">
            <span className="rate-head">Channel</span>
            <span className="rate-head">Contribution per A$1 of spend</span>
            {Array.from({ length: ROWS }, (_, i) => (
              <div key={i} className="rate-row">
                <label className="sr-only" htmlFor={`name-${i}`}>Channel {i + 1}</label>
                <input id={`name-${i}`} name="names" type="text" list="brand-channels" maxLength={60} defaultValue={names[i] ?? ""} placeholder={i < 2 ? "Channel" : "Another channel (optional)"} />
                <label className="sr-only" htmlFor={`rate-${i}`}>Contribution per A$1 for channel {i + 1}</label>
                <input id={`rate-${i}`} name="rates" type="number" min={0} max={50} step="0.01" defaultValue={rates[i] ?? ""} placeholder="e.g. 1.20" />
              </div>
            ))}
            <datalist id="brand-channels">{channels.map((c) => <option key={c.id} value={c.name} />)}</datalist>
          </div>
          <p className="hint">Use the extra contribution (before media cost) you&apos;d expect from the next dollar in each channel, not the average so far. A figure above 1.00 means each extra dollar more than pays for itself.</p>
          <div className="actions"><button className="btn" type="submit">Compare</button></div>
        </form>
      </section>

      {parsed && !parsed.success && <p className="notice error" role="alert">{parsed.error.issues[0].message}</p>}

      {scenarios && parsed?.success && (
        <Section title={`What ${mode === "add" ? "adding" : "cutting"} A$${new Intl.NumberFormat("en-AU", { maximumFractionDigits: 2 }).format(parsed.data.amount)} might do`}>
          {best && (
            <p className="callout">
              <strong>{best.name}</strong> {best.net >= 0 ? "adds the most" : "loses the least"}: about <Money cents={Math.round(Math.abs(best.net) * 100)} /> {best.net >= 0 ? "more" : "less"} contribution after the media cost, under these assumptions.
            </p>
          )}
          <div className="card flush">
            <table className="list">
              <thead>
                <tr>
                  <th scope="col">Where the money {mode === "add" ? "goes" : "comes from"}</th>
                  {parsed.data.channels.map((c) => <th key={c.name} scope="col" className="num"><Channel name={c.name} slug={slugOf(c.name)} /></th>)}
                  <th scope="col" className="num">Change in contribution</th>
                </tr>
              </thead>
              <tbody>
                {scenarios.map((s, i) => (
                  <tr key={s.name} className={i === 0 ? "best" : undefined}>
                    <td>{s.name}</td>
                    {s.allocations.map((a) => <td key={a.name} className="num"><Money cents={Math.round(a.amount * 100)} /></td>)}
                    <td className={`num strong ${s.net >= 0 ? "under" : "over"}`}>{s.net >= 0 ? "+" : "−"}<Money cents={Math.round(Math.abs(s.net) * 100)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted" style={{ marginTop: 10 }}>Illustrative. Real returns fall as spend rises, so treat this as a way to compare options, not a forecast.</p>
        </Section>
      )}
    </>
  );
}
