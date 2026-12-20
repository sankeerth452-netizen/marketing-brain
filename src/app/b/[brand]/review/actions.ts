"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { parseMonth } from "@/lib/dates";
import { addFollowUp, saveProfile, saveReportNote, saveScore, updateFollowUp } from "@/lib/data/review";
import { fail } from "@/lib/result";

export async function saveProfileAction(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => saveProfile(v, fields(fd)), () => ({ done: "Account setup saved." }));
}

export async function saveScoreAction(brand: string, month: string, id: string | null, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  const m = parseMonth(month);
  return act(brand, async (v) => (m ? saveScore(v, m, input, key ?? "", id ?? undefined) : fail("Choose a month.")), () => ({ done: id ? "Figure updated." : "Outcome added." }));
}

export async function addFollowUpAction(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => addFollowUp(v, input, key ?? ""), () => ({ done: "Decision recorded with its follow-up." }));
}

export async function updateFollowUpAction(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => updateFollowUp(v, id, fields(fd)), () => ({ done: "Follow-up updated." }));
}

export async function saveNoteAction(brand: string, month: string, _p: FormState, fd: FormData): Promise<FormState> {
  const m = parseMonth(month);
  return act(brand, async (v) => (m ? saveReportNote(v, m, fields(fd).body ?? "") : fail("Choose a month.")), () => ({ done: "Summary saved." }));
}
