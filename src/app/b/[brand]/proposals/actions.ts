"use server";

import { act } from "@/lib/actions";
import { fields, type FormState } from "@/lib/forms";
import { createProposal, decideProposal, editProposal, routeProposal } from "@/lib/data/proposals";

const withLists = (fd: FormData) => ({ ...fields(fd), receivingChannelIds: fd.getAll("receivingChannelIds").map(String), sourceIds: fd.getAll("sourceIds").map(String).join(",") });

export async function draftProposal(brand: string, _p: FormState, fd: FormData): Promise<FormState> {
  const input = withLists(fd);
  const { key, send: sendNow } = fields(fd);
  const send = sendNow === "yes";
  return act(
    brand,
    async (v) => {
      const r = await createProposal(v, input, key ?? "");
      if (r.ok && send) {
        const routed = await routeProposal(v, r.value.id);
        if (!routed.ok) return routed;
      }
      return r;
    },
    (v, r) => `/b/${v.brandSlug}/proposals/${r.id}`,
  );
}

export async function saveProposal(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => editProposal(v, id, withLists(fd)), () => ({ done: "Saved." }));
}

export async function sendProposal(brand: string, id: string, _p: FormState, _fd: FormData): Promise<FormState> {
  return act(brand, (v) => routeProposal(v, id), () => ({ done: "Sent for a decision." }));
}

export async function decide(brand: string, id: string, _p: FormState, fd: FormData): Promise<FormState> {
  return act(brand, (v) => decideProposal(v, id, fields(fd)), () => ({ done: "Decision recorded. Everyone involved has been told." }));
}
