// Finding the right records for a question or a piece of new work. Two signals are combined:
//  - meaning: how close the texts are overall (the open model in meaning.ts)
//  - words: how much of what was asked the record covers, rare words counting for more, with near
//    matches between single words ("rival" and "competitor") counting in part
// Both run inside the app. Callers pass only records the person may see.
import { closeness, dot, embed, meaningAvailable } from "./meaning";
import { LINKED, terms, THINGS, type Term } from "./words";

export type Doc<T> = { item: T; title: string; text: string };
export type Ranked<T> = {
  item: T;
  /** 0 to 1. Above about 0.5 is a clear match; under about 0.33 is not one. */
  score: number;
  meaning: number;
  words: number;
  /** The asked words this record covers, as the asker wrote them. */
  shared: string[];
};

export const sentences = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z"“0-9])|\n+/).map((s) => s.trim()).filter((s) => s.length > 2);

/** Below this, two words' closeness is just noise. */
const NEAR = 0.45;
/** Above this, two words are near enough the same thing. */
const SAME_THING = 0.62;
/** Above this, a word is the same sort of thing as one in THINGS. */
const A_THING = 0.5;

type Indexed<T> = Doc<T> & { titleKeys: Set<string>; keys: Set<string>; parts: string[] };

/** Get a set of records ready to be searched. */
export function index<T>(docs: Doc<T>[]) {
  const items: Indexed<T>[] = docs.map((d) => {
    const titleKeys = new Set(terms(d.title, { filler: true }).map((t) => t.key));
    const all = terms(`${d.title}. ${d.text}`, { filler: true });
    return { ...d, titleKeys, keys: new Set(all.map((t) => t.key)), parts: sentences(d.text).slice(0, 12) };
  });
  const df = new Map<string, number>();
  for (const i of items) for (const k of i.keys) df.set(k, (df.get(k) ?? 0) + 1);
  const n = Math.max(1, items.length);
  /** Rare words say more than words most records use. A word no record uses counts like the rarest that one does. */
  const weight = (k: string) => Math.log(1 + n / (Math.max(1, df.get(k) ?? 0) + 0.5));

  /** The best partner for each asked word among the words the records use. */
  const near = (q: Term[]) => {
    const out = new Map<string, Map<string, number>>();
    if (!meaningAvailable()) return out;
    // Something no record mentions isn't half-answered by its nearest neighbour (swimwear is not knitwear).
    const absent = new Set(missing(q.map((t) => t.word).join(" ")));
    for (const t of q) {
      if (absent.has(t.word)) continue;
      const v = embed(t.word);
      const m = new Map<string, number>((LINKED.get(t.key) ?? []).filter((k) => df.has(k)).map((k) => [k, 0.55]));
      for (const k of df.keys()) {
        if (k === t.key) continue;
        const c = dot(v, embed(k));
        if (c >= NEAR) m.set(k, Math.max(m.get(k) ?? 0, c * 0.8));
      }
      out.set(t.key, m);
    }
    return out;
  };

  /** Things a question names that no record mentions, in any wording: a sign there may be nothing on it. */
  function missing(query: string): string[] {
    return terms(query)
      .filter(({ key, word }) => {
        if (df.has(key) || /\d/.test(key)) return false;
        const v = embed(word);
        // A name in the middle of the question ("LinkedIn"), or a kind of thing people ask about.
        const named = new RegExp(`\\S+ .*\\b${word[0].toUpperCase()}${word.slice(1)}\\b`, "i").test(query) && !new RegExp(`\\b${word}\\b`).test(query);
        if (!named && !THINGS.some((x) => dot(v, embed(x)) >= A_THING)) return false;
        for (const k of df.keys()) if (dot(v, embed(k)) >= SAME_THING) return false;
        return true;
      })
      .map((t) => t.word);
  }

  function search(query: string, opts: { limit?: number; min?: number } = {}): Ranked<T>[] {
    const asked = terms(query);
    const q = asked.length ? asked : terms(query, { filler: true });
    const partners = near(q);
    const total = q.reduce((s, t) => s + weight(t.key), 0) || 1;
    // The question without its scaffolding ("what do we know about…") is closer to how records are written.
    const core = q.map((t) => t.word).join(" ");
    return items
      .map((d) => {
        let got = 0;
        const shared: string[] = [];
        for (const t of q) {
          let best = d.titleKeys.has(t.key) ? 1 : d.keys.has(t.key) ? 0.8 : 0;
          if (!best) for (const [k, c] of partners.get(t.key) ?? []) if (d.keys.has(k)) best = Math.max(best, d.titleKeys.has(k) ? c : c * 0.8);
          if (best >= 0.5) shared.push(t.word);
          got += best * weight(t.key);
        }
        const words = got / total;
        let meaning = 0;
        if (meaningAvailable()) {
          const at = (text: string) => Math.max(closeness(query, text), 0.95 * closeness(core, text));
          meaning = Math.max(at(d.title), ...d.parts.map((p) => 0.92 * at(p)));
        }
        const score = meaningAvailable() ? 0.5 * Math.min(1, Math.max(0, meaning) * 1.25) + 0.5 * words : words;
        return { item: d.item, score, meaning, words, shared };
      })
      .filter((r) => r.score >= (opts.min ?? 0))
      .sort((a, b) => b.score - a.score)
      .slice(0, opts.limit ?? items.length);
  }
  return { search, missing, weight, size: items.length };
}

/** The sentences of a record that best answer a question, in the order they were written. */
export function bestSentences(query: string, text: string, count = 1): string[] {
  const all = sentences(text);
  if (all.length <= count) return all;
  const q = new Set(terms(query).map((t) => t.key));
  const scored = all.map((s, i) => ({ s, i, n: closeness(query, s) + 0.25 * terms(s).filter((t) => q.has(t.key)).length + (/\d/.test(s) ? 0.08 : 0) - i * 0.02 }));
  return scored.sort((a, b) => b.n - a.n).slice(0, count).sort((a, b) => a.i - b.i).map((x) => x.s);
}
