// AI helpers: the weekly briefing, and drafts for a proposal, a launch's result and the monthly report
// summary. Each works two ways. With Claude connected (and the brand under its monthly AI limit),
// Claude writes it from the records listed in the prompt; otherwise plain rules put it together from
// the same records. Either way it only uses what the person asking can see, and a draft is only ever
// filled into a form for a person to check and save: nothing here saves a record on its own.
import { z } from "zod";
import { visibleWhere } from "../access/scope";
import { can, isBrandStaff, type Viewer } from "../access/viewer";
import { askStructured } from "../ai/claude";
import { formatDay, monthStart, toDay } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { launchReport, type LaunchReport } from "./analytics";
import { getPlan } from "./campaigns";
import { getLaunch, RESULT_LABEL } from "./launches";
import { formatOutcome, monthlyReport } from "./review";
import { addDays, today } from "./shared";
import { KIND_LABEL } from "./updates";
import { claudeAllowed, recordUsage, whyNotClaude } from "./usage";
import { weeklyView } from "./weekly";

export type Provider = "claude" | "builtin";
export type Draft = { fields: Record<string, string>; provider: Provider; note: string };

const CLAUDE_NOTE = "Written by Claude from the records. Check it before saving.";
const RULES_NOTE = "Put together from the records. Check it before saving.";
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const firstSentence = (s: string) => clip((s.split(/(?<=[.!?])\s/)[0] ?? s).trim(), 220);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Ask Claude, record the cost, and fall back to `rules` if Claude isn't allowed or fails. */
async function withClaude<T>(v: Viewer, feature: string, rules: () => T | Promise<T>, claude: () => Promise<{ value: T; usage: Parameters<typeof recordUsage>[3] }>): Promise<{ value: T; provider: Provider; note: string }> {
  if (!(await claudeAllowed(v.brandId))) return { value: await rules(), provider: "builtin", note: `${whyNotClaude()} Check it before saving.` };
  try {
    const { value, usage } = await claude();
    await recordUsage(v.brandId, v.userId, feature, usage);
    return { value, provider: "claude", note: CLAUDE_NOTE };
  } catch {
    return { value: await rules(), provider: "builtin", note: "Claude couldn't write this just now, so it was put together with simple rules. Check it before saving." };
  }
}

// ---------- the weekly briefing ----------

export type BriefLink = { label: string; href: string };
export type BriefPoint = { text: string; links: BriefLink[] };
export type Briefing = { headline: string; points: BriefPoint[]; next: BriefPoint[]; provider: Provider; writtenOn: string | null };

type Ref = { ref: string; label: string; href: string; line: string };

