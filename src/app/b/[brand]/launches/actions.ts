"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { approveOutcome, createLaunch, recordOutcome, releaseLaunch } from "@/lib/data/launches";

export async function newLaunch(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => createLaunch(v, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/launches/${r.id}`);
}

export async function release(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => releaseLaunch(v, id, fields(fd)), () => ({ done: "Release date recorded. Measurement starts from this date." }));
}

export async function addOutcome(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => recordOutcome(v, id, fields(fd)), () => ({ done: "Result recorded." }));
}

export async function approve(brand: string, outcomeId: string, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => approveOutcome(v, outcomeId), () => ({ done: "Approved." }));
}
