"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { addSource, addTrackingNote, importFigures, syncNow } from "@/lib/data/analytics";
import { importFile } from "@/lib/data/brandAssistant";
import { today } from "@/lib/data/shared";
import { formatDay } from "@/lib/dates";

export async function connectSource(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => addSource(v, fields(fd)), () => ({ done: "Connected. Press Refresh now to bring in the figures." }));
}

export async function refreshSource(brand: string, id: string, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => syncNow(v, id), (_v, r) => ({ done: `Refreshed: ${r.rows.toLocaleString("en-AU")} rows.` }));
}

export async function uploadFigures(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const file = fd.get("figures");
  const text = file instanceof File && file.size && file.size <= 5_000_000 ? await file.text() : "";
  return act(brand, (v) => importFigures(v, text, String(fd.get("page") ?? "")), (v, r) => {
    const day = (s: string) => formatDay(new Date(`${s}T00:00:00Z`), today(v));
    return { done: `Added ${r.figures.toLocaleString("en-AU")} figures covering ${r.days} day${r.days === 1 ? "" : "s"}, ${day(r.from)} to ${day(r.to)}.` };
  });
}

export async function noteTracking(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => addTrackingNote(v, id, fields(fd)), () => ({ done: "Noted. Results that span this date will carry a warning." }));
}

export async function importAssistant(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const file = fd.get("file");
  const text = file instanceof File && file.size ? (file.size > 5_000_000 ? "" : await file.text()) : String(fd.get("text") ?? "");
  return act(
    brand,
    (v) => importFile(v, text),
    (_v, r) => ({ done: `Imported: ${r.created} new, ${r.updated} updated, ${r.unchanged} unchanged${r.rejected.length ? `, ${r.rejected.length} skipped (${r.rejected.slice(0, 3).map((x) => `record ${x.index + 1}: ${x.reason}`).join("; ")})` : ""}.` }),
  );
}
