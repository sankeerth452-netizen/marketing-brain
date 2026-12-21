// Brand chat. An answer is built in two steps:
//  1. Facts: a summary of the brand-shared records by channel. It uses only records everyone on the
//     brand can see, so it is the same whoever asks, and it is cached per question and record set.
//  2. Perspective: what those facts mean for the asking channel, adding the asker's own drafts.
// Every claim must cite records by reference; the server drops any citation the asker may not see,
// and drops observations left with no citation. Finance records never enter chat. When a saved
// conversation is opened, every cited record is checked again against the reader's current access.
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { chatVisibleWhere, planWhere } from "../access/scope";
import { isBrandStaff, type Viewer } from "../access/viewer";
import { askStructured, ClaudeDeclined } from "../ai/claude";
import { formatDay, toDay } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { postableChannels } from "./channels";
import { KIND_LABEL } from "./updates";
import { RESULT_LABEL, STRENGTH_LABEL } from "./launches";
import { addDays, createOnce, today, validFormKey } from "./shared";
import { STRATEGY_KIND_SINGULAR } from "./strategy";
import { claudeAllowed, recordUsage } from "./usage";

// ---------------------------------------------------------------------------------------------
// Records the assistant may use
// ---------------------------------------------------------------------------------------------

export type RefType = "update" | "plan" | "campaign" | "strategy" | "decision" | "outcome" | "dependency" | "task";

export type ChatRecord = {
  ref: string;
  type: RefType;
  id: string;
  date: Date | null;
  title: string;
  channel: string | null;
  text: string;
  /** brand_shared records go into the facts step; the asker's own drafts only into the perspective step. */
  shared: boolean;
  link: string;
  /** For plans: the plan ID, so a proposal can target it. */
  planId?: string;
  messageLineageId?: string | null;
};

export type ChatFilters = { campaignId?: string | null; from?: Date | null; to?: Date | null };

const refOf = (type: RefType, id: string) => `${type}:${id}`;

