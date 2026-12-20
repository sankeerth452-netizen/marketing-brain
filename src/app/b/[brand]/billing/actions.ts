"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { createSchedule, makeDueDrafts, setInvoiceStatus, updateSchedule } from "@/lib/data/billing";
import { addChannelMonth, updateChannelMonth } from "@/lib/data/spend";

export async function addSchedule(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => createSchedule(v, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/billing/${r.id}`);
}

export async function editSchedule(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { summary, ...input } = fields(fd);
  return act(brand, (v) => updateSchedule(v, id, input, summary ?? ""), () => ({ done: "Saved. The previous values are kept in the history." }));
}

export async function draftInvoices(brand: string, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => makeDueDrafts(v), (_v, r) => ({ done: r.made ? `${r.made} invoice draft${r.made === 1 ? "" : "s"} made.` : "No invoices are due." }));
}

export async function moveInvoice(brand: string, id: string, status: string, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => setInvoiceStatus(v, id, status), () => ({ done: "Updated." }));
}

export async function addChannelMonthAction(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => addChannelMonth(v, input, key ?? ""), (v) => `/b/${v.brandSlug}/billing?month=${input.month ?? ""}#costs`);
}

export async function updateChannelMonthAction(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => updateChannelMonth(v, id, fields(fd)), () => ({ done: "Costs updated." }));
}
