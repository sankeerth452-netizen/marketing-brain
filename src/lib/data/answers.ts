// Brand chat's own answers, written from the records without a paid model. For each question:
//   1. read what kind of question it is (lib/ai/question.ts)
//   2. pick the records that answer it, by kind, date and channel, ranked by meaning and words
//   3. say what they show, each point citing its record; say so plainly when nothing covers it
// Everything here is worked out from the records passed in, which the caller has already limited to
// what the asker may see. Text is quoted from records or built from their fields, never made up.
import { PAST, readQuestion, type Reading } from "../ai/question";
import { bestSentences, index, sentences, type Ranked } from "../ai/rank";
import { terms } from "../ai/words";
import { ago, daysBetween, formatDay } from "../dates";
import type { Answer, ChatRecord, Facts, Perspective } from "./chat";
import { addDays } from "./shared";

/** The question before this one, for follow-ups. */
export type Previous = { question: string; refs: string[] };

/** A clear enough match to answer from. Set from the scored questions in evals/. */
const MATCH = 0.4;

const TIMES = /\b(\d{1,2} ?(am|pm)|mornings?|evenings?|weekdays?|weekends?|(mon|tues|wednes|thurs|fri|satur|sun)days?)\b/i;
const MOVES = /\b(jump(s|ed)?|ris(e|es|en|ing)|rose|gr(ew|ow|ows|owing|owth)|increas\w*|climb\w*|doubl\w*|drop(s|ped)?|fall(s|en|ing)?|fell|los(e|t|ing)|declin\w*|up|down)\b/i;
const RESULTS = new Set(["test", "result", "caveat"]);
const FINDINGS = new Set(["signal", "question", "test", "result", "caveat"]);
const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const stop = (s: string) => (/[.!?]["”]?$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
/** Wrap a title in quotes unless it already starts with one. */
export const quoted = (s: string) => (/^["“]/.test(s) ? s : `"${s}"`);
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** A test's conditions matter as much as its result, so they are carried into the answer. */
const conditionsOf = (s: string) => s.match(/Test conditions?:\s*([^\n]+)/i)?.[1]?.trim();
const bodyOf = (r: ChatRecord) => (r.info?.body ?? "").replace(/Test conditions?:[^\n]*/i, "").trim();
const nameOf = (r: ChatRecord) => r.info?.name ?? r.title;

const docs = (records: ChatRecord[]) =>
  index(records.map((r) => ({ item: r, title: nameOf(r), text: [bodyOf(r), r.info?.reason, r.info?.caveat, r.info?.brief, r.info?.assets, r.info?.metric, r.info?.campaign].filter(Boolean).join(". ") })));

// ---------------------------------------------------------------------------------------------
// What one record says, in plain words
// ---------------------------------------------------------------------------------------------

const VERDICT: Record<string, string> = { gain: "the result was a gain", decline: "the result was a decline", flat: "it made no clear difference", inconclusive: "the result was inconclusive" };

/** The one-line version, for the top of an answer. */
function short(r: ChatRecord, question: string, t: Date): string {
  const i = r.info!;
  const name = nameOf(r);
  const when = r.date ? formatDay(r.date, t) : "";
  const says = (n = 1) => bestSentences(question, bodyOf(r), n).join(" ");
  switch (r.type) {
    case "outcome":
      return `${quoted(name)} was reviewed on ${when}, and ${VERDICT[i.result ?? ""] ?? "a result was recorded"}. ${says()}`;
    case "decision":
      return `${i.result === "rejected" ? "This was turned down" : "This was agreed"} on ${when}: ${stop(lower(name))}${i.reason ? ` The reason given: ${stop(lower(i.reason))}` : " No reason was recorded."}`;
    case "strategy":
      if (i.kind === "goal" || i.kind === "measure") return `${i.current ? "The" : "An earlier"} ${i.kind === "goal" ? "goal" : "success measure"} ${i.current ? "is" : "was"} ${i.kind === "goal" ? `to ${lower(name)}` : lower(name)}${i.target ? `: ${lower(i.metric ?? "")}, from ${i.baseline ?? "no baseline"} to ${i.target}` : ""}. ${i.current ? `It has been in effect since ${when}.` : `It ended on ${i.until ? formatDay(i.until, t) : "an unrecorded date"}.`}`;
      if (i.kind === "message") return i.current ? `The approved message is ${quoted(name)}. ${i.body ?? ""}`.trim() : `${quoted(name)} is no longer in effect${i.until ? `: it ended on ${formatDay(i.until, t)}` : ""}. ${i.body ?? ""}`.trim();
      if (i.kind === "moment" && i.happens) return `${name} is on ${formatDay(i.happens, t)}.`;
      return `${stop(name)} ${i.body ?? ""}`.trim();
    case "plan":
      return `${r.channel} has ${quoted(name)} ${i.status === "live" ? "live" : i.status === "reviewed" ? "finished" : "planned"}${i.launch ? `, ${i.launch < t ? "launched" : "launching"} ${formatDay(i.launch, t)}` : ""}. ${stop(i.brief ?? "")}`.trim();
    case "dependency":
      return `${r.channel ?? "The campaign"} needs ${quoted(name)}${r.date ? ` by ${formatDay(r.date, t)}` : ""}. ${i.owner ? `${i.owner} owns it.` : "Nobody owns it yet."}`;
    case "task":
      return `${r.channel ?? "The team"} has ${quoted(name)} ${i.status === "doing" ? "in progress" : "to do"}${r.date ? `, due ${formatDay(r.date, t)}` : ""}.`;
    case "campaign":
      return `${quoted(name)} runs to ${i.until ? formatDay(i.until, t) : "an open date"}${i.launch ? `, with a launch date of ${formatDay(i.launch, t)}` : ""}. ${i.body ?? ""}`.trim();
    default:
      return `${r.channel}, ${when}: ${stop(name)} ${says()}`.trim();
  }
}

/** The fuller version, with whatever the reader needs to weigh it: conditions, caveats, reasons. */
function full(r: ChatRecord, question: string, t: Date): string {
  const i = r.info!;
  if (r.type === "outcome") return `${stop(`${nameOf(r)}, reviewed ${formatDay(r.date!, t)}: ${VERDICT[i.result ?? ""] ?? "a result was recorded"}`)} ${i.body ?? ""}${i.caveat ? ` Keep in mind: ${i.caveat}` : ""}`;
  if (r.type === "update") {
    const c = conditionsOf(i.body ?? "");
    const said = bestSentences(question, bodyOf(r), 2).join(" ");
    return `${r.shared ? r.channel : "Your team's own draft"}, ${formatDay(r.date!, t)}: ${stop(nameOf(r))} ${said}${c ? ` Test conditions: ${c}` : ""}`.trim();
  }
  if (r.type === "strategy" && i.reason && (i.kind === "goal" || i.kind === "measure")) return `${short(r, question, t)} Why: ${stop(i.reason)}`;
  return short(r, question, t);
}

const point = (r: ChatRecord, question: string, t: Date): Answer["points"][number] => ({ type: "observation", text: full(r, question, t), refs: [r.ref] });

// ---------------------------------------------------------------------------------------------
// Choosing the records
// ---------------------------------------------------------------------------------------------

export type Choice = {
  reading: Reading;
  /** Best first. */
  refs: string[];
  /** The clearest match's score, 0 to 1. */
  best: number;
  /** When nothing answers it: what the question names that no record mentions, and the closest record there is. */
  missing?: string[];
  closest?: string;
};

const byDate = (a: ChatRecord, b: ChatRecord) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0);
const soonest = (a: ChatRecord, b: ChatRecord) => (startOf(a)?.getTime() ?? Infinity) - (startOf(b)?.getTime() ?? Infinity);
const startOf = (r: ChatRecord) => r.info?.launch ?? r.info?.happens ?? null;

/** Rank records for a question about something in particular. */
function lookUp(question: string, reading: Reading, pool: ChatRecord[], t: Date, prev: Previous | null, all: ChatRecord[]): Ranked<ChatRecord>[] {
  const ix = docs(pool);
  const lead = prev && reading.followUp ? all.find((r) => prev.refs.includes(r.ref)) : undefined;
  const context = lead ? new Map(ix.search(`${prev!.question} ${nameOf(lead)}`).map((r) => [r.item.ref, r.score])) : null;
  const wantsResult = /\b(did|does|do|was|were|has|have|is|are|how)\b.*\b(work|works|worked|help|helped|helps|worth|go|went|perform\w*|better|best|well|sell(ing|s)?|sold|doing|trending|change[ds]?|affect\w*|matter|tell|teach|taught|learn\w*|tried|tested|happen\w*|get|gets|got|bring|brought)\b|\b(which|what)\b.*\b(gets?|brings?|drives?|drove|sells?|converts?|performs?)\b|\bwhat (happened|did we learn)\b|\bresults?\b|\b(people|shoppers?|customers?|followers?|audience|they)\b.*\b(sa(y|id|ying)|th(ink|ought)|react\w*|respon(d|ded|se)|like[ds]?|lov(e|ed)|prefer\w*)\b|\b(reactions?|responses?|feedback)\b/i.test(question);
  const wantsTest = /\b(test(s|ed|ing)?|tr(y|ied)|trials?|experiment(s|ed)?)\b/i.test(question);
  const wantsMove = MOVES.test(question);
  const wantsReason = reading.intent === "why";
  const wantsWork = /\b(making|creating|building|working on|planning|planned|using|making|filming|shooting)\b/i.test(question);
  const wantsDate = /^\s*when\b|\b(what|which) (date|day|time)\b/i.test(question);
  const wantsTime = /\b(what|which) (time|day|days|hours?)\b/i.test(question);
  const wantsStatus = /\byet\b|\b(has|have|is|are)\b.*\b(been|ready|done|booked|finished|confirmed|arranged|agreed|planned|signed off)\b/i.test(question);
  const { span } = reading;
  const ranked = ix.search(question).map((r) => {
    const { item } = r;
    let s = r.score;
    if (context) s = 0.72 * s + 0.28 * (context.get(item.ref) ?? 0) + (lead!.info?.campaign && item.info?.campaign === lead!.info.campaign ? 0.1 : 0);
    if (r.score > 0.2 || context) {
      // What something did is shown by results and tests, not by goals, plans or approved wording.
      if (wantsResult) s += item.type === "outcome" ? 0.1 : RESULTS.has(item.info?.kind ?? "") ? 0.07 : item.type === "strategy" ? -0.1 : 0;
      if (wantsTest) s += item.info?.kind === "test" ? 0.12 : item.type === "outcome" ? 0.06 : 0;
      // "How big was the jump in…?" is answered by a record that says something moved.
      if (wantsMove && (item.type === "outcome" || FINDINGS.has(item.info?.kind ?? "")) && MOVES.test(`${nameOf(item)} ${item.info?.body ?? ""}`)) s += 0.12;
      if (wantsReason) s += item.type === "decision" ? 0.12 : item.type === "strategy" ? 0.05 : 0;
      if (wantsWork) s += item.type === "plan" ? 0.12 : item.info?.kind === "planned" ? 0.06 : 0;
      if (wantsDate) s += startOf(item) || item.info?.kind === "planned" || item.info?.kind === "live" || TIMES.test(item.info?.body ?? "") ? 0.06 : 0;
      else if (!wantsStatus && (item.type === "task" || item.type === "campaign")) s -= 0.06;
      if (wantsTime && r.score > 0.4 && TIMES.test(`${nameOf(item)} ${item.info?.body ?? ""}`)) s += 0.3;
      if (wantsStatus) s += ["planned", "live"].includes(item.info?.kind ?? "") || item.type === "task" || item.type === "decision" ? 0.08 : 0;
      if (span && item.date && item.type === "update" && item.date >= span.from && item.date <= span.to) s += 0.1;
      if (reading.channels.includes(item.channel ?? "")) s += 0.05;
      if (item.date && item.type === "update" && daysBetween(item.date, t) <= 30) s += 0.02;
    }
    return { ...r, score: s };
  });
  return ranked.sort((a, b) => b.score - a.score);
}

/** Keep the clear matches: those close to the best one, one per subject. */
function keep(ranked: Ranked<ChatRecord>[], limit: number, ratio = 0.78): ChatRecord[] {
  const top = ranked[0]?.score ?? 0;
  if (top < MATCH) return [];
  // The runner-up gets the benefit of the doubt; a third or fourth has to be nearly as good as the first.
  return ranked.filter((r, i) => r.score >= Math.max(MATCH, top * (i === 1 ? Math.min(ratio, 0.65) : ratio))).slice(0, limit).map((r) => r.item);
}

/** Decide which of these records answer the question. The same records and question give the same choice. */
export function choose(question: string, records: ChatRecord[], t: Date, prev: Previous | null): Choice {
  const channelNames = [...new Set(records.map((r) => r.channel).filter((c): c is string => !!c))];
  let reading = readQuestion(question, t, { channels: channelNames, hasPrevious: !!prev });
  // "And what about CRM?" asks the last question again, for another channel.
  if (reading.followUp && prev && !terms(reading.topic).length && reading.intent === "lookup" && reading.channels.length) {
    const before = readQuestion(prev.question, t, { channels: channelNames });
    reading = { ...before, channels: reading.channels, span: reading.span ?? before.span, followUp: true };
  }
  const { intent, topic, span, channels } = reading;
  const has = terms(topic).length > 0;
  const inSpan = (r: ChatRecord) => !span || (!!r.date && r.date >= span.from && r.date <= span.to);
  const inChannel = (r: ChatRecord) => !channels.length || channels.includes(r.channel ?? "");
  const updates = records.filter((r) => r.type === "update");
  const done = (rs: ChatRecord[], best = 1): Choice => ({ reading, refs: rs.map((r) => r.ref), best });
  /** From a set of candidates: the ones about the subject, or all of them in order when there is none. */
  const among = (pool: ChatRecord[], order: (a: ChatRecord, b: ChatRecord) => number, limit = 4): Choice | null => {
    if (!has) return pool.length ? done([...pool].sort(order).slice(0, limit)) : null;
    const ranked = docs(pool).search(topic);
    const kept = keep(ranked, limit, 0.7);
    return kept.length ? done(kept, ranked[0].score) : null;
  };

  const strategy = records.filter((r) => r.type === "strategy");
  let found: Choice | null = null;
  switch (intent) {
    case "unowned": {
      // Those about the subject if any are; otherwise all of them, since they are few and all matter.
      const open = records.filter((r) => r.type === "dependency" && !r.info?.owner);
      found = among(open, soonest, 5) ?? done(open.sort(soonest).slice(0, 5));
      break;
    }
    case "needs":
      found = among(records.filter((r) => r.type === "dependency" || (r.info?.kind === "planned" && /\bneeds?\b/i.test(r.text))), soonest, 5);
      break;
    case "declined":
      found = among(records.filter((r) => r.type === "decision" && r.info?.result === "rejected"), byDate);
      break;
    case "wrong":
      if (!has) {
        const bad = records.filter((r) => r.type === "outcome" && inSpan(r) && r.info?.result === "decline").sort(byDate);
        const unsure = records.filter((r) => r.type === "outcome" && inSpan(r) && (r.info?.result === "inconclusive" || r.info?.result === "flat")).sort(byDate);
        found = done([...bad, ...unsure].slice(0, 4));
      }
      break;
    case "unclear":
      found = among(records.filter((r) => (r.type === "outcome" && ["inconclusive", "flat"].includes(r.info?.result ?? "")) || (r.info?.kind === "test" && /\bno clear\b|\binconclusive\b/i.test(nameOf(r)))), byDate);
      break;
    case "todo":
      found = among(records.filter((r) => r.type === "task" || r.type === "dependency"), (a, b) => (a.date?.getTime() ?? Infinity) - (b.date?.getTime() ?? Infinity), 5);
      break;
    case "identity":
      found = done(strategy.filter((r) => r.info?.current && ["positioning", "audience"].includes(r.info?.kind ?? "")).sort((a, b) => Number(b.info?.kind === "positioning") - Number(a.info?.kind === "positioning")).slice(0, 2));
      break;
    case "worked":
      found = done(records.filter((r) => r.type === "outcome" && inSpan(r) && r.info?.result === "gain").sort((a, b) => Number(b.info?.strength === "strong") - Number(a.info?.strength === "strong") || byDate(a, b)).slice(0, 4));
      break;
    case "asking":
      found = among(updates.filter((r) => r.info?.kind === "question" && inSpan(r) && inChannel(r)), byDate, 3);
      break;
    case "message": {
      const all = strategy.filter((r) => r.info?.kind === "message");
      const ranked = docs(all).search(topic || question);
      const top = ranked[0]?.item;
      const live = ranked.map((r) => r.item).filter((r) => r.info?.current);
      // "Can I say 20% off?" is about that message even when it has ended; otherwise only live ones count.
      const named = top && !top.info?.current && ranked[0].score >= 0.5 && ranked[0].words >= 0.5;
      found = done([...(named ? [top] : []), ...live.slice(0, named ? 1 : 2)], ranked[0]?.score ?? 0);
      break;
    }
    case "launching": {
      const ahead = records.filter((r) => (r.type === "plan" || r.type === "campaign" || r.info?.kind === "moment") && startOf(r) && startOf(r)! >= t && inChannel(r));
      found = among(has ? ahead : ahead.filter((r) => startOf(r)! <= addDays(t, 45)), soonest, 5) ?? (has ? null : among(ahead, soonest, 3));
      break;
    }
    case "now": {
      const live = strategy.filter((r) => r.info?.current && ["goal", "measure", "audience"].includes(r.info.kind ?? ""));
      const people = /\bwho\b|\baudiences?\b/i.test(question);
      const rank = { goal: 1, measure: 2, audience: people ? 0 : 3 } as Record<string, number>;
      if (people) {
        found = done([...live].sort((a, b) => rank[a.info!.kind!] - rank[b.info!.kind!]).slice(0, 2));
        break;
      }
      found = among(live, (a, b) => rank[a.info!.kind!] - rank[b.info!.kind!] || byDate(a, b)) ?? (has ? done([...live].sort((a, b) => rank[a.info!.kind!] - rank[b.info!.kind!]).slice(0, 3)) : null);
      break;
    }
    case "past": {
      const stillLive = new Set(strategy.filter((r) => r.info?.current).map((r) => r.info?.lineage));
      const old = strategy.filter((r) => !r.info?.current && ["goal", "measure", "audience"].includes(r.info?.kind ?? ""));
      const replaced = (r: ChatRecord) => Number(stillLive.has(r.info?.lineage));
      const kind = (r: ChatRecord) => Number(r.info?.kind !== "goal");
      found = done([...old].sort((a, b) => replaced(a) - replaced(b) || kind(a) - kind(b) || byDate(a, b)).slice(0, 4));
      break;
    }
    case "changed": {
      const s = span ?? { from: addDays(t, channels.length ? -30 : -7), to: t, label: channels.length ? "the last month" : "the last seven days" };
      if (has) {
        // "What is Paid search doing for Christmas?": that team's plans and updates on it, or failing that anything on it.
        const about = among(records.filter((r) => inChannel(r) && ((r.type === "plan" && r.shared && r.info?.status !== "reviewed") || (r.type === "update" && r.shared && r.date && r.date >= (span ?? { from: addDays(t, -90) }).from && r.date <= s.to))), byDate);
        reading = { ...reading, intent: "lookup" };
        if (about) return { ...about, reading };
        break;
      }
      reading = { ...reading, span: s };
      const pool = updates.filter((r) => r.shared && inChannel(r) && r.date && r.date >= s.from && r.date <= s.to);
      found = done(pool.sort(byDate).slice(0, 6));
      break;
    }
    case "others":
    case "next":
      return done([]); // worked out for the asking team in step 2
    default:
  }
  if (found && (found.refs.length || !has)) return found;

  // A period narrows the answer when something in it fits; otherwise older records still answer, with their dates.
  const within = span ? lookUp(question, reading, records.filter((r) => r.type !== "update" || inSpan(r)), t, prev, records) : [];
  const anytime = lookUp(question, reading, records, t, prev, records);
  const useSpan = within[0]?.item.type === "update" && within[0].score >= Math.max(0.55, 0.85 * (anytime[0]?.score ?? 0));
  const pool = useSpan ? within.map((r) => r.item) : records;
  const ranked = useSpan ? within : anytime;
  // A follow-up with no subject of its own ("when was that?") is about the last answer's main record.
  if (reading.followUp && prev && !has) {
    const same = prev.refs.map((x) => records.find((r) => r.ref === x)).filter((r): r is ChatRecord => !!r).slice(0, 2);
    if (same.length) return done(same);
  }
  let kept = keep(ranked, 4);
  if (!ranked.length) return { reading: { ...reading, intent: "lookup" }, refs: [], best: 0 };
  // "Our best email" is asked of results, not of whatever mentions email most.
  if (reading.best && has) {
    const results = lookUp(topic, reading, pool.filter((r) => r.info?.result === "gain" || r.info?.kind === "result" || r.info?.kind === "test"), t, null, records);
    if ((results[0]?.score ?? 0) >= Math.max(MATCH, 0.6 * ranked[0].score)) kept = keep(results, 4);
  }
  // "Did that change what people clicked on?" is first of all about the last answer.
  if (reading.followUp && prev && /\b(did|does|do|was|were|is|are|has|have|will|would|could|should) (that|this|it|they|those|these)\b/i.test(question)) {
    const lead = records.find((r) => r.ref === prev.refs[0]);
    if (lead) kept = [lead, ...kept.filter((r) => r !== lead)].slice(0, 4);
  } else if (ranked[0] && ranked[0].words < 0.6 && ranked[0].meaning < 0.7) {
    // It names something no record mentions, and what's left of the question is only a loose match.
    const missing = docs(records).missing(question);
    if (missing.length) return { reading: { ...reading, intent: "lookup" }, refs: [], best: 0, missing, closest: ranked[0].score >= MATCH ? ranked[0].item.ref : undefined };
  }
  // "Why did we … last quarter?" is also answered by what the goals were then.
  if (intent === "why" && PAST.test(question) && has) {
    const then = keep(docs(strategy.filter((r) => !r.info?.current)).search(topic), 2);
    kept.push(...then.filter((r) => !kept.includes(r)));
  }
  if (reading.intent !== "why") reading = { ...reading, intent: "lookup" };
  return { reading, refs: kept.map((r) => r.ref), best: ranked[0]?.score ?? 0 };
}

/** Add the asker's own private drafts, when one answers the question. Only they see it, so it never enters the shared facts. */
export function withOwnDrafts(question: string, choice: Choice, all: ChatRecord[], t: Date): Choice {
  if (choice.reading.intent !== "lookup" || choice.reading.followUp || choice.reading.money) return choice;
  const mine = choose(question, all.filter((r) => !r.shared), t, null);
  const add = mine.refs.filter((r) => mine.best >= Math.max(MATCH, choice.best * 0.8) && !choice.refs.includes(r)).slice(0, 1);
  return add.length ? { ...choice, refs: [...choice.refs, ...add], best: Math.max(choice.best, mine.best) } : choice;
}

/** The records worth sending to Claude for a question: what answers it, plus what is current. Keeps each call small. */
export function recordsToRead(question: string, shared: ChatRecord[], choice: Choice, t: Date): ChatRecord[] {
  const related = new Set([...choice.refs, ...docs(shared).search(question, { limit: 30, min: 0.25 }).map((r) => r.item.ref)]);
  return shared.filter(
    (r) =>
      related.has(r.ref) ||
      (r.type === "update" && !!r.date && r.date >= addDays(t, -21)) ||
      (r.type === "plan" && r.info?.status !== "reviewed") ||
      (r.type === "strategy" && !!r.info?.current) ||
      r.type === "dependency",
  );
}

// ---------------------------------------------------------------------------------------------
// How a finding bears on a plan
// ---------------------------------------------------------------------------------------------

export type PlanText = { id: string; campaign: string | null; title: string; objective: string; message: string; brief: string; assets: string };
export type Finding = { title: string; body: string; kind?: string; campaign?: string | null };
/** How well a finding must fit a plan to be worth raising. Set from the scored pairs in evals/. */
export const FITS = 0.36;
export type Bearing = { id: string; score: number; /** The part of the plan it touches. */ part: string; shared: string[] };

const planParts = (p: PlanText) => [p.title, p.objective, ...`${p.brief} ${p.assets}`.split(/[:;,.()]\s*|\s+and\s+/)].map((s) => s.trim()).filter((s) => s.split(/\s+/).length >= 2);

/** Given the plans, returns a function that says which of them a finding bears on, best first. */
export function bearingOn(plans: PlanText[]): (finding: Finding) => Bearing[] {
  const ix = index(plans.map((p) => ({ item: p, title: `${p.title}. ${p.objective}`, text: `${p.brief} ${p.assets} ${p.message}` })));
  const parts = new Map(plans.map((p) => [p.id, index(planParts(p).map((s) => ({ item: s, title: s, text: "" })))]));
  return (finding) => {
    const first = sentences(finding.body.replace(/Test conditions?:[^\n]*/i, "")).slice(0, 2).join(" ");
    const byTitle = new Map(ix.search(finding.title).map((r) => [r.item.id, r]));
    return ix
      .search(`${finding.title}. ${first}`)
      .map((r) => {
        const a = byTitle.get(r.item.id)!;
        const part = parts.get(r.item.id)!.search(finding.title, { limit: 1 })[0];
        // The team that shared it often said which campaign it is for, which says a lot about where it's useful.
        const campaign = !finding.campaign || !r.item.campaign ? 0 : finding.campaign === r.item.campaign ? 0.15 : -0.15;
        // "Now live" is news more than a finding.
        const news = finding.kind === "live" ? -0.05 : 0;
        return { id: r.item.id, score: 0.5 * a.score + 0.5 * r.score + campaign + news, part: part && part.score > 0.3 ? part.item : r.item.title, shared: a.shared.length ? a.shared : r.shared };
      })
      .sort((x, y) => y.score - x.score);
  };
}

const findingOf = (r: ChatRecord): Finding => ({ title: nameOf(r), body: bodyOf(r), kind: r.info?.kind, campaign: r.info?.campaign });
const planText = (r: ChatRecord): PlanText => ({ id: r.ref, campaign: r.info?.campaign ?? null, title: nameOf(r), objective: r.info?.body ?? "", message: r.info?.message ?? "", brief: r.info?.brief ?? "", assets: r.info?.assets ?? "" });

/** What a team might do with a finding, by what kind of finding it is. */
export function actionFor(kind: string | undefined, title: string, channel: string) {
  const t = quoted(title);
  if (kind === "question") return `Answer what shoppers are asking ${channel}: ${t}`;
  if (kind === "test") return `Try what ${channel}'s test found: ${t}`;
  if (kind === "result") return `Build on ${channel}'s result: ${t}`;
  if (kind === "caveat") return `Allow for what ${channel} flagged: ${t}`;
  return `Respond to what ${channel} is seeing: ${t}`;
}

// ---------------------------------------------------------------------------------------------
// Writing the answer
// ---------------------------------------------------------------------------------------------

const NOT_PROOF = "Results are changes that were seen after the work, not proof that the work caused them.";
const MONEY_NOTE = "Fees, invoices and spend are never used in Brand chat. People with billing access can see them on the Billing page.";

export function writeAnswer(question: string, persp: Perspective, facts: Facts, choice: Choice, all: ChatRecord[], t: Date): Answer {
  const byRef = new Map(all.map((r) => [r.ref, r]));
  const { reading } = choice;
  const chosen = choice.refs.map((r) => byRef.get(r)).filter((r): r is ChatRecord => !!r);
  const whole = !persp.channelId;
  const answer: Answer = { headline: "", byChannel: [], points: [], approvedMessage: null, gaps: [], proposal: null };

  if (reading.money && (reading.intent === "lookup" || reading.intent === "asking")) {
    answer.headline = MONEY_NOTE;
    answer.gaps.push("Ask about plans, findings, results, goals or decisions and the answer will come from the records.");
    return answer;
  }
  if (reading.money) answer.gaps.push(MONEY_NOTE);

  const myPlans = all.filter((r) => r.type === "plan" && r.shared && r.channel === persp.channelName && r.info?.status !== "reviewed");
  if (reading.intent === "others" || reading.intent === "next") return forTheTeam(question, persp, facts, reading, all, myPlans, t, answer);

  if (!chosen.length) {
    const nothing: Partial<Record<Reading["intent"], string>> = {
      unowned: "Everything the campaigns need has an owner.",
      declined: "No idea has been turned down on record.",
      wrong: "No reviewed result shows a decline, and none was inconclusive.",
      worked: "No reviewed result shows a gain yet.",
      launching: "Nothing with a launch date is coming up.",
      todo: "Nothing is on the to-do list.",
      unclear: "Every reviewed result gave a clear answer.",
      changed: `No shared updates${reading.channels.length ? ` from ${list(reading.channels)}` : ""} in ${reading.span?.label ?? "that period"}.`,
      now: "No goal is in effect at the moment.",
      past: "No earlier goals are on record.",
      message: "No approved message is on record.",
    };
    const named = choice.missing?.length ? list(choice.missing.slice(0, 2).map((w) => `"${w}"`)) : null;
    answer.headline = nothing[reading.intent] ?? (named ? `Nothing on record mentions ${named}.` : "Nothing on record covers that.");
    const closest = choice.closest ? byRef.get(choice.closest) : undefined;
    if (closest) answer.gaps.push(`The closest record is ${quoted(nameOf(closest))}, but it isn't about that.`);
    if (!nothing[reading.intent]) {
      const dated = all.filter((r) => r.type === "update" && r.date).sort((a, b) => a.date!.getTime() - b.date!.getTime());
      answer.gaps.push(`No update, plan, result, goal or decision you can see mentions it${dated.length ? `, back to ${formatDay(dated[0].date!, t)}` : ""}. If a team knows, ask them to share an update.`);
    }
    return answer;
  }

  const top = chosen[0];
  answer.points = chosen.map((r) => point(r, question, t));
  answer.headline = headlineFor(question, reading, chosen, t);

  if (chosen.some((r) => r.type === "outcome")) answer.gaps.push(NOT_PROOF);
  const dates = chosen.filter((r) => r.type === "update" || r.type === "outcome").map((r) => r.date).filter((d): d is Date => !!d);
  if (reading.intent === "lookup" && dates.length) {
    const newest = dates.reduce((a, b) => (a > b ? a : b));
    if (daysBetween(newest, t) > 60) answer.gaps.push(`The newest record on this is from ${formatDay(newest, t)}, so check whether it still holds.`);
  }
  if (reading.intent === "message") {
    const live = chosen.find((r) => r.info?.current);
    if (live) answer.approvedMessage = { text: nameOf(live), ref: live.ref };
  }
  // Another team's finding that bears on the asker's own plan: offer to use it, marked as an idea.
  const usable = chosen.find((r) => r.type === "update" && r.shared && FINDINGS.has(r.info?.kind ?? "") && r.channel !== persp.channelName);
  if (!whole && usable && myPlans.length && ["lookup", "asking"].includes(reading.intent) && usable === top) {
    const fit = bearingOn(myPlans.map(planText))(findingOf(usable))[0];
    if (fit && fit.score >= FITS) suggest(answer, myPlans.find((p) => p.ref === fit.id)!, [{ r: usable, part: fit.part }]);
  }
  return answer;
}

function headlineFor(question: string, reading: Reading, chosen: ChatRecord[], t: Date): string {
  const top = chosen[0];
  const more = chosen.length - 1;
  const rest = more > 0 ? ` ${count(more, "more record")} on this ${more === 1 ? "is" : "are"} below.` : "";
  switch (reading.intent) {
    case "unowned":
      return `${count(chosen.length, "need")} on the campaigns ${chosen.length === 1 ? "has" : "have"} no owner yet: ${list(chosen.map((r) => quoted(nameOf(r))))}. Nobody has picked ${chosen.length === 1 ? "it" : "them"} up.`;
    case "needs":
      return `${count(chosen.length, "open need")}: ${list(chosen.map((r) => (r.type === "dependency" ? `${r.channel ?? "the campaign"} needs ${quoted(nameOf(r))}` : `${r.channel}: ${lower(nameOf(r))}`)))}.`;
    case "declined":
      return `${count(chosen.length, "idea")} ${chosen.length === 1 ? "was" : "were"} turned down. ${chosen.map((r) => `${quoted(nameOf(r))} on ${formatDay(r.date!, t)}${r.info?.reason ? `: ${stop(lower(r.info.reason))}` : "."}`).slice(0, 2).join(" ")}`;
    case "wrong": {
      const down = chosen.filter((r) => r.info?.result === "decline").length;
      return `${down ? `${count(down, "reviewed result")} went down` : "No reviewed result went down"}${chosen.length > down ? `, and ${chosen.length - down} gave no clear answer` : ""}. ${short(top, question, t)}`;
    }
    case "worked":
      return `${count(chosen.length, "reviewed result")} showed a gain. The clearest: ${short(top, question, t)}`;
    case "asking":
      return `${chosen.length === 1 ? "Yes, this has come up" : `${count(chosen.length, "question")} from shoppers ${chosen.length === 1 ? "is" : "are"} on record`}. ${terms(reading.topic).length ? "The closest" : "The newest"}: ${lower(stop(nameOf(top)))} ${bestSentences(question, bodyOf(top), 1).join(" ")}`;
    case "message":
      return top.info?.current ? short(top, question, t) : `No. ${short(top, question, t)}${chosen[1] ? ` Use ${quoted(nameOf(chosen[1]))} instead.` : ""}`;
    case "launching":
      return `${top.channel ? `${top.channel}'s ` : ""}${quoted(nameOf(top))} is next, ${ago(startOf(top)!, t)} on ${formatDay(startOf(top)!, t)}.${more ? ` ${count(more, "more date")} ${more === 1 ? "is" : "are"} below.` : ""}`;
    case "changed": {
      const who = [...new Set(chosen.map((r) => r.channel!))];
      return `${count(chosen.length, "update")} from ${list(who)} in ${reading.span!.label}. The newest: ${lower(nameOf(top)) === nameOf(top) ? stop(nameOf(top)) : stop(nameOf(top))}`;
    }
    case "unclear":
      return `${count(chosen.length, "test")} gave no clear answer. The latest: ${short(top, question, t)}`;
    case "todo":
      return `${count(chosen.length, "thing")} still to do${terms(reading.topic).length ? " on this" : ""}. ${short(top, question, t)}`;
    case "past":
      return `Before the current goals: ${short(top, question, t)}`;
    default:
      return `${/^\s*(have|has|did) (we|anyone|the|it|they)\b.*\b(ever|tested|tried|asked)\b/i.test(question) ? "Yes. " : ""}${short(top, question, t)}${rest}`;
  }
}

/** Add an idea to test, and the change to the asker's plan that would do it. */
function suggest(answer: Answer, plan: ChatRecord, uses: { r: ChatRecord; part: string }[]) {
  const name = nameOf(plan);
  for (const { r, part } of uses) {
    answer.points.push({
      type: "hypothesis",
      text: `${stop(actionFor(r.info?.kind, nameOf(r), r.channel ?? "the other team"))} It touches ${part === name ? `your plan ${quoted(name)}` : `${quoted(part)} in ${quoted(name)}`}. Test it before treating it as proven.`,
      refs: [r.ref],
    });
  }
  const change = uses.map(({ r }) => lower(actionFor(r.info?.kind, nameOf(r), r.channel ?? "the other team"))).join("; ");
  answer.proposal = {
    planRef: plan.ref,
    title: uses.length === 1 ? `Use ${uses[0].r.channel}'s finding in ${name}` : `Update ${name} using other teams' findings`,
    change: `Add to the brief: ${change}.`,
    newBrief: `${plan.info?.brief ?? ""}\n\nAdded after other teams' findings: ${change}.`.trim(),
    sourceRefs: uses.map(({ r }) => r.ref),
  };
}

/** "What are the other teams doing?" and "What should I do next?", for the asking team. */
function forTheTeam(question: string, persp: Perspective, facts: Facts, reading: Reading, all: ChatRecord[], myPlans: ChatRecord[], t: Date, answer: Answer): Answer {
  const byRef = new Map(all.map((r) => [r.ref, r]));
  const whole = !persp.channelId;
  const since = reading.span?.from ?? addDays(t, -30);
  // Which of my plans is the question about? The one it names, else the next to launch.
  const named = myPlans.length > 1 && terms(reading.topic).length ? docs(myPlans).search(reading.topic)[0] : undefined;
  const upcoming = [...myPlans].sort((a, b) => Number((startOf(a) ?? t) < t) - Number((startOf(b) ?? t) < t) || soonest(a, b));
  const plan = named && named.score >= 0.35 ? named.item : upcoming[0];

  const recent = all.filter((r) => r.type === "update" && r.shared && r.channel !== persp.channelName && FINDINGS.has(r.info?.kind ?? "") && r.date && r.date >= since).sort(byDate);
  const bears = bearingOn(all.filter((r) => r.type === "plan" && r.shared && r.info?.status !== "reviewed").map(planText));
  const judged = recent.map((r) => {
    const b = plan ? bears(findingOf(r)).find((x) => x.id === plan.ref) : undefined;
    return { r, part: b?.part ?? "", fit: (b?.score ?? 0) + Math.max(0, 0.12 - daysBetween(r.date!, t) * 0.006) };
  });
  // "What is everyone working on?" asks for plans; "what are they seeing?" asks for findings.
  if (reading.intent === "others" && /\b(doing|working|work|planning|plans?|making|up to|launching)\b/i.test(question) && !/\b(see(ing|n)?|f[io](u?)nd(ing|ings)?|learn\w*|notic\w*)\b/i.test(question)) {
    const plans = new Map<string, ChatRecord>();
    for (const p of all.filter((r) => r.type === "plan" && r.shared && r.channel && r.channel !== persp.channelName && r.info?.status !== "reviewed").sort((a, b) => Number((startOf(a) ?? t) < t) - Number((startOf(b) ?? t) < t) || soonest(a, b))) if (!plans.has(p.channel!)) plans.set(p.channel!, p);
    if (plans.size) {
      const lead = [...plans.values()];
      answer.points = lead.map((p) => point(p, question, t));
      answer.headline = `${count(lead.length, whole ? "team" : "other team")} ${lead.length === 1 ? "has" : "have"} work under way: ${list(lead.map((p) => `${p.channel} on ${quoted(nameOf(p))}`))}.`;
      for (const c of facts.channels.filter((x) => x.channel !== persp.channelName)) answer.byChannel.push({ channel: c.channel, plannedOrLive: c.plannedOrLive, changed: c.changed || "Nothing new in the last two weeks.", relevance: "", nextStep: "", refs: c.refs });
      answer.gaps.push(...facts.gaps);
      return answer;
    }
  }
  const useful = plan ? judged.filter((x) => x.fit >= FITS).sort((a, b) => b.fit - a.fit).slice(0, 3) : [];
  const shown = useful.length ? useful : judged.slice(0, 3);

  if (reading.intent === "next") {
    const mine = (r: ChatRecord) => whole || r.channel === persp.channelName;
    const jobs = [
      ...all.filter((r) => r.type === "dependency" && (whole ? !r.info?.owner : r.info?.owner === persp.channelName)),
      ...all.filter((r) => r.type === "task" && mine(r) && r.date && r.date <= addDays(t, 14)),
    ].sort((a, b) => (a.date?.getTime() ?? Infinity) - (b.date?.getTime() ?? Infinity)).slice(0, 3);
    for (const j of jobs) {
      const late = j.date && j.date < t;
      const due = j.date ? `${late ? "was due" : "is due"} ${formatDay(j.date, t)}` : "has no date";
      answer.points.push({ type: "recommendation", text: j.type === "task" ? `Finish ${quoted(nameOf(j))}: it ${due}.` : j.info?.owner ? `Deliver ${quoted(nameOf(j))} for ${j.channel ?? "the campaign"}: it ${due}.` : `Find an owner for ${quoted(nameOf(j))}: it ${due} and nobody has picked it up.`, refs: [j.ref] });
    }
  }
  for (const { r } of shown) answer.points.push(point(r, question, t));
  if (plan) {
    answer.points.push({ type: "observation", text: `Your plan: ${stop(nameOf(plan))}${plan.info?.launch ? ` It ${plan.info.launch < t ? "launched" : "launches"} ${formatDay(plan.info.launch, t)}.` : ""}`, refs: [plan.ref] });
    // What the asker's own team has said lately (a booked shoot, a live test), so the dates are in view.
    for (const r of all.filter((x) => x.type === "update" && x.shared && x.channel === persp.channelName && x.date && x.date >= addDays(t, -14)).sort(byDate).slice(0, 2)) {
      answer.points.push({ type: "observation", text: `Your team, ${formatDay(r.date!, t)}: ${stop(nameOf(r))}`, refs: [r.ref] });
    }
    if (shown.length) suggest(answer, plan, shown.map((x) => ({ r: x.r, part: x.part || nameOf(plan) })));
  }

  const partOf = new Map(judged.map((x) => [x.r.ref, x]));
  for (const c of facts.channels.filter((x) => x.channel !== persp.channelName)) {
    const recs = c.refs.map((r) => byRef.get(r)).filter((r): r is ChatRecord => !!r);
    const best = recs.map((r) => partOf.get(r.ref)).filter((x) => !!x).sort((a, b) => b.fit - a.fit)[0];
    const matters = best && plan && best.fit >= FITS;
    answer.byChannel.push({
      channel: c.channel,
      plannedOrLive: c.plannedOrLive,
      changed: c.changed || "Nothing new in the last two weeks.",
      relevance: matters ? `${quoted(nameOf(best.r))} touches ${best.part === nameOf(plan) ? "your plan" : `${quoted(best.part)} in your plan`}.` : best ? (whole ? "Worth knowing for the campaign." : "Good to know; it doesn't touch your plan directly.") : "Not much for you right now.",
      nextStep: matters ? `${actionFor(best.r.info?.kind, nameOf(best.r), c.channel)}.` : "No action needed.",
      refs: c.refs,
    });
  }

  const messages = all.filter((r) => r.type === "strategy" && r.info?.kind === "message" && r.info.current);
  const fits = messages.find((m) => plan && m.messageLineageId === plan.messageLineageId) ?? (plan ? docs(messages).search(`${nameOf(plan)} ${plan.info?.brief ?? ""}`)[0]?.item : undefined) ?? messages[0];
  if (fits) answer.approvedMessage = { text: nameOf(fits), ref: fits.ref };
  answer.gaps.push(...facts.gaps);

  const forWhom = whole ? "the brand" : persp.channelName;
  if (reading.intent === "next" && answer.points[0]?.type === "recommendation") {
    answer.headline = `Start with this: ${lower(answer.points[0].text)}${useful.length ? ` Then look at ${count(useful.length, "finding")} from other teams that ${useful.length === 1 ? "touches" : "touch"} your plan ${quoted(nameOf(plan!))}.` : ""}`;
  } else if (useful.length) {
    const lead = useful[0];
    answer.headline = `${count(useful.length, "finding")} from other teams ${useful.length === 1 ? "bears" : "bear"} on your plan ${quoted(nameOf(plan!))}. The closest is from ${lead.r.channel}: ${stop(lower(nameOf(lead.r)))}`;
  } else if (shown.length) {
    answer.headline = whole ? `The newest findings across the channels: ${list(shown.map((x) => `${x.r.channel} (${lower(nameOf(x.r))})`))}.` : `Nothing new from other teams touches ${forWhom}'s plans directly. The newest findings are below.`;
  } else answer.headline = "Nothing new from other teams in this period. The channel summaries are below.";
  return answer;
}

/** Two or three questions worth asking next, each of which the records can answer. */
export function followUpsFor(choice: Choice, all: ChatRecord[], persp: Perspective): string[] {
  const top = all.find((r) => r.ref === choice.refs[0]);
  const out: string[] = [];
  const campaign = top?.info?.campaign;
  if (campaign && all.filter((r) => r.info?.campaign === campaign && (r.type === "outcome" || FINDINGS.has(r.info.kind ?? ""))).length > 2) out.push(`What have we learned about ${campaign}?`);
  if (top?.type === "update" && top.channel && top.channel !== persp.channelName) out.push(`What has ${top.channel} shared in the last month?`);
  if (choice.reading.intent !== "next" && choice.refs.length) out.push("What should I do next?");
  return out.slice(0, 3);
}
