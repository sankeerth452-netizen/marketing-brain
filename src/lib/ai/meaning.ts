// Matching by meaning, for free. A small open model (models/meaning, MIT licence) turns text into 256
// numbers so that texts about the same thing sit close together: "transparent fabric" lands near "is
// the white linen see-through?" though they share no words. It is a lookup table and an average, so it
// runs inside the app in well under a millisecond, with no key, no cost and nothing sent anywhere.
//
// This file only compares texts it is given. What a person may see is decided before that, by the
// data functions, so nothing here can widen anyone's access.
import { readFileSync } from "node:fs";
import path from "node:path";
import { appRoot } from "../root";

const DIMS = 256;
type Model = { ids: Map<string, number>; scales: Float32Array; values: Int8Array };

let model: Model | null | undefined;

/** The model, read from disk once. Null when the files are missing: matching then uses words alone. */
function load(): Model | null {
  if (model !== undefined) return model;
  try {
    const dir = path.join(appRoot(), "models", "meaning");
    const words = readFileSync(path.join(dir, "words.txt"), "utf8").split("\n");
    const bin = readFileSync(path.join(dir, "vectors.bin"));
    if (bin.length !== words.length * (4 + DIMS)) throw new Error("The meaning model's files don't match each other.");
    const scales = new Float32Array(words.length);
    for (let i = 0; i < words.length; i++) scales[i] = bin.readFloatLE(i * 4);
    model = { ids: new Map(words.map((w, i) => [w, i])), scales, values: new Int8Array(bin.buffer, bin.byteOffset + words.length * 4, words.length * DIMS) };
  } catch (e) {
    console.error("Matching by meaning is off; using words alone.", e);
    model = null;
  }
  return model;
}

export const meaningAvailable = () => load() !== null;

/** Split text the way the model was trained: lower case, no accents, punctuation apart, then word pieces. */
export function pieces(text: string): number[] {
  const m = load();
  if (!m) return [];
  const clean = text.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
  const out: number[] = [];
  for (const word of clean.match(/[\p{P}\p{S}]|[^\s\p{P}\p{S}]+/gu) ?? []) {
    const found: number[] = [];
    let start = 0;
    while (start < word.length) {
      let end = word.length;
      let id: number | undefined;
      while (end > start && (id = m.ids.get((start ? "##" : "") + word.slice(start, end))) === undefined) end--;
      if (id === undefined) break;
      found.push(id);
      start = end;
    }
    if (start >= word.length) out.push(...found);
  }
  return out;
}

const cache = new Map<string, Float32Array>();
const CACHE_SIZE = 5000;

/** The text's position, as a unit vector (all zeros for empty text, or without the model). */
export function embed(text: string): Float32Array {
  const hit = cache.get(text);
  if (hit) return hit;
  const v = new Float32Array(DIMS);
  const m = load();
  if (m) {
    for (const id of pieces(text)) {
      const s = m.scales[id];
      const at = id * DIMS;
      for (let d = 0; d < DIMS; d++) v[d] += m.values[at + d] * s;
    }
    let n = 0;
    for (let d = 0; d < DIMS; d++) n += v[d] * v[d];
    n = Math.sqrt(n);
    if (n > 0) for (let d = 0; d < DIMS; d++) v[d] /= n;
  }
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
  cache.set(text, v);
  return v;
}

export function dot(a: Float32Array, b: Float32Array) {
  let n = 0;
  for (let d = 0; d < DIMS; d++) n += a[d] * b[d];
  return n;
}

/** How close two texts are in meaning: about 0 for unrelated, 1 for the same. */
export const closeness = (a: string, b: string) => dot(embed(a), embed(b));
