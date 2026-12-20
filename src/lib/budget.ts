// Budget scenarios: what adding or cutting media spend might do to contribution, under the
// assumptions the person types in. Nothing is read from the database and nothing is saved, so the
// calculator never reveals anyone's fees or spend.
import { z } from "zod";

export type ChannelRate = { name: string; /** Contribution before media cost, per A$1 of extra spend. */ perDollar: number };
export type ScenarioInput = { mode: "add" | "cut"; amount: number; channels: ChannelRate[] };
export type Allocation = { name: string; amount: number };
export type Scenario = { name: string; allocations: Allocation[]; /** Contribution change after the media cost itself. */ net: number };

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Every channel on its own, plus an even split, ranked best first.
 * Adding A$1 to a channel that returns A$1.30 of contribution leaves A$0.30; cutting A$1 from it loses that A$0.30.
 */
export function compareScenarios({ mode, amount, channels }: ScenarioInput): Scenario[] {
  const sign = mode === "add" ? 1 : -1;
  const shares: { name: string; weights: number[] }[] = [
    ...channels.map((c, i) => ({ name: `${c.name} only`, weights: channels.map((_, j) => (i === j ? 1 : 0)) })),
    { name: "Even split", weights: channels.map(() => 1 / channels.length) },
  ];
  return shares
    .map(({ name, weights }) => {
      const allocations = channels.map((c, i) => ({ name: c.name, amount: cents(amount * weights[i]) }));
      const net = cents(sign * channels.reduce((n, c, i) => n + amount * weights[i] * (c.perDollar - 1), 0));
      return { name, allocations, net };
    })
    .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
}

const rate = z.coerce.number({ error: "Enter the contribution for each A$1." }).min(0, "Contribution can't be negative.").max(50, "That return looks too high to be right.");

export const scenarioInput = z
  .object({
    mode: z.enum(["add", "cut"]).default("add"),
    amount: z.coerce.number({ error: "Enter the budget change." }).gt(0, "Enter a budget change above zero.").max(100_000_000),
    names: z.array(z.string().trim().max(60)),
    rates: z.array(z.string()),
  })
  .transform((x, ctx) => {
    const channels: ChannelRate[] = [];
    x.names.forEach((name, i) => {
      const raw = x.rates[i] ?? "";
      if (!name && raw.trim() === "") return;
      if (!name) {
        ctx.addIssue({ code: "custom", message: "Name every channel you give a figure for." });
        return;
      }
      const r = rate.safeParse(raw);
      if (!r.success) ctx.addIssue({ code: "custom", message: `${name}: ${r.error.issues[0].message}` });
      else channels.push({ name, perDollar: r.data });
    });
    if (channels.length < 2) ctx.addIssue({ code: "custom", message: "Compare at least two channels." });
    return { mode: x.mode, amount: x.amount, channels };
  });