/** Everything Brand chat may draw on for this viewer, never including finance records. */
export async function gatherRecords(v: Viewer, f: ChatFilters): Promise<ChatRecord[]> {
  const t = today(v);
  const from = f.from ?? addDays(t, -60);
  const to = f.to ?? t;
  const base = `/b/${v.brandSlug}`;
  const campaignFilter = f.campaignId ? { campaignId: f.campaignId } : {};

  const [updates, plans, campaigns, strategy, decisions, outcomes, deps, tasks] = await Promise.all([
    db.update.findMany({
      where: { AND: [chatVisibleWhere(v), { observedOn: { gte: from, lte: to } }, campaignFilter] },
      include: { channel: { select: { name: true } }, agency: { select: { name: true } }, campaign: { select: { name: true } } },
      orderBy: { observedOn: "desc" },
      take: 80,
    }),
    db.channelPlan.findMany({
      where: { AND: [planWhere(v), { campaign: { status: { not: "reviewed" } } }, f.campaignId ? { campaignId: f.campaignId } : {}] },
      include: { channel: { select: { name: true } }, agency: { select: { name: true } }, campaign: { select: { name: true } }, versions: { orderBy: { version: "desc" }, take: 2 } },
    }),
    db.campaign.findMany({ where: { brandId: v.brandId, ...(f.campaignId ? { id: f.campaignId } : { endsOn: { gte: addDays(t, -30) } }) } }),
    db.strategyItem.findMany({ where: { brandId: v.brandId }, orderBy: [{ lineageId: "asc" }, { version: "asc" }] }),
    db.decision.findMany({ where: { brandId: v.brandId, decidedOn: { gte: addDays(t, -400) } }, orderBy: { decidedOn: "desc" }, take: 30 }),
    db.outcome.findMany({ where: { brandId: v.brandId }, include: { launch: { select: { kpi: true, releasedOn: true } } }, orderBy: { reviewedOn: "desc" }, take: 30 }),
    db.dependency.findMany({ where: { brandId: v.brandId, status: "open", ...campaignFilter }, include: { ownerChannel: { select: { name: true } }, neededByPlan: { select: { channel: { select: { name: true } } } } } }),
    db.task.findMany({ where: { brandId: v.brandId, status: { in: ["todo", "doing"] }, ...campaignFilter }, include: { ownerChannel: { select: { name: true } } }, orderBy: { dueOn: "asc" }, take: 30 }),
  ]);

  const out: ChatRecord[] = [];
  for (const u of updates) {
    out.push({
      ref: refOf("update", u.id), type: "update", id: u.id, date: u.observedOn, channel: u.channel.name, shared: u.scope === "brand_shared", link: `${base}/updates/${u.id}`,
      title: u.title,
      text: `${KIND_LABEL[u.kind]} from ${u.channel.name}${u.agency ? ` (${u.agency.name})` : " (brand team)"}${u.scope === "agency_private" ? ", a private draft of your team" : ""}${u.campaign ? `, campaign "${u.campaign.name}"` : ""}${u.audience ? `, audience: ${u.audience}` : ""}. ${u.body} Source: ${u.sourceRef}.`,
    });
  }
  for (const p of plans) {
    const [cur, prev] = p.versions;
    if (!cur) continue;
    const changed = prev ? ` Changed in version ${cur.version} on ${toDay(cur.createdAt)}: ${cur.changeNote}.` : "";
    out.push({
      ref: refOf("plan", p.id), type: "plan", id: p.id, date: cur.createdAt, channel: p.channel.name, shared: p.scope === "brand_shared", link: `${base}/plans/${p.id}`, planId: p.id, messageLineageId: cur.messageLineageId,
      title: `${p.channel.name} plan: ${cur.title}`,
      text: `${p.channel.name} plan by ${p.agency?.name ?? "the brand team"} for "${p.campaign.name}"${p.scope === "agency_private" ? " (a private draft of your team)" : ""}. Status: ${cur.status}. Objective: ${cur.objective}. Audience: ${cur.audience}. Message: ${cur.message}. Brief: ${cur.brief} Assets: ${cur.assets}. Runs ${toDay(cur.startsOn)} to ${toDay(cur.endsOn)}${cur.launchOn ? `, launches ${toDay(cur.launchOn)}` : ""}.${changed}`,
    });
  }
  for (const c of campaigns) {
    out.push({
      ref: refOf("campaign", c.id), type: "campaign", id: c.id, date: c.startsOn, channel: null, shared: true, link: `${base}/campaigns/${c.id}`,
      title: `Campaign: ${c.name}`,
      text: `Campaign "${c.name}" (${c.status}). ${c.summary} Runs ${toDay(c.startsOn)} to ${toDay(c.endsOn)}${c.launchOn ? `, launch date ${toDay(c.launchOn)}` : ""}.`,
    });
  }
  for (const s of strategy) {
    const current = s.effectiveFrom <= t && (!s.effectiveTo || s.effectiveTo >= t);
    out.push({
      ref: refOf("strategy", s.id), type: "strategy", id: s.id, date: s.effectiveFrom, channel: null, shared: true, link: `${base}/strategy/${s.lineageId}`, messageLineageId: s.kind === "message" ? s.lineageId : null,
      title: `${STRATEGY_KIND_SINGULAR[s.kind]}: ${s.title}`,
      text: `${STRATEGY_KIND_SINGULAR[s.kind]} (version ${s.version}, ${current ? "in effect now" : "no longer in effect"}; effective ${toDay(s.effectiveFrom)}${s.effectiveTo ? ` to ${toDay(s.effectiveTo)}` : " onwards"}): ${s.title}. ${s.body}${s.metric ? ` Metric: ${s.metric}.` : ""}${s.baseline ? ` Baseline: ${s.baseline}.` : ""}${s.target ? ` Target: ${s.target}.` : ""}${s.happensOn ? ` Date: ${toDay(s.happensOn)}.` : ""} Why: ${s.reason}`,
    });
  }
  for (const d of decisions) {
    out.push({ ref: refOf("decision", d.id), type: "decision", id: d.id, date: d.decidedOn, channel: null, shared: true, link: `${base}/strategy#decisions`, title: `Decision: ${d.title}`, text: `Decision (${d.outcome}) on ${toDay(d.decidedOn)}: ${d.title}. Reason: ${d.reason}` });
  }
  for (const o of outcomes) {
    out.push({
      ref: refOf("outcome", o.id), type: "outcome", id: o.id, date: o.reviewedOn, channel: null, shared: true, link: o.launchId ? `${base}/launches/${o.launchId}` : `${base}/launches`,
      title: `Reviewed result: ${o.title}`,
      text: `Reviewed result (${RESULT_LABEL[o.result]}, ${STRENGTH_LABEL[o.strength].toLowerCase()}${o.approved ? ", approved" : ", not yet approved"}) on ${toDay(o.reviewedOn)} for "${o.title}"${o.launch ? ` (KPI: ${o.launch.kpi})` : ""}: ${o.summary}${o.caveat ? ` Caveat: ${o.caveat}` : ""} This is an observed change, not proof that the work caused it.`,
    });
  }
  for (const d of deps) {
    out.push({
      ref: refOf("dependency", d.id), type: "dependency", id: d.id, date: d.neededOn, channel: d.neededByPlan?.channel.name ?? null, shared: true, link: `${base}/campaigns/${d.campaignId}`,
      title: `Needed: ${d.title}`,
      text: `Open need: ${d.title}${d.neededOn ? `, needed by ${toDay(d.neededOn)}` : ""}${d.neededByPlan ? ` for ${d.neededByPlan.channel.name}` : ""}. Owner: ${d.ownerChannel?.name ?? "nobody yet"}.`,
    });
  }
  for (const k of tasks) {
    out.push({ ref: refOf("task", k.id), type: "task", id: k.id, date: k.dueOn, channel: k.ownerChannel?.name ?? null, shared: true, link: `${base}/tasks/${k.id}`, title: `Task: ${k.title}`, text: `Open task (${k.status}) for ${k.ownerChannel?.name ?? "no channel"}: ${k.title}${k.dueOn ? `, due ${toDay(k.dueOn)}` : ""}.` });
  }
  return out;
}

const line = (r: ChatRecord) => `[${r.ref}] ${r.date ? toDay(r.date) : "no date"} | ${r.title} | ${r.text}`;

