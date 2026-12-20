// The one place that talks to Claude. Every call asks for a structured answer (validated against a
// schema), uses the server-side refusal fallback, and reports its token use so the caller can record
// the cost. Without ANTHROPIC_API_KEY nothing is called: features fall back to plain built-in logic,
// so the app, the demo and the tests all work offline.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

/** Claude Opus 5.5 unless CLAUDE_MODEL says otherwise. */
export const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

/** US dollars per million tokens: [input, output, cached input]. */
const PRICES: Record<string, [number, number, number]> = {
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-sonnet-5-5": [2, 10, 0.1],
  "claude-haiku-5-5": [0.1, 0.5, 0.01],
};

export const claudeAvailable = () => !!process.env.ANTHROPIC_API_KEY;

export type Usage = { model: string; inputTokens: number; outputTokens: number; cachedTokens: number; costMicros: number };

export class ClaudeDeclined extends Error {
  constructor(public category: string | null) {
    super("Claude declined to answer this request.");
  }
}

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ maxRetries: 2, timeout: 120_000 }));

export function costMicros(model: string, input: number, output: number, cached: number) {
  const [pin, pout, pcache] = PRICES[model] ?? PRICES["claude-opus-5-5"];
  return Math.round(input * pin + output * pout + cached * pcache);
}

/**
 * Ask Claude for an answer that must match `schema`. The system prompt is cached (it is the same for
 * every call of a feature), and the brand's records go in the user turn.
 */
export async function askStructured<S extends z.ZodType>(opts: {
  system: string;
  prompt: string;
  schema: S;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<{ value: z.output<S>; usage: Usage }> {
  const response = await getClient().beta.messages.parse({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: opts.prompt }],
    output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.schema) },
  });
  if (response.stop_reason === "refusal") throw new ClaudeDeclined(response.stop_details?.category ?? null);
  if (response.stop_reason === "max_tokens") throw new Error("Claude's answer was cut off before it finished.");
  const value = response.parsed_output;
  if (value === null || value === undefined) throw new Error("Claude's answer did not match the expected shape.");
  const u = response.usage;
  const model = response.model || MODEL;
  const cached = u.cache_read_input_tokens ?? 0;
  const input = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  return {
    value: value as z.output<S>,
    usage: { model, inputTokens: input, outputTokens: u.output_tokens ?? 0, cachedTokens: cached, costMicros: costMicros(model, input, u.output_tokens ?? 0, cached) },
  };
}