/** The records a briefing may draw on: only what this viewer can see, from the last seven days. */
export async function briefingRecords(v: Viewer) {
  const t = today(v);
  const b = `/b/${v.brandSlug}`;
  const [w, fresh] = await Promise.all([
    weeklyView(v),
    db.update.findMany({ where: { AND: [visibleWhere(v), { observedOn: { gte: addDays(t, -7), lte: t } }] }, orderBy: [{ observedOn: "desc" }, { createdAt: "desc" }], take: 20, include: { channel: { select: { name: true } } } }),
  ]);
  const refs: Ref[] = [
    ...fresh.map((u, i) => ({ ref: `U${i + 1}`, label: u.title, href: `${b}/updates/${u.id}`, line: `${KIND_LABEL[u.kind]} from ${u.channel.name}, ${toDay(u.observedOn)}: ${u.title}. ${clip(u.body, 300)}${u.response ? ` Suggested response: ${u.response}` : ""}` })),
    ...w.launches.map((l, i) => ({ ref: `L${i + 1}`, label: l.title, href: l.kind === "plan" ? `${b}/plans/${l.id}` : `${b}/campaigns/${l.id}`, line: `Launching ${toDay(l.on)} (${l.channel}): ${l.title}` })),
    ...w.conflicts.map((c, i) => ({ ref: `C${i + 1}`, label: c.campaignName, href: `${b}/campaigns/${c.campaignId}`, line: `Clash on ${c.campaignName}: ${c.text}` })),
    ...w.decisions.map((d, i) => ({ ref: `D${i + 1}`, label: d.title, href: `${b}/proposals/${d.id}`, line: `Waiting for a decision for ${d.waitingDays} days${d.overdue ? " (past its date)" : ""}: ${d.title}` })),
    ...w.dependencies.filter((d) => d.unassigned || d.overdue).map((d, i) => ({ ref: `N${i + 1}`, label: d.title, href: `${b}/campaigns/${d.campaign.id}`, line: `Need ${d.unassigned ? "with no owner" : "past its date"} on ${d.campaign.name}: ${d.title}` })),
    ...w.reviews.map((l, i) => ({ ref: `R${i + 1}`, label: l.title, href: `${b}/launches/${l.id}`, line: `Result ready to review${l.overdue ? " (past its review date)" : ""}: ${l.title}` })),
    ...w.quiet.filter((q) => q.state !== "fresh").map((q, i) => ({ ref: `Q${i + 1}`, label: q.channelName, href: `${b}/updates?channel=${q.slug}`, line: `${q.channelName} has ${q.state === "missing" ? "not shared any updates" : "not shared an update for a while"}` })),
    ...w.learning.map((u, i) => ({ ref: `X${i + 1}`, label: u.update.title, href: `${b}/learning`, line: `${u.channel.name} used ${u.update.channel.name}'s finding "${u.update.title}": ${u.action}` })),
  ];
  return { t, b, w, fresh, refs };
}

function briefingWithRules(v: Viewer, r: Awaited<ReturnType<typeof briefingRecords>>): Omit<Briefing, "provider" | "writtenOn"> {
  const { t, w, fresh, refs } = r;
  const link = (ref: string) => refs.filter((x) => x.ref === ref).map(({ label, href }) => ({ label, href }));
  const points: BriefPoint[] = [];
  if (fresh.length) {
    const counts = new Map<string, number>();
    for (const u of fresh) counts.set(u.channel.name, (counts.get(u.channel.name) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, z) => z[1] - a[1])[0][0];
    const pick = fresh.findIndex((u) => ["result", "test", "signal"].includes(u.kind));
    const i = pick < 0 ? 0 : pick;
    points.push({ text: `${plural(fresh.length, "new update")} this week, most from ${top}. Worth a look: "${fresh[i].title}" from ${fresh[i].channel.name}.`, links: link(`U${i + 1}`) });
  } else points.push({ text: "No team has shared an update this week.", links: [] });
  if (w.launches.length) {
    const l = w.launches[0];
    points.push({ text: `${plural(w.launches.length, "launch", "launches")} in the next two weeks, starting with ${l.title} (${l.channel}) on ${formatDay(l.on, t)}.`, links: link("L1") });
  }
  if (w.conflicts.length) points.push({ text: `${plural(w.conflicts.length, "clash", "clashes")} to sort out. First: ${w.conflicts[0].text}`, links: link("C1") });
  if (w.decisions.length) {
    const oldest = w.decisions.reduce((a, z) => (z.waitingDays > a.waitingDays ? z : a));
    const late = w.decisions.filter((d) => d.overdue).length;
    points.push({ text: `${plural(w.decisions.length, "proposal")} waiting for a decision${late ? `, ${late} past its date` : ""}. "${oldest.title}" has waited longest (${plural(oldest.waitingDays, "day")}).`, links: link(`D${w.decisions.indexOf(oldest) + 1}`) });
  }
  if (w.reviews.length) points.push({ text: `${plural(w.reviews.length, "result")} ready to review, including "${w.reviews[0].title}".`, links: link("R1") });
  if (w.learning.length) points.push({ text: `Teams used each other's findings ${plural(w.learning.length, "time")} this week. For example, ${w.learning[0].channel.name} used "${w.learning[0].update.title}".`, links: link("X1") });
  const quiet = w.quiet.filter((q) => q.state !== "fresh");
  if (quiet.length) points.push({ text: `${quiet.map((q) => q.channelName).join(" and ")} ${quiet.length === 1 ? "has" : "have"} gone quiet.`, links: link("Q1") });

  const next: BriefPoint[] = [];
  if (w.decisions.length) {
    const oldest = w.decisions.reduce((a, z) => (z.waitingDays > a.waitingDays ? z : a));
    next.push({ text: `${can(v, "decide") ? "Decide" : "Follow up on"} "${oldest.title}".`, links: link(`D${w.decisions.indexOf(oldest) + 1}`) });
  }
  const unowned = w.dependencies.find((d) => d.unassigned);
  if (unowned) next.push({ text: `Find an owner for "${unowned.title}".`, links: [{ label: unowned.campaign.name, href: `/b/${v.brandSlug}/campaigns/${unowned.campaign.id}` }] });
  if (w.reviews.length) next.push({ text: `Record the result of "${w.reviews[0].title}".`, links: link("R1") });
  if (next.length < 3 && quiet.length) next.push({ text: `Ask ${quiet[0].channelName} for an update.`, links: link("Q1") });

  const headline = w.conflicts.length
    ? `${plural(w.conflicts.length, "clash", "clashes")} to sort out before the next launch.`
    : w.decisions.length
      ? `${plural(w.decisions.length, "decision")} waiting; nothing is blocked.`
      : fresh.length
        ? "On track: nothing is blocked or waiting on a decision."
        : "A quiet week: nothing is blocked.";
  return { headline, points: points.slice(0, 5), next: next.slice(0, 3) };
}

