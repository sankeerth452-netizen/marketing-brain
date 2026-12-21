"use server";

import { viewerFor } from "@/lib/access/page";
import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { findSimilar, recordSimilarityChoice, type Match } from "@/lib/data/similarity";
import { createTask, updateTask } from "@/lib/data/tasks";

export async function checkSimilarWork(brand: string, draft: { title: string; detail?: string; targets?: string }): Promise<Match[]> {
  const v = await viewerFor(brand);
  return findSimilar(v, { title: draft.title.slice(0, 200), detail: draft.detail?.slice(0, 2000), targets: (draft.targets ?? "").split(/[\n,]/).map((x) => x.trim()).filter(Boolean).slice(0, 20) });
}

export async function noteSimilarChoice(brand: string, choice: { draftTitle: string; matchType: string; matchId: string; choice: string }) {
  const v = await viewerFor(brand);
  await recordSimilarityChoice(v, choice);
}

export async function newTask(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => createTask(v, { ...input, dependsOnIds: fd.getAll("dependsOnIds").map(String) }, key ?? ""), (v, r) => `/b/${v.brandSlug}/tasks/${r.id}`);
}

export async function changeTask(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => updateTask(v, id, fields(fd)), () => ({ done: "Saved." }));
}

/** Drag-and-drop on the board: change a task's status. */
export async function moveTask(brand: string, id: string, status: string): Promise<{ error?: string }> {
  const r = await act(brand, (v) => updateTask(v, id, { status }), () => ({ done: "Moved." }));
  return r?.error ? { error: r.error } : {};
}
