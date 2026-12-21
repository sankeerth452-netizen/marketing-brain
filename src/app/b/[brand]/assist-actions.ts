"use server";

// Server actions behind the "Draft it for me" buttons and the weekly briefing. Drafts save nothing.
import { revalidatePath } from "next/cache";
import { viewerFor } from "@/lib/access/page";
import { parseMonth } from "@/lib/dates";
import { draftOutcome, draftProposal, draftReportSummary, writeBriefing } from "@/lib/data/assist";
import type { Result } from "@/lib/result";
import type { DraftReply } from "@/components/DraftButton";

const reply = (r: Result<{ fields: Record<string, string>; provider: "claude" | "builtin"; note: string }>): DraftReply => (r.ok ? r.value : { error: "error" in r ? r.error : "This isn't available." });

export async function draftProposalAction(brand: string, fd: FormData): Promise<DraftReply> {
  const v = await viewerFor(brand);
  return reply(await draftProposal(v, { sourceIds: fd.getAll("sourceIds").map(String), targetPlanId: fd.get("targetPlanId") }));
}

export async function draftOutcomeAction(brand: string, launchId: string): Promise<DraftReply> {
  const v = await viewerFor(brand);
  return reply(await draftOutcome(v, launchId));
}

export async function draftReportAction(brand: string, month: string): Promise<DraftReply> {
  const v = await viewerFor(brand);
  const m = parseMonth(month);
  if (!m) return { error: "Choose a month first." };
  return reply(await draftReportSummary(v, m));
}

export async function writeBriefingAction(brand: string): Promise<{ error?: string; done?: string }> {
  const v = await viewerFor(brand);
  const r = await writeBriefing(v);
  if (!r.ok) return { error: "error" in r ? r.error : "This isn't available." };
  revalidatePath(`/b/${v.brandSlug}`, "layout");
  return { done: r.value.note };
}