const BriefingSchema = z.object({
  headline: z.string().describe("One short sentence: the most important thing this week."),
  points: z.array(z.object({ text: z.string(), refs: z.array(z.string()) })).describe("Three to five short points, each citing the record refs it is based on."),
  next: z.array(z.object({ text: z.string(), refs: z.array(z.string()) })).describe("Up to three suggested next steps, each citing refs."),
});

const BRIEFING_SYSTEM =
  "You write the weekly briefing for a brand's shared marketing workspace, read by the brand team and its agencies. Use only the records given. Lead with what needs attention (clashes, waiting decisions, needs with no owner), then what the teams learned. Each point is one or two short sentences in plain English, with no jargon, no emoji and no exclamation marks. Never invent numbers, names or dates. Cite the ref of every record a point is based on.";

const audienceKey = (v: Viewer) => `${isBrandStaff(v) ? "brand" : `agency-${v.agencyId}`}:${v.finance}`;
const weekKey = (t: Date) => toDay(addDays(t, -((t.getUTCDay() + 6) % 7)));

/** This week's briefing: the one Claude wrote for this audience this week, or a fresh plain-rules one. */
export async function getBriefing(v: Viewer): Promise<Briefing> {
  const t = today(v);
  const cached = await db.factsCache.findUnique({ where: { brandId_key: { brandId: v.brandId, key: `briefing:${audienceKey(v)}:${weekKey(t)}` } } });
  if (cached) {
    const parsed = z.object({ headline: z.string(), points: z.array(z.object({ text: z.string(), links: z.array(z.object({ label: z.string(), href: z.string() })) })), next: z.array(z.object({ text: z.string(), links: z.array(z.object({ label: z.string(), href: z.string() })) })) }).safeParse(cached.facts);
    if (parsed.success) return { ...parsed.data, provider: "claude", writtenOn: toDay(cached.createdAt) };
  }
  return { ...briefingWithRules(v, await briefingRecords(v)), provider: "builtin", writtenOn: null };
}

