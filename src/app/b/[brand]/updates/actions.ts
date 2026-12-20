"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { viewerFor } from "@/lib/access/page";
import { act } from "@/lib/actions";
import { recordInsightUse } from "@/lib/data/launches";
import { createUpdate, shareUpdate } from "@/lib/data/updates";
import { fields, type FormState } from "@/lib/forms";

export async function postUpdate(brandSlug: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const v = await viewerFor(brandSlug);
  const { key, ...input } = fields(fd);
  const r = await createUpdate(v, input, key ?? "");
  if (!r.ok) {
    if (r.notFound) notFound();
    return { error: r.error };
  }
  revalidatePath(`/b/${v.brandSlug}`, "layout");
  redirect(`/b/${v.brandSlug}/updates/${r.value.id}`);
}

export async function shareWithBrand(brandSlug: string, updateId: string) {
  const v = await viewerFor(brandSlug);
  const r = await shareUpdate(v, updateId);
  if (!r.ok) notFound();
  revalidatePath(`/b/${v.brandSlug}`, "layout");
}

export async function recordUse(brandSlug: string, updateId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brandSlug, (v) => recordInsightUse(v, updateId, input, key ?? ""), () => ({ done: "Recorded. The team that shared it can now see how it was used." }));
}
