"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { decideBriefItem, importBrief } from "@/lib/data/briefs";

export async function addBrief(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => importBrief(v, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/briefs/${r.id}`);
}

export async function decideItem(brand: string, itemId: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => decideBriefItem(v, itemId, fields(fd)), (_v, r) => ({ done: r.taskId ? "Task created." : "Marked as not going ahead." }));
}
