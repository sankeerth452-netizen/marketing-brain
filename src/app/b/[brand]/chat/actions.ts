"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { ask, rateAnswer } from "@/lib/data/chat";

export async function startChat(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => ask(v, null, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/chat/${r.conversationId}`);
}

export async function rate(brand: string, messageId: string, helpful: boolean, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => rateAnswer(v, messageId, helpful), () => ({}));
}

export async function followUp(brand: string, conversationId: string, _p: FormState, fd: FormData): Promise<FormState> {
  const { key, ...input } = fields(fd);
  return act(brand, (v) => ask(v, conversationId, input, key ?? ""), (v, r) => `/b/${v.brandSlug}/chat/${r.conversationId}#latest`);
}