/** Have Claude write this week's briefing (kept for the week, for everyone who sees the same records). */
export async function writeBriefing(v: Viewer): Promise<Result<{ provider: Provider; note: string }>> {
  if (!(await claudeAllowed(v.brandId))) return fail(whyNotClaude());
  const r = await briefingRecords(v);
  if (r.refs.length === 0) return fail("There's nothing recorded this week to write about yet.");
  const known = new Map(r.refs.map((x) => [x.ref, x]));
  try {
    const { value, usage } = await askStructured({
      system: BRIEFING_SYSTEM,
      prompt: `Brand: ${v.brandName}. Today: ${toDay(r.t)}. Reader: ${isBrandStaff(v) ? "the brand team" : `${v.agencyName}, an agency working on the brand`}.\n\nRecords:\n${r.refs.map((x) => `[${x.ref}] ${x.line}`).join("\n")}`,
      schema: BriefingSchema,
      effort: "low",
      maxTokens: 4000,
    });
    await recordUsage(v.brandId, v.userId, "weekly_briefing", usage);
    const toLinks = (refs: string[]) => [...new Set(refs)].map((ref) => known.get(ref)).filter((x): x is Ref => !!x).slice(0, 3).map(({ label, href }) => ({ label, href }));
    const facts = {
      headline: clip(value.headline, 200),
      points: value.points.slice(0, 5).map((p) => ({ text: clip(p.text, 400), links: toLinks(p.refs) })),
      next: value.next.slice(0, 3).map((p) => ({ text: clip(p.text, 300), links: toLinks(p.refs) })),
    };
    const key = `briefing:${audienceKey(v)}:${weekKey(r.t)}`;
    await db.factsCache.upsert({ where: { brandId_key: { brandId: v.brandId, key } }, create: { brandId: v.brandId, key, facts }, update: { facts, createdAt: new Date() } });
    return ok({ provider: "claude", note: "This week's briefing was written by Claude." });
  } catch {
    return fail("Claude couldn't write the briefing just now. Please try again later.");
  }
}

// ---------- a launch's result ----------

function outcomeWithRules(l: { title: string }, r: LaunchReport): Record<string, string> {
  const n = (x: number) => x.toLocaleString("en-AU", { maximumFractionDigits: Math.abs(x) < 10 ? 1 : 0 });
  const kinds = new Set(r.flags.map((f) => f.kind));
  const caveat = r.flags.filter((f) => !(r.newPage && f.kind === "zero_baseline")).map((f) => f.text).join(" ");
  if (!r.current) return { result: "inconclusive", strength: "weak", summary: `There aren't enough figures yet to judge "${l.title}".`, caveat, baseline: "", current: "" };
  const weak = ["volume", "short", "incomplete", "tracking"].some((k) => kinds.has(k as never));
  if (r.newPage) {
    return {
      result: r.current.total > 0 ? "gain" : "inconclusive",
      strength: weak ? "weak" : "moderate",
      summary: `The new page brought ${n(r.current.total)} ${r.metric} in its first ${plural(r.current.days, "day")}, about ${n(r.current.perDay)} a day.`,
      caveat,
      baseline: "None (a new page)",
      current: `about ${n(r.current.perDay)} ${r.metric} a day`,
    };
  }
  const pct = r.change?.percent ?? null;
  if (pct === null || !r.baseline) return { result: "inconclusive", strength: "weak", summary: `${r.metric} can't be compared with before release.`, caveat, baseline: "", current: `about ${n(r.current.perDay)} a day` };
  const result = Math.abs(pct) < 3 ? "flat" : r.change?.intended ? "gain" : "decline";
  const strength = weak ? "weak" : ["overlap", "settling", "gaps"].some((k) => kinds.has(k as never)) || Math.abs(pct) < 10 ? "moderate" : "strong";
  const sign = pct >= 0 ? "+" : "";
  return {
    result,
    strength,
    summary: `${r.metric[0].toUpperCase()}${r.metric.slice(1)} went from about ${n(r.baseline.perDay)} a day before release to about ${n(r.current.perDay)} a day after (${sign}${pct.toFixed(1)}%).${result === "decline" ? " That's the opposite of the direction we wanted." : result === "flat" ? " That's within normal ups and downs." : ""}`,
    caveat,
    baseline: `about ${n(r.baseline.perDay)} a day`,
    current: `about ${n(r.current.perDay)} a day`,
  };
}

const OutcomeSchema = z.object({
  result: z.enum(["gain", "decline", "flat", "inconclusive"]),
  strength: z.enum(["strong", "moderate", "weak"]),
  summary: z.string().describe("Two or three sentences: what changed, in numbers taken from the figures given."),
  caveat: z.string().describe("Anything that limits the conclusion, from the warnings given. Empty if none."),
  baseline: z.string().describe("The 'before' figure in a few words, or empty."),
  current: z.string().describe("The 'after' figure in a few words, or empty."),
});

