"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { createStrategyItem, recordDecision, retireStrategyItem, reviseStrategyItem } from "@/lib/data/strategy";

export async function addItem(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => createStrategyItem(v, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/strategy/${r.lineageId}`);
}

export async function reviseItem(brand: string, lineageId: string, baseVersion: number, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => reviseStrategyItem(v, lineageId, fields(fd), baseVersion), (_v, r) => ({ done: `Saved as version ${r.version}.` }));
}

export async function retireItem(brand: string, lineageId: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => retireStrategyItem(v, lineageId, fields(fd).reason ?? ""), () => ({ done: "Retired. It stays in the history." }));
}

export async function addDecision(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => recordDecision(v, input, key ?? ""), () => ({ done: "Decision recorded." }));
}
