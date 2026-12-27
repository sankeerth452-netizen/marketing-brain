// Working out what a question is asking for: goals, results, what changed, what to do next, or just
// "what do we know about X". Also the dates it mentions, the channels it names, whether it follows on
// from the last answer, and whether it is about money (which Brand chat never uses).
// Plain patterns come first; a question worded another way is matched by meaning to example questions.
import { closeness } from "./meaning";
import { terms } from "./words";

export type Intent = "others" | "changed" | "next" | "unowned" | "needs" | "declined" | "wrong" | "worked" | "asking" | "message" | "launching" | "now" | "past" | "why" | "todo" | "unclear" | "identity" | "lookup";
export type Span = { from: Date; to: Date; label: string };
export type Reading = {
  intent: Intent;
  /** The question's subject, with the scaffolding taken off. Empty when it has none. */
  topic: string;
  channels: string[];
  span: Span | null;
  money: boolean;
  /** Asks for the best or strongest of something. */
  best: boolean;
  /** Leans on the previous answer ("and the landing page?", "why was that?"). */
  followUp: boolean;
};

export const PAST = /\b(last (quarter|season|year)|previous(ly)?|before|used to|earlier|former|old)\b/i;

const PATTERNS: [Intent, RegExp][] = [
  ["unowned", /\b(no|an?|without an?|needs? an?|missing an?|lacks? an?) owners?\b|\b(nobody|no one|who) (owns|is responsible|looks after)\b|\bun(owned|assigned|claimed)\b|\b(nobody|no one|hasn'?t( been)?|haven'?t( been)?|not( been)?|isn'?t|aren'?t)\b.{0,25}\b(pick(ed|ing)? (it |this |them )?up|tak(en|ing) (it |this |them )?on|claimed|assigned|covering|looking after|handling)\b|\b(fall(ing|en)?|slip(ping|ped)?) (through|between) the (cracks|gaps)\b|\bup for grabs\b/i],
  ["declined", /\b(sa(y|id) no|reject(ed)?|turn(ed)? down|dismiss(ed)?|ruled? out|knocked back|decided against|(did|do)(n'?t| not) go ahead)\b/i],
  ["unclear", /\b(inconclusive|unclear|no clear|no real|not clear|no (difference|answer))\b/i],
  ["todo", /\bto[-\s]do[-\s]?(list|s)\b|\b(left|still) to do\b|\btasks?\b|\boutstanding\b|\bon (my|our) (plate|list)\b|\bwho('s| is) (writing|making|building|doing|working on|handling)\b/i],
  ["identity", /\b(stand for|positioning|brand promise|known for)\b|\bkind of brand\b/i],
  ["others", /\b(other|another|rest of the|all the) (teams?|channels?|agenc(y|ies))\b|\bevery(one|body)( else)?('s| is| are)? (doing|working|seeing|up to|planning)\b|\beveryone else\b|\beach (team|channel)\b/i],
  ["next", /\bwhat (should|can|could|do|must) (i|we|my team) (do|focus|work|start|look)\b|\bnext steps?\b|\bwhere (should|do) (i|we) start\b|\b(do|tackle|look at) (next|first)\b|\banything\b.*\b(worr(y|ied)|concern(ed|ing)?|urgent|attention|watch)\b|\bneeds? (my|our) attention\b|\bkeep an eye on\b/i],
  ["message", /\b(which|what) (message|wording|line|tagline|slogan)\b|\b(can|may|could|should) (i|we) (still )?(say|use|mention|claim|write|promise)\b|\ballowed to\b|\bapproved (message|wording|line)s?\b|\blead with\b|\bkey messages?\b/i],
  ["why", /^\s*(so |and |but )?why\b|\bwhat('s| is| was) the reason\b|\breason(s|ing)? (for|behind)\b/i],
  ["wrong", /\b(went|go|gone|going) wrong\b|\b(did|do|does|has|have)(n'?t| not) work(ed)?\b|\bfail(ed|ures?)?\b|\bmistakes?\b|\bdisappoint\w*\b|\bbackfired?\b|\bflop(ped)?\b/i],
  ["worked", /\b(what|which)\b.*\b(worked|performed|went|did|doing) (best|well)\b|\bbiggest wins?\b|\bbest results?\b|\bsuccess(es|ful)?\b/i],
  ["needs", /\b(who|what|which|does any|is any)\w*\b.*\b(needs?|needed|waiting (on|for)|blocked|depends?|depending)\b/i],
  ["launching", /\bwhat('s| is| are)?( we)? (launch(es|ing)|coming up|going live|due to go live)\b|\bupcoming\b|\bcoming (up|soon)\b|\blaunch(es|ing) (soon|next|this|in)\b|\bwhen (do|does|is|are|will)\b.*\b(launch(ing)?|go(ing)? live|open)\b/i],
  ["now", /\b(aim(s|ing)?|targets?|goals?|priorit(y|ies|ise|ize|ised|ized)|success measures?|kpis?|objectives?|audiences?)\b|\bmeasure success\b|\bwho\b.*\b(reach(ing)?|sell(ing)? to|talk(ing)? to|aiming (at|for)|targeting)\b/i],
  ["asking", /\b(shoppers?|customers?|people|followers?|parents?|buyers?|any(one|body))\b.*\b(ask(s|ed|ing)?|messag(es?|ed|ing) (us|about)|want(s|ed)? to know|wonder(s|ing)?|worr(y|ies|ied)|confused?|complain\w*)\b|\bquestions? (do|did|are|from|people|shoppers|customers|we get)\b|\bworries\b/i],
  ["changed", /\bwhat('s| has| have| is| did)?( been)? (changed|new|happen(ed|ing)|moved)\b|\bcatch me up\b|\banything new\b|\bwhat did i miss\b|\bsummar(y|ise|ize)\b|\bround ?up\b/i],
];

// Taken off the question to leave its subject, by kind of question.
const SCAFFOLD: Partial<Record<Intent, RegExp>> = {
  unowned: /\b(owners?|owns?|owned|unowned|unassigned|responsible|needs?|look(s|ing)? after|nobody|no one|pick(ed|ing)? up|tak(en|ing) on|claimed|unclaimed|assigned|covering|handling|(fall|slipp?)(ing|en|ed)?|through|between|cracks|gaps|up for grabs|yet|still|anything|bits?|parts?)\b/gi,
  declined: /\b(ideas?|proposals?|suggestions?|sa(y|id) no|no|rejected?|turn(ed)? down|dismiss(ed)?|ruled? out|decided against|go ahead)\b/gi,
  others: /\b(others?|another|rest|teams?|channels?|agenc(y|ies)|see(ing|n)?|doing|working|planning|chang(e|es|ed)|should|else)\b/gi,
  next: /\b(should|do|next|steps?|first|focus|start|work|given|channel|team)\b/gi,
  unclear: /\b(inconclusive|unclear|no|not|clear|real|difference|answers?|tests?|results?|gave|give)\b/gi,
  todo: /\b(to[-\s]do|left|still|tasks?|outstanding|list|plate|who('s| is)?|writing|making|building|doing|working on|handling)\b/gi,
  message: /\b(messages?|allowed|wording|lines?|taglines?|slogans?|say|use|mention|claim|write|approved|lead with|key|brand|want|posts?|captions?)\b/gi,
  why: /\b(why|reasons?|behind|decid(e|ed)|before|than|last (quarter|year|season))\b/gi,
  wrong: /\b(went|gone?|wrong|work(ed)?|fail(ed|ures?)?|mistakes?|disappoint\w*|backfired?|flop(ped)?|this year|year)\b/gi,
  worked: /\b(worked|performed|best|well|biggest|wins?|results?|success(es|ful)?|this year|year)\b/gi,
  needs: /\b(needs?|needed|waiting|blocked|depend(s|ing)?|still|something|anything)\b/gi,
  launching: /\b(launch(es|ing|ed)?|soon|coming|upcoming|live|open|next)\b/gi,
  now: /\b(aim(s|ing)?|targets?|goals?|priorit\w*|success|measures?|kpis?|objectives?|audiences?|reach(ing)?|matters?|current(ly)?|now|brand)\b/gi,
  past: /\b(aim(s|ing)?|targets?|goals?|priorit\w*|objectives?|previous(ly)?|before|earlier|used to|last (quarter|season|year)|old|former)\b/gi,
  asking: /\b(shoppers?|customers?|people|followers?|parents?|buyers?|anyone|anybody|ask(s|ed|ing)?|want(ed)? to know|wonder(ing)?|worr(y|ies|ied)|questions?|coming up|about|moment|messag(es?|ed|ing)|complain\w*|instagram|social)\b/gi,
  changed: /\b(chang(e|es|ed|ing)|new|happen(ed|ing)?|channels?|teams?|across|summar(y|ise|ize)|shared?|report(ed)?|said|doing|seeing|seen|posted|planning|planned|working|up to|recent(ly)?)\b/gi,
};

const EXAMPLES: [Intent, string[]][] = [
  ["others", ["What is everyone else doing?", "What are the other channels up to?", "Give me an overview of every team"]],
  ["changed", ["What changed this week?", "What did I miss?", "Bring me up to date"]],
  ["next", ["What should I do next?", "Where should I focus?", "What needs my attention?"]],
  ["now", ["What are we aiming for?", "What is our main goal?", "What are we trying to achieve?"]],
  ["unowned", ["What has no owner?", "What is nobody looking after?", "What has nobody picked up yet?"]],
  ["wrong", ["What went wrong?", "What did not work?", "What were our failures?"]],
  ["worked", ["What worked best?", "What were our best results?", "What has been successful?"]],
  ["launching", ["What is launching soon?", "What is coming up next?"]],
  ["asking", ["What are shoppers asking?", "What do customers want to know?"]],
  ["message", ["Which message should I use?", "What are we allowed to say?"]],
];

const CHANNEL_WORDS: [string, RegExp][] = [
  ["SEO", /\b(seo|organic)\b/i],
  ["Paid search", /\b(paid search|paid|ppc|google ads|search ads team)\b/i],
  ["Social", /\b(social|instagram|tiktok|facebook)\b/i],
  ["CRM", /\b(crm|email team|the email channel)\b/i],
];
const DID = "(shar(e|ed|ing)|do(ing|ne)?|see(n|ing)?|post(ed)?|report(ed)?|sa(y|id)|plan(ned|ning)?|work(ing)? on|up to|tell(ing)?|learn(ed|t)?|find|found)";

const MONEY = /\b(fees?|retainers?|invoices?|invoiced|billing|bill(s|ed)?|charg(e|es|ed|ing)|(?<!without )pay(s|ing|ment|ments)?(?! (off|attention))|spen(d|t|ding)\b.*\bagenc(y|ies)|(did|does|do|will|would) (it|that|this|they|we|you)( all)? cost|costs? us)\b/i;

const DAY = 86_400_000;
const back = (t: Date, days: number) => new Date(t.getTime() - days * DAY);
const MONTHS = "january february march april may june july august september october november december".split(" ");

/** The period a question names, up to today. */
export function spanOf(q: string, t: Date): Span | null {
  const s = q.toLowerCase();
  const n = s.match(/\b(?:last|past|previous) (\d+|two|three|four|five|six|couple of|few) (day|week|month)s?\b/);
  if (n) {
    const count = Number(n[1]) || { two: 2, three: 3, four: 4, five: 5, six: 6, "couple of": 2, few: 3 }[n[1]] || 2;
    return { from: back(t, count * { day: 1, week: 7, month: 30 }[n[2] as "day" | "week" | "month"]), to: t, label: `the last ${n[1]} ${n[2]}s` };
  }
  if (/\btoday\b/.test(s)) return { from: t, to: t, label: "today" };
  if (/\byesterday\b/.test(s)) return { from: back(t, 1), to: back(t, 1), label: "yesterday" };
  if (/\b(lately|recently)\b/.test(s)) return { from: back(t, 30), to: t, label: "the last month" };
  if (/\b(this week|past week|in the last week)\b/.test(s)) return { from: back(t, 7), to: t, label: "the last seven days" };
  if (/\blast week\b/.test(s)) return { from: back(t, 14), to: back(t, 7), label: "last week" };
  if (/\blast fortnight\b/.test(s)) return { from: back(t, 14), to: t, label: "the last two weeks" };
  if (/\b(this month|past month|in the last month)\b/.test(s)) return { from: back(t, 30), to: t, label: "the last month" };
  if (/\blast month\b/.test(s)) return { from: new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1)), to: new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 0)), label: "last month" };
  const m = s.match(new RegExp(`\\b(in|during|since) (${MONTHS.join("|")})\\b`));
  if (m) {
    const month = MONTHS.indexOf(m[2]);
    const year = t.getUTCFullYear() - (month > t.getUTCMonth() ? 1 : 0);
    const name = m[2][0].toUpperCase() + m[2].slice(1);
    return { from: new Date(Date.UTC(year, month, 1)), to: m[1] === "since" ? t : new Date(Date.UTC(year, month + 1, 0)), label: m[1] === "since" ? `since ${name}` : name };
  }
  return null;
}

export function readQuestion(question: string, t: Date, opts: { channels?: string[]; hasPrevious?: boolean } = {}): Reading {
  const q = question.replace(/[‘’]/g, "'");
  const channels = CHANNEL_WORDS.filter(([name, re]) => (!opts.channels || opts.channels.includes(name)) && re.test(q)).map(([name]) => name);
  const span = spanOf(q, t);
  let intent = PATTERNS.find(([, re]) => re.test(q))?.[0] ?? "lookup";
  // "What has SEO shared?" is about that team's news, not a search for the word.
  if (channels.length && new RegExp(`\\bwhat\\b.*\\b${DID}\\b`, "i").test(q) && ["lookup", "changed", "others"].includes(intent)) intent = "changed";
  if (intent === "now" && PAST.test(q)) intent = "past";
  const strip = (i: Intent) => {
    let s = q.replace(SCAFFOLD[i] ?? /$^/g, " ");
    if (i === "changed" || opts.hasPrevious) for (const [, re] of CHANNEL_WORDS) s = s.replace(new RegExp(re.source, "gi"), " ");
    return terms(s).map((x) => x.word).join(" ");
  };
  let topic = strip(intent);
  if (intent === "lookup" && terms(q).length <= 2) {
    let best: [Intent, number] = ["lookup", 0.62];
    for (const [i, list] of EXAMPLES) for (const e of list) {
      const c = closeness(q, e);
      if (c > best[1]) best = [i, c];
    }
    if (best[0] !== "lookup") [intent, topic] = [best[0], strip(best[0])];
  }
  // "What worked best in email?" is a search among results; without a subject it is a list of them.
  const subject = terms(topic).length;
  if (subject && (intent === "worked" || intent === "changed") && !channels.length) intent = "lookup";
  const leans = /^\s*(and|but|so|or|what about|how about|why|when|who|then|is that|was that|did (that|it|they)|does (that|it))\b/i.test(q) || /\b(that|this|it|they|them|those|these)\b/i.test(q);
  return { intent, topic, channels, span, money: MONEY.test(q), best: /\b(best|strongest|most (successful|effective|popular)|top[- ]performing|biggest (win|success))\b/i.test(q), followUp: !!opts.hasPrevious && leans && subject <= 3 };
}