/** A first draft of a launch's result, from its figures and their warnings. */
export async function draftOutcome(v: Viewer, launchId: string): Promise<Result<Draft>> {
  const l = await getLaunch(v, launchId);
  if (!l) return missing();
  if (!l.releasedOn) return fail("Record the release date first: the result compares before and after it.");
  const r = await launchReport(v, l);
  const rules = () => outcomeWithRules(l, r);
  const out = await withClaude(v, "result_draft", rules, async () => {
    const { value, usage } = await askStructured({
      system:
        "You draft the result of one marketing change for a brand's records, for a person to check. Use only the figures and warnings given; never invent numbers. Gain means the figure moved the way the team wanted; decline means the opposite; flat means a change under about 3%; inconclusive means the figures can't tell. Evidence is weak when the warnings say there is too little data, too short a window, missing days or a tracking change. Plain English, no jargon.",
      prompt: [
        `Change: ${l.title}. Measured by: ${l.kpi} (${r.metric}), good means it going ${l.direction}. ${r.newPage ? "A new page, so there is no before figure." : ""}`,
        r.baseline ? `Before: ${r.baseline.from} to ${r.baseline.to}, total ${Math.round(r.baseline.total)}, about ${Math.round(r.baseline.perDay)} a day.` : "Before: none.",
        r.current ? `After: ${r.current.from} to ${r.current.to} (${r.current.days} days), total ${Math.round(r.current.total)}, about ${Math.round(r.current.perDay)} a day.` : "After: none.",
        r.change ? `Change: ${r.change.percent === null ? "no percentage" : `${r.change.percent.toFixed(1)}%`}, ${r.change.intended === null ? "" : r.change.intended ? "the wanted direction" : "the opposite of the wanted direction"}.` : "",
        `Warnings: ${r.flags.map((f) => f.text).join(" ") || "none"}`,
      ].join("\n"),
      schema: OutcomeSchema,
      effort: "low",
      maxTokens: 3000,
    });
    return { value: { ...value }, usage };
  });
  return ok({ fields: out.value, provider: out.provider, note: out.note });
}

// ---------- a proposal, from the findings ticked ----------

const ProposalSchema = z.object({
  title: z.string().describe("The change, in one line under 120 characters."),
  rationale: z.string().describe("Why: what the other teams found, naming the team for each finding."),
  change: z.string().describe("What would change, concretely, in two or three sentences."),
});

/** A first draft of a proposal from the findings the person ticked (and the plan, if they chose one). */
export async function draftProposal(v: Viewer, raw: { sourceIds?: unknown; targetPlanId?: unknown }): Promise<Result<Draft>> {
  const ids = (Array.isArray(raw.sourceIds) ? raw.sourceIds : []).map(String).filter(Boolean).slice(0, 8);
  if (!ids.length) return fail("Tick at least one finding below, then ask for a draft.");
  const found = await db.update.findMany({ where: { AND: [visibleWhere(v), { id: { in: ids } }, { scope: { not: "finance_restricted" } }] }, include: { channel: { select: { name: true } } }, orderBy: { observedOn: "desc" } });
  if (!found.length) return fail("Those findings aren't available.");
  const planId = typeof raw.targetPlanId === "string" && raw.targetPlanId ? raw.targetPlanId : null;
  const plan = planId ? await getPlan(v, planId) : null;
  const rules = () => {
    const first = found[0];
    const teams = [...new Set(found.map((f) => f.channel.name))];
    return {
      title: clip(first.response ? firstSentence(first.response).replace(/\.$/, "") : found.length === 1 ? `Act on ${first.channel.name}'s finding: ${first.title}` : `Act on what ${teams.join(" and ")} found`, 150),
      rationale: found.map((f) => `${f.channel.name} found: ${f.title}. ${firstSentence(f.body)}`).join("\n"),
      change: found.map((f) => f.response).filter(Boolean).join("\n") || (plan ? `Update the ${plan.channel.name} plan "${plan.current.title}" to reflect this.` : "Say what should change, and in which plan."),
    };
  };
  const out = await withClaude(v, "proposal_draft", rules, () =>
    askStructured({
      system:
        "You draft a proposal to change a marketing plan, for a person to check before sending it to the brand for a decision. Base it only on the findings given (and the plan, if given). Name which team found what. Be concrete and brief. Plain English, no jargon, no emoji. Never invent numbers.",
      prompt: [
        plan ? `Plan to change: ${plan.channel.name}, "${plan.current.title}". Brief: ${clip(plan.current.brief, 800)}` : "No plan chosen yet.",
        "Findings:",
        ...found.map((f) => `- ${KIND_LABEL[f.kind]} from ${f.channel.name} (${toDay(f.observedOn)}): ${f.title}. ${clip(f.body, 600)}${f.response ? ` Suggested response: ${f.response}` : ""}`),
      ].join("\n"),
      schema: ProposalSchema,
      effort: "low",
      maxTokens: 3000,
    }),
  );
  return ok({ fields: { title: clip(out.value.title, 160), rationale: clip(out.value.rationale, 3000), change: clip(out.value.change, 5000) }, provider: out.provider, note: out.note });
}

