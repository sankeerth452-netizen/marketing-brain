// Joint planning: the suggestions each team is offered, saving one as a proposal, the reverse flow of
// the demo (social's question used by SEO and paid search), and the demo replayed on a second brand.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { ask, getConversation } from "@/lib/data/chat";
import { crossChannelUses, recordInsightUse } from "@/lib/data/launches";
import { findViewer } from "@/lib/data/memberships";
import { findOpportunities, proposeLink } from "@/lib/data/opportunities";
import { createProposal, routeProposal } from "@/lib/data/proposals";
import { addDays } from "@/lib/data/shared";
import { toDay, todayIn } from "@/lib/dates";
import type { World } from "../prisma/world";
import { freshWorld } from "./helpers";

let w: World;
beforeEach(async () => {
  delete process.env.ANTHROPIC_API_KEY;
  w = await freshWorld();
});

const viewer = async (person: string, brand = "wrenfield") => (await findViewer(w.people[person], brand))!;
const today = () => todayIn("Australia/Sydney");

describe("opportunities", () => {
  it("social is offered SEO's fit finding for its shoot brief; SEO is offered social's see-through question", async () => {
    const social = await findOpportunities(await viewer("leah"));
    const fit = social.find((o) => o.kind === "test_finding" && o.sourceIds.includes(w.updates["w-fit-searches"]));
    expect(fit?.plan.id).toBe(w.plans["p-social"]);
    expect(fit?.receivingChannelIds).toEqual([w.channels["wrenfield/social"]]);
    expect(fit?.why).toContain("fit");

    const seo = await findOpportunities(await viewer("priya"));
    const sheer = seo.find((o) => o.kind === "test_finding" && o.sourceIds.includes(w.updates["w-sheer-question"]));
    expect(sheer?.plan.id).toBe(w.plans["p-seo"]);
    expect(seo.some((o) => o.kind === "reuse_asset")).toBe(true);
  });

  it("paid search is offered the unowned landing page and its early launch, pre-filled with the campaign date", async () => {
    const paid = await findOpportunities(await viewer("ben"));
    const clash = paid.find((o) => o.kind === "resolve_conflict" && o.title.includes("different date"));
    const campaign = (await db.campaign.findUniqueOrThrow({ where: { id: w.campaigns.summer } }))!;
    expect(clash?.draft.newLaunchOn).toBe(toDay(campaign.launchOn!));
    expect(proposeLink("wrenfield", clash!)).toContain(`launch=${toDay(campaign.launchOn!)}`);
    expect(paid.some((o) => o.kind === "resolve_conflict" && o.dependencyId === w.dependencies["d-landing"])).toBe(true);
  });

  it("each agency only sees suggestions for its own plans, built from shared records of its own brand", async () => {
    for (const [person, plan] of [["leah", "p-social"], ["priya", "p-seo"], ["ben", "p-paid"]] as const) {
      const ops = await findOpportunities(await viewer(person));
      expect(ops.length, person).toBeGreaterThan(0);
      expect(new Set(ops.map((o) => o.plan.id)), person).toEqual(new Set([w.plans[plan]]));
    }
    const everyone = await findOpportunities(await viewer("maya"));
    const sources = await db.update.findMany({ where: { id: { in: everyone.flatMap((o) => o.sourceIds) } } });
    expect(sources.every((u) => u.scope === "brand_shared" && u.brandId === w.brands.wrenfield.id)).toBe(true);
    expect(everyone.some((o) => o.sourceIds.includes(w.updates["w-caption-draft"]))).toBe(false);
    // On the second brand, Priya (who works on both) sees nothing from the first.
    const kestrel = await findOpportunities(await viewer("priya", "kestrel"));
    const wrenPlans = Object.entries(w.plans).filter(([k]) => !k.startsWith("k-")).map(([, id]) => id);
    expect(kestrel.some((o) => wrenPlans.includes(o.plan.id))).toBe(false);
  });

  it("once saved as a proposal, a suggestion isn't offered again, and a double submit saves it once", async () => {
    const leah = await viewer("leah");
    const maya = await viewer("maya");
    const fit = (await findOpportunities(leah)).find((o) => o.sourceIds.includes(w.updates["w-fit-searches"]))!;
    const key = randomUUID();
    const input = { ...fit.draft, targetPlanId: fit.plan.id, sourceIds: fit.sourceIds.join(","), receivingChannelIds: fit.receivingChannelIds, opportunityKey: fit.key };
    const a = await createProposal(leah, input, key);
    const b = await createProposal(leah, input, key);
    expect(a.ok && b.ok && a.value.id === b.value.id).toBe(true);
    expect(await db.proposal.count({ where: { opportunityKey: fit.key } })).toBe(1);
    expect((await findOpportunities(leah)).some((o) => o.key === fit.key)).toBe(false);
    // The brand lead can't see Loop's draft yet, so it still shows for her until it is sent.
    expect((await findOpportunities(maya)).some((o) => o.key === fit.key)).toBe(true);
    await routeProposal(leah, a.ok ? a.value.id : "");
    expect((await findOpportunities(maya)).some((o) => o.key === fit.key)).toBe(false);
  });
});

describe("the demo's reverse flow", () => {
  it("social's see-through question is used by SEO for FAQs and by paid search for landing pages, and the brand lead sees both", async () => {
    const priya = await viewer("priya");
    const ben = await viewer("ben");
    const q = w.updates["w-sheer-question"];
    expect((await recordInsightUse(priya, q, { action: "Added a 'Is the white linen see-through?' answer to the collection-page FAQ.", channelId: w.channels["wrenfield/seo"], planId: w.plans["p-seo"] }, randomUUID())).ok).toBe(true);
    expect((await recordInsightUse(ben, q, { action: "Checked the landing page answers the see-through question before sending ad traffic.", channelId: w.channels["wrenfield/paid_search"], planId: w.plans["p-paid"] }, randomUUID())).ok).toBe(true);

    const uses = (await crossChannelUses(await viewer("maya"), addDays(today(), -7), today())).filter((u) => u.updateId === q);
    expect(uses.map((u) => u.channel.name).sort()).toEqual(["Paid search", "SEO"]);
    expect(uses.every((u) => u.update.channel.name === "Social")).toBe(true);
    // SEO isn't offered a finding it has already acted on.
    expect((await findOpportunities(priya)).some((o) => o.sourceIds.includes(q))).toBe(false);
  });
});

describe("the demo replayed on a second brand", () => {
  it("Brand chat and suggestions on Kestrel never reach Wrenfield's records", async () => {
    const wrenUpdates = new Set(Object.entries(w.updates).filter(([k]) => k.startsWith("w-")).map(([, id]) => `update:${id}`));
    for (const person of ["jon", "priya", "ava"]) {
      const v = await viewer(person, "kestrel");
      const r = await ask(v, null, { question: "What are the other teams seeing that should change my plan?" }, randomUUID());
      expect(r.ok, person).toBe(true);
      const conv = (await getConversation(v, r.ok ? r.value.conversationId : ""))!;
      const stored = conv.messages.find((m) => m.role === "assistant")!.stored!;
      const refs = [...(stored.answer?.points.flatMap((p) => p.refs) ?? []), ...(stored.answer?.byChannel.flatMap((c) => c.refs) ?? [])];
      expect(refs.filter((x) => wrenUpdates.has(x)), person).toEqual([]);
      expect([...conv.visible.keys()].filter((x) => wrenUpdates.has(x)), person).toEqual([]);
    }
  });
});
