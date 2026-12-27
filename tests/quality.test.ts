// How good the AI is, on the scored questions in evals/. `npm run eval` prints the full report.
import { mkdirSync, writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { scoreAll, show, type Tally } from "../evals/score";
import { seedLivedIn } from "../prisma/livedIn";
import { freshWorld } from "./helpers";

let s: Awaited<ReturnType<typeof scoreAll>>;

beforeAll(async () => {
  await freshWorld();
  await seedLivedIn(db);
  s = await scoreAll();
  if (process.env.EVAL_REPORT) {
    const block = (name: string, x: { tallies: Tally[]; pointsPerAnswer: number }) => [name, ...x.tallies.map(show), `    points per answer: ${x.pointsPerAnswer.toFixed(1)}`, ""];
    const misses = (name: string, x: { tallies: Tally[] }) => [`Missed: ${name}`, ...x.tallies.flatMap((t) => (t.failures.length ? [`- ${t.name}`, ...t.failures.map((f) => `    ${f}`)] : [])), ""];
    // The unseen set shows only totals, so nobody tunes to it by accident.
    const out = [...block("Practice questions", s.practice), ...block("Wide practice set", s.wide), ...block("Second set", s.second), ...block("Third set", s.third), ...block("Unseen set (totals only)", s.unseen), ...misses("practice", s.practice), ...misses("wide practice set", s.wide), ...misses("second set", s.second), ...misses("third set", s.third)].join("\n");
    mkdirSync("evals/results", { recursive: true });
    writeFileSync(`evals/results/${process.env.EVAL_NAME ?? "latest"}.txt`, `${out}\n`);
    console.log(out);
  }
}, 300_000);

/** The share passed, by the start of the measure's name. */
const share = (set: { tallies: Tally[] }, name: string) => {
  const t = set.tallies.find((x) => x.name.startsWith(name))!;
  return t.passed / t.of;
};

// Floors sit a little under the scores when they were set, so a change that makes the AI worse fails here.
describe("AI quality on the demo data", () => {
  it("answers practice questions from the right records", () => {
    for (const set of [s.practice, s.wide, s.second]) {
      expect(share(set, "Brand chat: right record")).toBeGreaterThanOrEqual(0.93);
      expect(share(set, "Brand chat: the answer states")).toBeGreaterThanOrEqual(0.93);
      expect(share(set, "Brand chat: says so")).toBe(1);
    }
  });
  it("answers questions it was never tuned on", () => {
    expect(share(s.unseen, "Brand chat: right record")).toBeGreaterThanOrEqual(0.75);
    expect(share(s.unseen, "Brand chat: the answer states")).toBeGreaterThanOrEqual(0.75);
    expect(share(s.unseen, "Brand chat: says so")).toBeGreaterThanOrEqual(0.8);
  });
  it("finds work done before, without false alerts", () => {
    for (const set of [s.practice, s.second, s.third, s.unseen]) {
      expect(share(set, "Done before: right")).toBeGreaterThanOrEqual(0.9);
      expect(share(set, "Done before: no false")).toBe(1);
      expect(share(set, "Search")).toBeGreaterThanOrEqual(0.9);
    }
  });
  it("suggests findings that suit the plan", () => {
    expect(share(s.practice, "Suggestions: findings")).toBeGreaterThanOrEqual(0.85);
    expect(share(s.practice, "Suggestions: plans")).toBeGreaterThanOrEqual(0.8);
  });
});
