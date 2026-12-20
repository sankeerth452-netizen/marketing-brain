"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { createUpdate } from "@/lib/data/updates";

export async function addInsight(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => createUpdate(v, { ...input, kind: "signal" }, key ?? ""), (v) => `/b/${v.brandSlug}/insights`);
}