// ---------------------------------------------------------------------------------------------
// The answer shapes (validated, for both Claude and the built-in fallback)
// ---------------------------------------------------------------------------------------------

export const FactsSchema = z.object({
  channels: z.array(
    z.object({
      channel: z.string().describe("Channel name, e.g. SEO"),
      plannedOrLive: z.string().describe("What this channel has planned or live, in one or two sentences"),
      changed: z.string().describe("What changed recently, with dates; empty if nothing"),
      refs: z.array(z.string()).describe("References of the records this is based on, e.g. update:abc"),
    }),
  ),
  memory: z.array(z.object({ statement: z.string(), refs: z.array(z.string()) })).describe("Goals, targets, decisions and past results that bear on the question, each with its date"),
  gaps: z.array(z.string()).describe("What the records do not show"),
});
export type Facts = z.infer<typeof FactsSchema>;

export const AnswerSchema = z.object({
  headline: z.string().describe("A direct answer in two or three sentences, for the asking channel"),
  byChannel: z.array(
    z.object({
      channel: z.string(),
      plannedOrLive: z.string(),
      changed: z.string(),
      relevance: z.string().describe("Why this matters to the asking channel, or 'Not much for you right now'"),
      nextStep: z.string().describe("A suggested next step for the asking channel"),
      refs: z.array(z.string()),
    }),
  ),
  points: z.array(
    z.object({
      type: z.enum(["observation", "hypothesis", "recommendation"]),
      text: z.string(),
      refs: z.array(z.string()),
    }),
  ),
  approvedMessage: z.object({ text: z.string(), ref: z.string() }).nullable(),
  gaps: z.array(z.string()),
  proposal: z
    .object({
      planRef: z.string().describe("The plan to amend, e.g. plan:abc"),
      title: z.string(),
      change: z.string().describe("The change in plain words"),
      newBrief: z.string().describe("The plan's full brief with the change written in"),
      sourceRefs: z.array(z.string()).describe("Findings from other teams that support it (update refs)"),
    })
    .nullable(),
});
export type Answer = z.infer<typeof AnswerSchema>;

export type Stored = {
  provider: "claude" | "builtin";
  factsKey?: string;
  facts?: Facts;
  answer?: Answer;
  /** For "what evidence supports that?" follow-ups: the records behind the previous answer. */
  evidence?: string[];
  /** Answer text removed by the server check, so the reader knows. */
  removed?: number;
  note?: string;
};

// ---------------------------------------------------------------------------------------------
// Step 1: facts (brand-shared records only, the same for everyone, cached)
// ---------------------------------------------------------------------------------------------

const FACTS_SYSTEM = `You summarise a brand's shared marketing workspace for the people working on it: the brand team and its agencies (SEO, paid search, social, CRM and others).
You get dated records, each with a reference in square brackets, and a question.
Rules:
- Use only the records given. Never invent figures, dates or activity.
- Every statement must cite the references it relies on, exactly as given (for example update:abc123).
- Give the date of anything time-sensitive.
- Keep what was observed separate from what someone planned or guessed. Keep test conditions and caveats attached to results.
- Summarise every channel that has records, whatever the question, so the summary is the same for everyone.
- Under memory, list goals, targets, decisions and reviewed results that bear on the question, with their dates and whether they are still in effect.
- Under gaps, say plainly what the records do not show (for example no recent update from a channel, or no reviewed result yet).
Write in plain, friendly English for marketers. No jargon.`;