// ---------- the monthly report summary ----------

const ReportSchema = z.object({ body: z.string().describe("Three short paragraphs: results against target, what they mean, and the next decisions.") });

/** A first draft of the month's report summary, from the month's figures, results and follow-ups. */
export async function draftReportSummary(v: Viewer, month: Date): Promise<Result<Draft>> {
  if (!can(v, "review_account")) return fail("Only the brand team can write the report summary.");
  const r = await monthlyReport(v, monthStart(month));
  const name = month.toLocaleDateString("en-AU", { timeZone: "UTC", month: "long" });
  const scoreLines = r.scores.map((s) => `${s.metric}: ${formatOutcome(s.observed, s.unit)} against a target of ${formatOutcome(s.target, s.unit)}${s.observed !== null && s.target ? ` (${Math.round((s.observed / s.target) * 100)}%)` : ""}${s.coverage !== "reconciled" ? `, ${s.coverage === "partial" ? "part of the month so far" : "not in yet"}` : ""}.`);
  const results = r.launches.filter((l) => l.outcome).map((l) => `${l.title}: ${RESULT_LABEL[l.outcome!.result].toLowerCase()}. ${firstSentence(l.outcome!.summary)}`);
  const open = r.followUps.filter((f) => !f.doneOn).map((f) => `${f.title}${f.owner ? ` (${f.owner})` : ""}`);
  const rules = () => {
    const paras = [
      scoreLines.length ? scoreLines.join(" ") : `No business figures recorded for ${name} yet.`,
      results.length ? `Results reviewed: ${results.join(" ")}` : `No launch results were reviewed in ${name}.`,
      [r.uses.length ? `Teams used each other's findings ${plural(r.uses.length, "time")}.` : "", open.length ? `Next: ${open.slice(0, 4).join("; ")}.` : "No follow-ups are open."].filter(Boolean).join(" "),
    ];
    return { body: paras.join("\n\n") };
  };
  const out = await withClaude(v, "report_draft", rules, () =>
    askStructured({
      system:
        "You draft the summary at the top of a brand's monthly marketing report, for the brand team to check and edit. Use only the facts given. Three short paragraphs: how the business numbers did against target; what the month's results and findings mean; the next decisions and who owns them. Plain English, no jargon, no emoji. Never invent numbers.",
      prompt: [`Brand: ${v.brandName}. Month: ${name}.`, "Figures:", ...scoreLines, "Results:", ...(results.length ? results : ["none"]), `Findings shared: ${r.insights.length}. Times one team used another's finding: ${r.uses.length}.`, "Open follow-ups:", ...(open.length ? open : ["none"])].join("\n"),
      schema: ReportSchema,
      effort: "low",
      maxTokens: 3000,
    }),
  );
  return ok({ fields: { body: clip(out.value.body, 6000) }, provider: out.provider, note: out.note });
}

export { RULES_NOTE };
