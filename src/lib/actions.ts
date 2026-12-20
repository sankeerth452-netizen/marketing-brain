// The one shape every form action takes: find the viewer, run the data-layer write, turn "not found"
// into the not-found page, show errors under the form, and refresh or move on when it worked.
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { viewerFor } from "./access/page";
import type { Viewer } from "./access/viewer";
import type { FormState } from "./forms";
import type { Result } from "./result";

export async function act<T>(brand: string, run: (v: Viewer) => Promise<Result<T>>, then: (v: Viewer, value: T) => FormState | string): Promise<FormState> {
  const v = await viewerFor(brand);
  const r = await run(v);
  if (!r.ok) {
    if (r.notFound) notFound();
    return { error: r.error };
  }
  revalidatePath(`/b/${v.brandSlug}`, "layout");
  const next = then(v, r.value);
  if (typeof next === "string") redirect(next);
  return next;
}