export function normaliseQuestion(q: string) {
  return q.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

async function factsFor(v: Viewer, question: string, shared: ChatRecord[], f: ChatFilters): Promise<{ facts: Facts; key: string; provider: "claude" | "builtin" }> {
  const fingerprint = shared.map((r) => `${r.ref}@${r.date ? r.date.getTime() : 0}@${r.text.length}`).sort().join(",");
  const provider = (await claudeAllowed(v.brandId)) ? "claude" : "builtin";
  const key = createHash("sha256")
    .update([provider, normaliseQuestion(question), f.campaignId ?? "", f.from ? toDay(f.from) : "", f.to ? toDay(f.to) : "", toDay(today(v)), fingerprint].join("|"))
    .digest("hex");
  const cached = await db.factsCache.findUnique({ where: { brandId_key: { brandId: v.brandId, key } } });
  if (cached) return { facts: FactsSchema.parse(cached.facts), key, provider };

  let facts: Facts;
  if (provider === "claude") {
    const { value, usage } = await askStructured({
      system: FACTS_SYSTEM,
      prompt: `Today is ${toDay(today(v))}.\nQuestion: ${question}\n\nRecords:\n${shared.map(line).join("\n")}`,
      schema: FactsSchema,
      effort: "medium",
    });
    await recordUsage(v.brandId, v.userId, "chat_facts", usage);
    facts = value;
  } else {
    facts = builtinFacts(v, question, shared);
  }
  const allowed = new Set(shared.map((r) => r.ref));
  facts = { ...facts, channels: facts.channels.map((c) => ({ ...c, refs: c.refs.filter((r) => allowed.has(r)) })), memory: facts.memory.map((m) => ({ ...m, refs: m.refs.filter((r) => allowed.has(r)) })).filter((m) => m.refs.length) };
  await db.factsCache.upsert({ where: { brandId_key: { brandId: v.brandId, key } }, create: { brandId: v.brandId, key, facts }, update: {} });
  return { facts, key, provider };
}

// ---------------------------------------------------------------------------------------------
// Step 2: the asking channel's perspective
// ---------------------------------------------------------------------------------------------

const PERSPECTIVE_SYSTEM = `You help one team on a brand's marketing workspace decide what to do next, using a shared summary of what every channel is doing.
You get: the asking team's channel (or "whole brand"), the shared facts, the asking team's own plans and drafts, the brand's approved messages, recent turns of the conversation, and the question. Each record has a reference in square brackets.
Rules:
- Use only what you are given. Never invent figures, dates or activity. Cite references exactly as given.
- Mark each point as an observation (something a record shows), a hypothesis (an idea worth testing) or a recommendation (a suggested action). Never present a hypothesis as fact. A result that coincided with a promotion or other change is an observed change, not proof of impact: say so.
- For questions about what other channels are doing, fill byChannel with one entry per other channel: what is planned or live, what changed, why it matters to the asking team, and a suggested next step for the asking team.
- If one of the brand's approved messages fits, name it in approvedMessage with its reference. Only use approved messages that are given.
- If the facts suggest changing one of the asking team's own shared plans, offer a proposal: the plan reference, a short title, the change, the plan's full brief with the change written in, and the other teams' findings that support it. Otherwise set proposal to null. Never propose changes to another team's plan.
- List gaps plainly: what is missing, stale or unclear.
- If an earlier result on the same idea was inconclusive, say so and cite it.
Write in plain, friendly English for marketers. Short sentences. No jargon.`;

export type Perspective = { channelId: string | null; channelName: string };

async function perspectiveFor(
  v: Viewer,
  question: string,
  persp: Perspective,
  facts: Facts,
  all: ChatRecord[],
  history: string,
): Promise<{ answer: Answer; provider: "claude" | "builtin" }> {
  const own = all.filter((r) => (r.type === "plan" || r.type === "update") && (r.channel === persp.channelName || !r.shared));
  const messages = all.filter((r) => r.type === "strategy" && r.messageLineageId && r.text.includes("in effect now"));
  if (!(await claudeAllowed(v.brandId))) return { answer: builtinAnswer(v, question, persp, facts, all), provider: "builtin" };
  const factsText = [
    ...facts.channels.map((c) => `- ${c.channel}: planned or live: ${c.plannedOrLive} Changed: ${c.changed || "nothing recent"} [${c.refs.join(", ")}]`),
    ...facts.memory.map((m) => `- Memory: ${m.statement} [${m.refs.join(", ")}]`),
    ...facts.gaps.map((g) => `- Gap: ${g}`),
  ].join("\n");
  const relevant = new Set([...facts.channels.flatMap((c) => c.refs), ...facts.memory.flatMap((m) => m.refs)]);
  const cited = all.filter((r) => relevant.has(r.ref));
  const { value, usage } = await askStructured({
    system: PERSPECTIVE_SYSTEM,
    prompt: [
      `Today is ${toDay(today(v))}.`,
      `Asking team: ${persp.channelName}${persp.channelId ? "" : " (whole brand view)"}; asked by ${v.userName}${v.agencyName ? ` of ${v.agencyName}` : " (brand team)"}.`,
      history ? `Recent conversation:\n${history}` : "",
      `Question: ${question}`,
      `Shared facts:\n${factsText}`,
      `Records behind the facts:\n${cited.map(line).join("\n")}`,
      `The asking team's own plans and drafts:\n${own.map(line).join("\n") || "(none)"}`,
      `Approved brand messages:\n${messages.map(line).join("\n") || "(none)"}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    schema: AnswerSchema,
    effort: "medium",
  });
  await recordUsage(v.brandId, v.userId, "chat_answer", usage);
  return { answer: value, provider: "claude" };
}

/**
 * The server-side check on every answer: keep only citations the asker may see, drop observations
 * left without one, and only allow a proposal for a shared plan of the asker's own team.
 */
export function checkAnswer(answer: Answer, allowed: Map<string, ChatRecord>, proposable: Set<string>): { answer: Answer; removed: number } {
  let removed = 0;
  const keep = (refs: string[]) => refs.filter((r) => allowed.has(r));
  const points = answer.points
    .map((p) => ({ ...p, refs: keep(p.refs) }))
    .filter((p) => {
      if (p.type === "observation" && p.refs.length === 0) {
        removed++;
        return false;
      }
      return true;
    });
  const byChannel = answer.byChannel.map((c) => ({ ...c, refs: keep(c.refs) })).filter((c) => {
    if (c.refs.length === 0) {
      removed++;
      return false;
    }
    return true;
  });
  const msg = answer.approvedMessage && allowed.get(answer.approvedMessage.ref)?.messageLineageId ? answer.approvedMessage : null;
  let proposal = answer.proposal;
  if (proposal) {
    const plan = allowed.get(proposal.planRef);
    const sources = proposal.sourceRefs.filter((r) => allowed.get(r)?.type === "update" && allowed.get(r)?.shared);
    proposal = plan?.planId && proposable.has(plan.planId) ? { ...proposal, sourceRefs: sources } : null;
  }
  return { answer: { ...answer, points, byChannel, approvedMessage: msg, proposal }, removed };
}

// ---------------------------------------------------------------------------------------------
// Built-in answers (used when Claude is not connected): plain rules over the same records
// ---------------------------------------------------------------------------------------------

const MEMORY_NOW = /\b(aim|aiming|target|goal|goals|priorit)/i;
const MEMORY_PAST = /\b(last quarter|last year|previous|previously|before|used to|why did we|earlier)\b/i;

function builtinFacts(v: Viewer, question: string, shared: ChatRecord[]): Facts {
  const t = today(v);
  const channels = new Map<string, ChatRecord[]>();
  for (const r of shared) if (r.channel && (r.type === "update" || r.type === "plan")) channels.set(r.channel, [...(channels.get(r.channel) ?? []), r]);
  const out: Facts = { channels: [], memory: [], gaps: [] };
  for (const [channel, recs] of channels) {
    const plans = recs.filter((r) => r.type === "plan");
    const updates = recs.filter((r) => r.type === "update").sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
    const recent = updates.filter((u) => u.date && u.date >= addDays(t, -14));
    out.channels.push({
      channel,
      plannedOrLive: plans.length ? plans.map((p) => p.title.replace(`${channel} plan: `, "")).join("; ") : updates[0] ? updates[0].title : "Nothing planned in the records.",
      changed: recent.length ? recent.slice(0, 3).map((u) => `${formatDay(u.date!, t)}: ${u.title}`).join(". ") : "",
      refs: [...plans, ...recent.slice(0, 3)].map((r) => r.ref),
    });
    if (!recent.length) out.gaps.push(`No update from ${channel} in the last two weeks.`);
  }
  const strategy = shared.filter((r) => r.type === "strategy");
  if (MEMORY_NOW.test(question) || MEMORY_PAST.test(question)) {
    const past = MEMORY_PAST.test(question);
    for (const s of strategy) {
      const now = s.text.includes("in effect now");
      if ((past && !now) || (!past && now && /^(Goal|Success measure|Priority audience)/.test(s.title))) out.memory.push({ statement: `${s.title} (effective ${s.date ? formatDay(s.date, t) : "undated"}${now ? ", in effect now" : ", no longer in effect"}).`, refs: [s.ref] });
    }
    for (const d of shared.filter((r) => r.type === "decision")) {
      if (!past || (d.date && d.date < addDays(t, -60))) out.memory.push({ statement: `${d.title} on ${formatDay(d.date!, t)}.`, refs: [d.ref] });
    }
    if (past && !out.memory.length) out.gaps.push("No goals or decisions from that period are recorded.");
  }
  for (const d of shared.filter((r) => r.type === "dependency" && r.text.includes("Owner: nobody yet"))) out.gaps.push(`Nobody owns "${d.title.replace("Needed: ", "")}" yet.`);
  for (const o of shared.filter((r) => r.type === "outcome" && r.text.includes("Inconclusive"))) out.memory.push({ statement: `${o.title}: the result was inconclusive.`, refs: [o.ref] });
  return out;
}

const firstSentence = (s: string) => (s.split(/(?<=\.)\s/)[0] ?? s).slice(0, 220);
/** Wrap a title in quotes unless it already starts with one. */
const quoted = (s: string) => (/^["“]/.test(s) ? s : `"${s}"`);
/** A test's conditions matter as much as its result, so they are carried into the answer. */
const conditions = (s: string) => s.match(/Test conditions?:\s*([^\n]+?)(?:\s+Source:.*)?(?:\n|$)/i)?.[1]?.trim();

function builtinAnswer(v: Viewer, question: string, persp: Perspective, facts: Facts, all: ChatRecord[]): Answer {
  const t = today(v);
  const byRef = new Map(all.map((r) => [r.ref, r]));
  const myPlans = all.filter((r) => r.type === "plan" && r.channel === persp.channelName && r.shared);
  const myPlan = myPlans[0];
  const others = facts.channels.filter((c) => c.channel !== persp.channelName);
  const otherFindings = all
    .filter((r) => r.type === "update" && r.shared && r.channel !== persp.channelName && r.date && r.date >= addDays(t, -21))
    .filter((r) => /Market signal|Audience question|Creative test|Result|Caveat/.test(r.text))
    .slice(0, 3);
  const answer: Answer = { headline: "", byChannel: [], points: [], approvedMessage: null, gaps: [...facts.gaps], proposal: null };

  for (const c of others) {
    const recs = c.refs.map((r) => byRef.get(r)).filter((r): r is ChatRecord => !!r);
    const finding = recs.find((r) => r.type === "update");
    answer.byChannel.push({
      channel: c.channel,
      plannedOrLive: c.plannedOrLive,
      changed: c.changed || "Nothing new in the last two weeks.",
      relevance: finding && myPlan ? `Worth checking against your plan "${myPlan.title.replace(`${persp.channelName} plan: `, "")}".` : finding ? "Worth knowing." : "Not much for you right now.",
      nextStep: finding ? `Read ${quoted(finding.title)} and decide whether your next piece of work should reflect it.` : "No action needed.",
      refs: c.refs,
    });
  }
  for (const f of otherFindings) {
    const cond = conditions(f.text);
    answer.points.push({ type: "observation", text: `${f.channel}, ${formatDay(f.date!, t)}: ${f.title}. ${firstSentence(f.text.split(". ").slice(1).join(". "))}${cond ? ` Test conditions: ${cond}` : ""}`, refs: [f.ref] });
  }
  if (myPlan) {
    const dateLine = myPlan.text.match(/launches (\d{4}-\d{2}-\d{2})/);
    answer.points.push({ type: "observation", text: `Your plan: ${myPlan.title.replace(`${persp.channelName} plan: `, "")}${dateLine ? `, launching ${formatDay(new Date(`${dateLine[1]}T00:00:00Z`), t)}` : ""}.`, refs: [myPlan.ref] });
    // What the asker's own team has said lately (a booked shoot, a live test), so the dates are in view.
    const own = all
      .filter((r) => r.type === "update" && r.shared && r.channel === persp.channelName && r.date && r.date >= addDays(t, -14))
      .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0))
      .slice(0, 2);
    for (const r of own) answer.points.push({ type: "observation", text: `Your team, ${formatDay(r.date!, t)}: ${r.title}.`, refs: [r.ref] });
    for (const f of otherFindings) {
      answer.points.push({ type: "hypothesis", text: `Reflecting ${quoted(f.title)} in your plan could help. Test it before treating it as proven.`, refs: [f.ref] });
    }
  }
  for (const m of facts.memory) answer.points.push({ type: "observation", text: m.statement, refs: m.refs });

  const messages = all.filter((r) => r.type === "strategy" && r.messageLineageId && r.text.includes("in effect now"));
  const fit = messages.find((m) => m.messageLineageId === myPlan?.messageLineageId) ?? messages[0];
  if (fit) answer.approvedMessage = { text: fit.title.replace(/^Approved message: /, ""), ref: fit.ref };

  if (myPlan && otherFindings.length) {
    const brief = myPlan.text.match(/Brief: (.*?) Assets:/)?.[1] ?? "";
    const addition = otherFindings.map((f) => `respond to ${quoted(f.title)} (${f.channel})`).join("; ");
    answer.proposal = {
      planRef: myPlan.ref,
      title: `Update ${myPlan.title.replace(`${persp.channelName} plan: `, "")} using other teams' findings`,
      change: `Add to the brief: ${addition}.`,
      newBrief: `${brief}\n\nAdded after other teams' findings: ${addition}.`.trim(),
      sourceRefs: otherFindings.map((f) => f.ref),
    };
  }
  const n = otherFindings.length;
  answer.headline = facts.memory.length && (MEMORY_NOW.test(question) || MEMORY_PAST.test(question))
    ? "Here is what the brand's records say, with the date of each."
    : n
      ? `${n} recent finding${n === 1 ? "" : "s"} from other teams may matter to ${persp.channelName === "the whole brand" ? "the brand" : persp.channelName}. Each is cited below; ideas to try are marked as hypotheses.`
      : "Nothing new from other teams in this period. The channel summaries are below.";
  answer.gaps.push("This answer was built from the records without Claude. Connect Claude for written recommendations.");
  return answer;
}

// ---------------------------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------------------------

/** Channels this viewer may take the perspective of. Brand staff: any, or the whole brand. */
export async function perspectiveOptions(v: Viewer): Promise<{ id: string | null; name: string }[]> {
  const channels = await postableChannels(v);
  const opts = channels.map((c) => ({ id: c.id as string | null, name: c.name }));
  return isBrandStaff(v) ? [{ id: null, name: "The whole brand" }, ...opts] : opts;
}

export async function defaultPerspective(v: Viewer) {
  const opts = await perspectiveOptions(v);
  return opts.find((o) => o.id === v.defaultChannelId) ?? opts.find((o) => o.id !== null && !isBrandStaff(v)) ?? opts[0] ?? { id: null, name: "The whole brand" };
}

export async function listConversations(v: Viewer) {
  return db.conversation.findMany({ where: { brandId: v.brandId, userId: v.userId }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, title: true, updatedAt: true } });
}

export type ShownRecord = { ref: string; title: string; date: Date | null; channel: string | null; link: string; type: RefType };

/** Look up cited records again with the reader's current access. Records they can no longer see are left out. */
export async function resolveRefs(v: Viewer, refs: string[]): Promise<Map<string, ShownRecord>> {
  const want = [...new Set(refs)];
  const ids = (type: RefType) => want.filter((r) => r.startsWith(`${type}:`)).map((r) => r.slice(type.length + 1));
  const base = `/b/${v.brandSlug}`;
  const out = new Map<string, ShownRecord>();
  const put = (type: RefType, id: string, title: string, date: Date | null, channel: string | null, link: string) => out.set(`${type}:${id}`, { ref: `${type}:${id}`, title, date, channel, link, type });
  const [updates, plans, campaigns, strategy, decisions, outcomes, deps, tasks] = await Promise.all([
    db.update.findMany({ where: { AND: [chatVisibleWhere(v), { id: { in: ids("update") } }] }, include: { channel: { select: { name: true } } } }),
    db.channelPlan.findMany({ where: { AND: [planWhere(v), { id: { in: ids("plan") } }] }, include: { channel: { select: { name: true } }, versions: { orderBy: { version: "desc" }, take: 1 } } }),
    db.campaign.findMany({ where: { brandId: v.brandId, id: { in: ids("campaign") } } }),
    db.strategyItem.findMany({ where: { brandId: v.brandId, id: { in: ids("strategy") } } }),
    db.decision.findMany({ where: { brandId: v.brandId, id: { in: ids("decision") } } }),
    db.outcome.findMany({ where: { brandId: v.brandId, id: { in: ids("outcome") } } }),
    db.dependency.findMany({ where: { brandId: v.brandId, id: { in: ids("dependency") } } }),
    db.task.findMany({ where: { brandId: v.brandId, id: { in: ids("task") } } }),
  ]);
  for (const u of updates) put("update", u.id, u.title, u.observedOn, u.channel.name, `${base}/updates/${u.id}`);
  for (const p of plans) put("plan", p.id, `${p.channel.name} plan: ${p.versions[0]?.title ?? ""}`, p.versions[0]?.createdAt ?? null, p.channel.name, `${base}/plans/${p.id}`);
  for (const c of campaigns) put("campaign", c.id, `Campaign: ${c.name}`, c.startsOn, null, `${base}/campaigns/${c.id}`);
  for (const s of strategy) put("strategy", s.id, `${STRATEGY_KIND_SINGULAR[s.kind]}: ${s.title} (version ${s.version})`, s.effectiveFrom, null, `${base}/strategy/${s.lineageId}`);
  for (const d of decisions) put("decision", d.id, `Decision: ${d.title}`, d.decidedOn, null, `${base}/strategy#decisions`);
  for (const o of outcomes) put("outcome", o.id, `Reviewed result: ${o.title}`, o.reviewedOn, null, o.launchId ? `${base}/launches/${o.launchId}` : `${base}/launches`);
  for (const d of deps) put("dependency", d.id, `Needed: ${d.title}`, d.neededOn, null, `${base}/campaigns/${d.campaignId}`);
  for (const k of tasks) put("task", k.id, `Task: ${k.title}`, k.dueOn, null, `${base}/tasks/${k.id}`);
  return out;
}

/** Hide the parts of a saved answer that cite records the reader can no longer see. */
export function redact(stored: Stored, visible: Map<string, ShownRecord>): { stored: Stored; hidden: number } {
  if (!stored.answer) {
    if (!stored.evidence) return { stored, hidden: 0 };
    const keep = stored.evidence.filter((r) => visible.has(r));
    return { stored: { ...stored, evidence: keep }, hidden: stored.evidence.length - keep.length };
  }
  let hidden = 0;
  const ok = (refs: string[]) => refs.every((r) => visible.has(r));
  const a = stored.answer;
  const points = a.points.filter((p) => (ok(p.refs) ? true : (hidden++, false)));
  const byChannel = a.byChannel.filter((c) => (ok(c.refs) ? true : (hidden++, false)));
  const approvedMessage = a.approvedMessage && visible.has(a.approvedMessage.ref) ? a.approvedMessage : null;
  const proposal = a.proposal && visible.has(a.proposal.planRef) && ok(a.proposal.sourceRefs) ? a.proposal : null;
  if (a.proposal && !proposal) hidden++;
  // The headline can summarise anything, so hide it when any cited record has gone.
  const allRefs = [...a.points.flatMap((p) => p.refs), ...a.byChannel.flatMap((c) => c.refs)];
  const headline = hidden || !ok(allRefs) ? "Part of this answer relied on records you can no longer see, so it is hidden." : a.headline;
  return { stored: { ...stored, answer: { ...a, headline, points, byChannel, approvedMessage, proposal } }, hidden };
}

/** A saved conversation, re-checked against the reader's current access. Null if it isn't theirs. */
export async function getConversation(v: Viewer, id: string) {
  const c = await db.conversation.findFirst({ where: { id, brandId: v.brandId, userId: v.userId }, include: { messages: { orderBy: { createdAt: "asc" } } } });
  if (!c) return null;
  const refs = c.messages.flatMap((m) => m.citedRefs);
  const visible = await resolveRefs(v, refs);
  const messages = c.messages.map((m) => {
    if (m.role !== "assistant" || !m.answer) return { id: m.id, role: m.role, text: m.text, stored: null as Stored | null, hidden: 0 };
    const { stored, hidden } = redact(m.answer as unknown as Stored, visible);
    return { id: m.id, role: m.role, text: m.text, stored, hidden };
  });
  const channel = c.channelId ? await db.channel.findFirst({ where: { id: c.channelId, brandId: v.brandId }, select: { id: true, name: true } }) : null;
  return { ...c, messages, visible, channel };
}

export const EVIDENCE_QUESTION = /\b(evidence|supports? (that|this)|sources?|based on|prove|proof|back (that|this|it) up|why do you say|where (did|does) (that|this) come from|show me the records?)\b/i;

const askInput = z.object({
  question: z.string().trim().min(3, "Type a question.").max(1000, "Keep the question under 1,000 characters."),
  channelId: z.string().optional(),
  campaignId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});

/**
 * Ask a question, in a new or existing conversation. Safe to repeat: the form's one-time key makes a
 * repeated submit return the first answer.
 */
export async function ask(v: Viewer, conversationId: string | null, raw: unknown, key: string): Promise<Result<{ conversationId: string }>> {
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = askInput.safeParse(raw);
  if (!p.success) return fail(p.error.issues[0].message);
  const { question } = p.data;

  let conversation = conversationId ? await db.conversation.findFirst({ where: { id: conversationId, brandId: v.brandId, userId: v.userId } }) : null;
  if (conversationId && !conversation) return missing();
  if (conversation) {
    const repeat = await db.chatMessage.findUnique({ where: { conversationId_formKey: { conversationId: conversation.id, formKey: key } } });
    if (repeat) return ok({ conversationId: conversation.id });
  }

  const options = await perspectiveOptions(v);
  const wanted = conversation ? conversation.channelId : p.data.channelId === undefined ? (await defaultPerspective(v)).id : p.data.channelId || null;
  const persp = options.find((o) => o.id === wanted);
  if (!persp) return fail("You can't ask from that channel's point of view.");
  const parseDate = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null);
  const filters: ChatFilters = conversation
    ? { campaignId: conversation.campaignId, from: conversation.fromDay, to: conversation.toDay }
    : { campaignId: p.data.campaignId || null, from: parseDate(p.data.from), to: parseDate(p.data.to) };
  if (filters.campaignId && !(await db.campaign.count({ where: { id: filters.campaignId, brandId: v.brandId } }))) return fail("Choose one of this brand's campaigns.");

  if (!conversation) {
    conversation = await createOnce(
      () => db.conversation.findFirst({ where: { brandId: v.brandId, userId: v.userId, messages: { some: { formKey: key } } } }),
      () =>
        db.conversation.create({
          data: { brandId: v.brandId, userId: v.userId, title: question.slice(0, 120), channelId: persp.id, campaignId: filters.campaignId ?? null, fromDay: filters.from ?? null, toDay: filters.to ?? null },
        }),
    );
    const repeat = await db.chatMessage.findUnique({ where: { conversationId_formKey: { conversationId: conversation.id, formKey: key } } });
    if (repeat) return ok({ conversationId: conversation.id });
  }
  const conv = conversation;

  const previous = await db.chatMessage.findMany({ where: { conversationId: conv.id }, orderBy: { createdAt: "asc" } });
  try {
    await db.chatMessage.create({ data: { conversationId: conv.id, role: "user", text: question, channelId: persp.id, formKey: key } });
  } catch (e) {
    if (e instanceof Error && "code" in e && (e as { code?: string }).code === "P2002") return ok({ conversationId: conv.id });
    throw e;
  }

  let stored: Stored;
  let cited: string[];
  const lastAnswer = [...previous].reverse().find((m) => m.role === "assistant" && m.citedRefs.length);
  if (EVIDENCE_QUESTION.test(question) && lastAnswer) {
    // No new model call: return the records behind the previous answer, checked against current access.
    const visible = await resolveRefs(v, lastAnswer.citedRefs);
    cited = lastAnswer.citedRefs.filter((r) => visible.has(r));
    stored = { provider: "builtin", evidence: cited, note: cited.length < lastAnswer.citedRefs.length ? "Some records behind the earlier answer are no longer available to you." : undefined };
  } else {
    try {
      const records = await gatherRecords(v, filters);
      const shared = records.filter((r) => r.shared);
      const { facts, key: factsKey, provider } = await factsFor(v, question, shared, filters);
      const history = previous
        .slice(-6)
        .map((m) => (m.role === "user" ? `Q: ${m.text}` : `A: ${(m.answer as unknown as Stored | null)?.answer?.headline ?? ""}`))
        .join("\n");
      const { answer } = await perspectiveFor(v, question, { channelId: persp.id, channelName: persp.id ? persp.name : "the whole brand" }, facts, records, history);
      const allowed = new Map(records.map((r) => [r.ref, r]));
      const proposable = new Set(records.filter((r) => r.type === "plan" && r.shared && r.channel === persp.name).map((r) => r.planId!));
      const checked = checkAnswer(answer, allowed, proposable);
      cited = [...new Set([...checked.answer.points.flatMap((x) => x.refs), ...checked.answer.byChannel.flatMap((x) => x.refs), ...(checked.answer.approvedMessage ? [checked.answer.approvedMessage.ref] : []), ...(checked.answer.proposal ? [checked.answer.proposal.planRef, ...checked.answer.proposal.sourceRefs] : [])])];
      stored = { provider, factsKey, facts, answer: checked.answer, removed: checked.removed };
    } catch (e) {
      cited = [];
      stored = { provider: "builtin", note: e instanceof ClaudeDeclined ? "This question couldn't be answered. Try rephrasing it." : "Brand chat couldn't answer just now. Please try again in a moment." };
      if (!(e instanceof ClaudeDeclined)) console.error("Brand chat failed", e);
    }
  }
  await db.$transaction([
    db.chatMessage.create({ data: { conversationId: conv.id, role: "assistant", text: stored.answer?.headline ?? stored.note ?? "", answer: stored as unknown as Prisma.InputJsonValue, citedRefs: cited, channelId: persp.id } }),
    db.conversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } }),
  ]);
  return ok({ conversationId: conv.id });
}
