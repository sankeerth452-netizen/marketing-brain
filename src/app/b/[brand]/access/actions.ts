"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { createKey, revokeKey } from "@/lib/data/apiKeys";

export type KeyState = (NonNullable<FormState> & { key?: string }) | undefined;

export async function makeKey(brand: string, _p: KeyState, fd: FormData): Promise<KeyState> {
  const { formKey, ...input } = fields(fd);
  let made: string | null = null;
  const r = await act(brand, async (v) => {
    const res = await createKey(v, input, formKey ?? "");
    if (res.ok) made = res.value.key;
    return res;
  }, () => ({ done: "" }));
  if (r?.error) return r;
  return made ? { key: made } : { done: "That key was already made. For safety it can't be shown again; revoke it and make a new one if you didn't copy it." };
}

export async function dropKey(brand: string, id: string, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => revokeKey(v, id), () => ({ done: "Revoked. Requests using it now fail." }));
}
