"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { draftCaseStudy, updateCaseStudy } from "@/lib/data/caseStudies";

export async function draftAction(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => draftCaseStudy(v, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/case-studies/${r.id}`);
}

export async function editAction(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => updateCaseStudy(v, id, fields(fd)), () => ({ done: "Saved." }));
}
