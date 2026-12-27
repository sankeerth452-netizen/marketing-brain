// Packs the open word-meaning model into the small file the app reads (models/meaning).
// Source: minishlab/potion-base-8M on Hugging Face (MIT licence), commit bf8b056651a2c21b8d2565580b8569da283cab23.
//   npx tsx scripts/pack-meaning-model.ts <folder with model.safetensors and tokenizer.json>
// Each word piece's 256 numbers are stored as whole numbers from -127 to 127 plus one scale, which
// takes the file from 30 MB to under 8 MB with almost no change to the results.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const from = process.argv[2];
if (!from) throw new Error("Say which folder holds model.safetensors and tokenizer.json.");
const raw = readFileSync(path.join(from, "model.safetensors"));
const headerLength = Number(raw.readBigUInt64LE(0));
const header = JSON.parse(raw.subarray(8, 8 + headerLength).toString("utf8")) as { embeddings: { dtype: string; shape: [number, number]; data_offsets: [number, number] } };
const { dtype, shape: [rows, dims], data_offsets: [start] } = header.embeddings;
if (dtype !== "F32") throw new Error(`Expected F32 numbers, found ${dtype}.`);

const scales = Buffer.alloc(rows * 4);
const values = Buffer.alloc(rows * dims);
const base = 8 + headerLength + start;
for (let r = 0; r < rows; r++) {
  let max = 0;
  for (let c = 0; c < dims; c++) max = Math.max(max, Math.abs(raw.readFloatLE(base + (r * dims + c) * 4)));
  const scale = max / 127 || 1;
  scales.writeFloatLE(scale, r * 4);
  for (let c = 0; c < dims; c++) values.writeInt8(Math.round(raw.readFloatLE(base + (r * dims + c) * 4) / scale), r * dims + c);
}
const vocab = (JSON.parse(readFileSync(path.join(from, "tokenizer.json"), "utf8")) as { model: { vocab: Record<string, number> } }).model.vocab;
const words = new Array<string>(rows).fill("");
for (const [w, i] of Object.entries(vocab)) words[i] = w;

const out = path.resolve("models/meaning");
writeFileSync(path.join(out, "vectors.bin"), Buffer.concat([scales, values]));
writeFileSync(path.join(out, "words.txt"), words.join("\n"));
console.log(`Packed ${rows} word pieces of ${dims} numbers into ${out}.`);
