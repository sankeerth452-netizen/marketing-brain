"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { createCampaign, createDependency, createPlan, revisePlan, sharePlan, updateCampaign, updateDependency } from "@/lib/data/campaigns";

export async function newCampaign(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => createCampaign(v, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/campaigns/${r.id}`);
}

export async function changeCampaign(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => updateCampaign(v, id, fields(fd)), () => ({ done: "Saved." }));
}

export async function newPlan(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => createPlan(v, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/plans/${r.id}`);
}

export async function editPlan(brand: string, planId: string, baseVersion: number, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => revisePlan(v, planId, fields(fd), baseVersion), (v) => `/b/${v.brandSlug}/plans/${planId}`);
}

export async function sharePlanWithBrand(brand: string, planId: string, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => sharePlan(v, planId), () => ({ done: "Shared with the brand." }));
}

export async function addDependency(brand: string, campaignId: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => createDependency(v, campaignId, input, key ?? ""), () => ({ done: "Added." }));
}

export async function changeDependency(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => updateDependency(v, id, fields(fd)), () => ({ done: "Saved." }));
}
