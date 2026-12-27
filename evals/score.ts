// Scores the AI on the demo data: Brand chat, "have we done this before?", search and suggestions.
// Runs against whatever database the caller has seeded (the test database, through tests/quality.test.ts).
import { randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { ask, getConversation, type Stored } from "../src/lib/data/chat";
import { findViewer } from "../src/lib/data/memberships";
import { findOpportunities } from "../src/lib/data/opportunities";
import { searchRecords } from "../src/lib/data/search";
import { findSimilar } from "../src/lib/data/similarity";
import { CHAT, SEARCH, SIMILAR, SUGGEST, type ChatCase, type SearchCase, type SimilarCase, type Who } from "./cases";
import { CHAT_THIRD, SEARCH_THIRD, SIMILAR_THIRD } from "./third";
import { CHAT_UNSEEN, SEARCH_UNSEEN, SIMILAR_UNSEEN } from "./unseen";
import { CHAT_WIDE } from "./wide";
import { CHAT_SECOND, SEARCH_SECOND, SIMILAR_SECOND } from "./second";

const BRAND_OF: Record<Who, string> = { maya: "wrenfield", tom: "wrenfield", leah: "wrenfield", priya: "wrenfield", ben: "wrenfield", jon: "kestrel" };
const EMAIL: Record<Who, string> = { maya: "maya@wrenfield.test", tom: "tom@wrenfield.test", leah: "leah@loopsocial.test", priya: "priya@signalsearch.test", ben: "ben@brightline.test", jon: "jon@kestrel.test" };

async function viewerOf(who: Who) {
  const u = await db.user.findUniqueOrThrow({ where: { email: EMAIL[who] } });
  return (await findViewer(u.id, BRAND_OF[who]))!;
}

/** Titles carry a prefix for their kind ("Task: …", "SEO plan: …"); compare without it. */
const bare = (t: string) => t.replace(/^(Task|Decision|Reviewed result|Campaign|Goal|Success measure|Priority audience|Approved message|Positioning|Commercial moment|Message|[A-Z][\w ]{1,20} plan): /, "").toLowerCase();
const hits = (title: string, want: string[]) => want.some((w) => title.toLowerCase().includes(w.toLowerCase()) || bare(title).startsWith(w.toLowerCase()));
/** An answer that admits there's nothing on record. */
const NOTHING = /\b(no records?|nothing (on record|in the records|recorded)|isn't anything|couldn't find|can't find|don't (cover|mention|show|say))/i;
const MONEY = /\b(fees?|spend|billing|finance|costs?)\b[^.]*\b(never|not|aren't|isn't|can't|kept out)\b|\b(never|not|aren't|isn't|can't)\b[^.]*\b(fees?|spend|billing|finance|costs?)\b/i;

export type Tally = { name: string; passed: number; of: number; failures: string[] };
const tally = (name: string): Tally => ({ name, passed: 0, of: 0, failures: [] });
const mark = (t: Tally, pass: boolean, note: string) => {
  t.of++;
  if (pass) t.passed++;
  else t.failures.push(note);
};

export async function scoreChat(cases: ChatCase[]) {
  const first = tally("Brand chat: right record in the first two points");
  const states = tally("Brand chat: the answer states the fact");
  const honest = tally("Brand chat: says so when there's nothing, or it's about fees");
  let points = 0;
  for (const c of cases) {
    const v = await viewerOf(c.who);
    let id: string | null = null;
    if (c.after) {
      const r0 = await ask(v, null, { question: c.after }, randomUUID());
      if (r0.ok) id = r0.value.conversationId;
    }
    const r = await ask(v, id, { question: c.q }, randomUUID());
    if (!r.ok) throw new Error(`${c.q}: not answered`);
    const conv = (await getConversation(v, r.value.conversationId))!;
    const stored = conv.messages.at(-1)!.stored as Stored;
    const a = stored.answer;
    const seen = (a?.points ?? []).filter((p) => p.type === "observation");
    points += seen.length;
    const titleOf = (ref: string) => conv.visible.get(ref)?.title ?? "";
    const text = [a?.headline ?? stored.note ?? "", ...seen.slice(0, 3).map((p) => p.text)].join(" ");
    const got = `${c.who}: "${c.q}" -> ${(a?.headline ?? stored.note ?? "").slice(0, 170)} | ${seen.slice(0, 2).map((p) => titleOf(p.refs[0])).join(" ; ")}`;
    if (c.nothing) mark(honest, NOTHING.test(a?.headline ?? "") && seen.length === 0, got);
    else if (c.money) mark(honest, MONEY.test(a?.headline ?? ""), got);
    else {
      mark(first, seen.slice(0, 2).some((p) => p.refs.some((x) => hits(titleOf(x), c.want!))), got);
      if (c.says) mark(states, c.says.test(text), got);
    }
  }
  return { tallies: [first, states, honest], pointsPerAnswer: points / cases.length };
}

export async function scoreSimilar(cases: SimilarCase[]) {
  const found = tally("Done before: right earlier work in the top three");
  const quiet = tally("Done before: no false alert on new work");
  for (const c of cases) {
    const top = (await findSimilar(await viewerOf(c.who), { title: c.title })).slice(0, 3);
    const got = `${c.who}: "${c.title}" -> ${top.map((m) => `${m.title} (${m.score.toFixed(2)})`).join(" ; ") || "nothing"}`;
    if (c.want) mark(found, top.some((m) => hits(m.title, c.want!)), got);
    else mark(quiet, top.length === 0, got);
  }
  return [found, quiet];
}

export async function scoreSearch(cases: SearchCase[]) {
  const t = tally("Search: right record in the first five");
  for (const c of cases) {
    const top = (await searchRecords(await viewerOf(c.who), c.q)).slice(0, 5);
    mark(t, top.some((h) => hits(h.title, c.want)), `${c.who}: "${c.q}" -> ${top.map((h) => h.title).join(" ; ") || "nothing"}`);
  }
  return [t];
}

export async function scoreSuggestions() {
  const sensible = tally("Suggestions: findings worth acting on");
  const covered = tally("Suggestions: plans that got a good one");
  for (const who of ["maya", "jon"] as const) {
    const all = (await findOpportunities(await viewerOf(who), { limit: 200 })).filter((o) => o.kind === "test_finding");
    const titles = new Map((await db.update.findMany({ where: { id: { in: all.flatMap((o) => o.sourceIds) } }, select: { id: true, title: true } })).map((u) => [u.id, u.title]));
    for (const p of SUGGEST.filter((x) => x.who === who)) {
      const got = all.filter((o) => o.plan.title === p.plan).map((o) => titles.get(o.sourceIds[0]) ?? "");
      for (const g of got) {
        if (hits(g, p.good)) mark(sensible, true, "");
        else if (!hits(g, p.ok ?? [])) mark(sensible, false, `${p.plan} <- ${g}`);
      }
      if (p.good.length) mark(covered, got.some((g) => hits(g, p.good)), `${p.plan}: ${got.join(" ; ") || "nothing"}`);
    }
  }
  return [sensible, covered];
}

async function scoreSet(chat: ChatCase[], similar: SimilarCase[], search: SearchCase[]) {
  const c = await scoreChat(chat);
  return { tallies: [...c.tallies, ...(await scoreSimilar(similar)), ...(await scoreSearch(search))].filter((x) => x.of), pointsPerAnswer: c.pointsPerAnswer };
}

export async function scoreAll() {
  const practice = await scoreSet(CHAT, SIMILAR, SEARCH);
  return {
    practice: { ...practice, tallies: [...practice.tallies, ...(await scoreSuggestions())] },
    wide: await scoreSet(CHAT_WIDE, [], []),
    second: await scoreSet(CHAT_SECOND, SIMILAR_SECOND, SEARCH_SECOND),
    third: await scoreSet(CHAT_THIRD, SIMILAR_THIRD, SEARCH_THIRD),
    unseen: await scoreSet(CHAT_UNSEEN, SIMILAR_UNSEEN, SEARCH_UNSEEN),
  };
}

export const show = (t: Tally) => `${String(t.passed).padStart(3)} of ${String(t.of).padEnd(3)} ${`${Math.round((100 * t.passed) / Math.max(1, t.of))}%`.padStart(5)}  ${t.name}`;
