"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { viewerFor } from "@/lib/access/page";
import { revokeMember } from "@/lib/data/team";
import { fields, type FormState } from "@/lib/forms";
import { inviteAndEmail } from "@/lib/invite";

export async function invite(brandSlug: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const v = await viewerFor(brandSlug);
  const r = await inviteAndEmail(v, fields(fd));
  if (!r.ok) {
    if (r.notFound) notFound();
    return { error: r.error };
  }
  revalidatePath(`/b/${v.brandSlug}/team`);
  return r.value.emailed
    ? { done: `Invitation sent to ${r.value.email}.` }
    : { done: `${r.value.name} now has access, but the email didn't send. Ask them to sign in with ${r.value.email}.` };
}

export async function removeAccess(brandSlug: string, membershipId: string): Promise<FormState> {
  const v = await viewerFor(brandSlug);
  const r = await revokeMember(v, membershipId);
  if (!r.ok) {
    if (r.notFound) notFound();
    return { error: r.error };
  }
  revalidatePath(`/b/${v.brandSlug}/team`);
  return { done: "Access removed." };
}
