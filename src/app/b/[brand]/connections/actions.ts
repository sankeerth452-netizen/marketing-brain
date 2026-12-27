"use server";

import { act } from "@/lib/actions";
import { checkConnection } from "@/lib/data/connections";
import type { FormState } from "@/lib/forms";

export async function checkNow(brand: string, id: string, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => checkConnection(v, id), (_v, note) => ({ done: note }));
}
