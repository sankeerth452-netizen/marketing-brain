// The brief's demo, end to end, against the real database: shared strategy and memory, a campaign
// with its conflicts, a proposal from social built on SEO's finding, the brand lead's approval, and
// Brand chat answering the same question for three different channels.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { campaignBoard, getPlan, listPlans, revisePlan } from "@/lib/data/campaigns";
import { ask, checkAnswer, getConversation, redact, type Answer, type ChatRecord, type Stored } from "@/lib/data/chat";
import { findViewer } from "@/lib/data/memberships";
import { listNotifications } from "@/lib/data/notifications";
import { createProposal, decideProposal, editProposal, getProposal, listProposals, routeProposal } from "@/lib/data/proposals";
import { listStrategy, reviseStrategyItem, strategyHistory } from "@/lib/data/strategy";
import { crossChannelUses } from "@/lib/data/launches";
import { revokeMember } from "@/lib/data/team";
import { addDays } from "@/lib/data/shared";
import { toDay, todayIn } from "@/lib/dates";
import type { World } from "../prisma/world";
import { freshWorld } from "./helpers";

let w: World;
beforeEach(async () => {
  delete process.env.ANTHROPIC_API_KEY; // the built-in answers, so tests never call out
  w = await freshWorld();
});

const viewer = async (person: string, brand = "wrenfield") => (await findViewer(w.people[person], brand))!;
const today = () => todayIn("Australia/Sydney");

describe("shared strategy and brand memory", () => {
  it("shows what we aim for now, and what we aimed for last quarter, from dated versions", async () => {
    const maya = await viewer("maya");
    const now = await listStrategy(maya);
    const goalNow = now.find((s) => s.lineageId === "wrenfield-goal-linen")!;
    expect(goalNow.target).toBe("A$240,000");
    expect(now.some((s) => s.lineageId === "wrenfield-goal-clearance")).toBe(false);

    const lastQuarter = await listStrategy(maya, addDays(today(), -100));
    expect(lastQuarter.find((s) => s.lineageId === "wrenfield-goal-linen")!.target).toBe("A$210,000");
    expect(lastQuarter.some((s) => s.lineageId === "wrenfield-goal-clearance")).toBe(true);
  });

  it("a change closes the old version and keeps the reason; a stale edit can't overwrite", async () => {
    const maya = await viewer("maya");
    const input = { kind: "goal", title: "Grow online sales of the summer linen range", target: "A$260,000", effectiveFrom: toDay(addDays(today(), 1)), reason: "Launch week forecast raised." };
    const r = await reviseStrategyItem(maya, "wrenfield-goal-linen", input, 2);
    expect(r).toEqual({ ok: true, value: { version: 3 } });
    expect((await reviseStrategyItem(maya, "wrenfield-goal-linen", input, 2)).ok).toBe(true); // repeat: no fourth version
    const h = (await strategyHistory(maya, "wrenfield-goal-linen"))!;
    expect(h.map((x) => x.version)).toEqual([3, 2, 1]);
    expect(toDay(h[1].effectiveTo!)).toBe(toDay(today()));
    const stale = await reviseStrategyItem(maya, "wrenfield-goal-linen", { ...input, reason: "Someone else's edit" }, 2);
    expect(stale.ok).toBe(false);
  });

  it("only the brand lead changes strategy", async () => {
    const priya = await viewer("priya");
    const r = await reviseStrategyItem(priya, "wrenfield-goal-linen", { kind: "goal", title: "x x", reason: "because" }, 2);
    expect(r).toEqual({ ok: false, error: "Only the brand lead can change the strategy." });
  });
});

describe("the launch campaign", () => {
  it("shows each channel's role, the unassigned landing page and the clashing launch dates", async () => {
    const maya = await viewer("maya");
    const board = (await campaignBoard(maya, w.campaigns.summer))!;
    expect(board.plans.map((p) => p.channel.name).sort()).toEqual(["CRM", "Paid search", "SEO", "Social"]); // Loop's draft plan is not shown to Maya
    const kinds = board.conflicts.map((c) => c.kind);
    expect(kinds).toContain("unassigned");
    expect(board.conflicts.find((c) => c.kind === "unassigned")!.text).toContain("Landing page");
    expect(board.conflicts.find((c) => c.kind === "launch_dates")!.planIds).toEqual([w.plans["p-paid"]]);
  });

  it("two agencies see the shared campaign and each other's shared plans, but not drafts", async () => {
    const priya = await viewer("priya");
    const leah = await viewer("leah");
    const ids = async (v: Awaited<ReturnType<typeof viewer>>) => (await listPlans(v, { campaignId: w.campaigns.summer })).map((p) => p.id).sort();
    expect(await ids(priya)).not.toContain(w.plans["p-social-draft"]);
    expect(await ids(leah)).toContain(w.plans["p-social-draft"]);
    expect(await getPlan(priya, w.plans["p-social-draft"])).toBeNull();
    expect(await getPlan(priya, w.plans["p-social"])).not.toBeNull();
  });

  it("only the owning team or the brand team can edit a plan; others propose instead", async () => {
    const priya = await viewer("priya");
    const plan = (await getPlan(priya, w.plans["p-social"]))!;
    const r = await revisePlan(priya, plan.id, { ...plan.current, startsOn: toDay(plan.current.startsOn), endsOn: toDay(plan.current.endsOn), changeNote: "x" }, 1);
    expect(r.ok).toBe(false);
  });
});

describe("social proposes a shoot-brief change from SEO's finding; the brand lead approves", () => {
  const draft = () => ({
    title: "Add a fit demonstration to the linen shoot",
    rationale: "SEO sees fit questions climbing; paid's test favoured product wording over the discount.",
    change: "Film the linen dress being moved in, to show how it fits.",
    targetPlanId: w.plans["p-social"],
    newBrief: "Three short videos: a fit demonstration of the linen dress, a daylight fabric close-up, and behind the scenes.",
    sourceIds: [w.updates["w-fit-searches"], w.updates["w-promo-ad-test"]].join(","),
    fromChannelId: "",
  });

  it("runs once from draft to the agreed plan, with one task, sources kept and both agencies told", async () => {
    const leah = await viewer("leah");
    const priya = await viewer("priya");
    const maya = await viewer("maya");
    const created = await createProposal(leah, draft(), randomUUID());
    expect(created.ok).toBe(true);
    const id = created.ok ? created.value.id : "";

    // A draft is only visible to Loop Social.
    expect(await getProposal(priya, id)).toBeNull();
    expect(await getProposal(await viewer("sam"), id)).not.toBeNull();

    expect((await routeProposal(leah, id)).ok).toBe(true);
    expect((await listNotifications(maya)).some((n) => n.recordId === id && n.kind === "proposal_routed")).toBe(true);
    const seen = (await getProposal(priya, id))!;
    expect(seen.sourceUpdates.map((s) => s.id).sort()).toEqual([w.updates["w-fit-searches"], w.updates["w-promo-ad-test"]].sort());

    // The brand lead edits the wording before approving (amend).
    expect((await editProposal(maya, id, { ...draft(), newBrief: `${draft().newBrief} Keep the message: breathable linen that keeps its shape.` })).ok).toBe(true);
    const decided = await decideProposal(maya, id, { decision: "amend", note: "Approved with the approved message added.", reviewOn: toDay(addDays(today(), 30)) });
    expect(decided).toEqual({ ok: true, value: { status: "amended" } });
    expect((await decideProposal(maya, id, { decision: "amend" })).ok).toBe(true); // repeat: nothing new

    const plan = (await getPlan(priya, w.plans["p-social"]))!;
    expect(plan.currentVersion).toBe(2);
    expect(plan.current.brief).toContain("fit demonstration");
    expect(plan.current.brief).toContain("breathable linen");
    expect(plan.current.proposalId).toBe(id);
    expect(await db.task.count({ where: { proposalId: id } })).toBe(1);
    expect(await db.channelPlanVersion.count({ where: { proposalId: id } })).toBe(1);
    expect(await db.decision.count({ where: { proposalId: id } })).toBe(1);
    const task = (await db.task.findFirst({ where: { proposalId: id } }))!;
    expect(task.assigneeId).toBe(w.people.leah);
    expect(task.reviewOn).not.toBeNull();

    // Both agencies (Loop proposed, Signal's finding was used) and Brightline (its test was cited) are told.
    for (const p of ["sam", "priya", "ben"]) {
      expect((await listNotifications(await viewer(p))).some((n) => n.recordId === id && n.kind === "proposal_amended"), p).toBe(true);
    }
    // The brand lead can answer "which channels changed plans because of another team's insight".
    const uses = await crossChannelUses(maya, addDays(today(), -30), today());
    const social = uses.filter((u) => u.channel.name === "Social");
    expect(social.map((u) => u.update.channel.name).sort()).toEqual(["Paid search", "SEO"]);
  });

  it("dismissing needs a reason and the dismissed idea stays visible", async () => {
    const leah = await viewer("leah");
    const maya = await viewer("maya");
    const c = await createProposal(leah, draft(), randomUUID());
    const id = c.ok ? c.value.id : "";
    await routeProposal(leah, id);
    expect((await decideProposal(maya, id, { decision: "dismiss" })).ok).toBe(false);
    expect((await decideProposal(maya, id, { decision: "dismiss", note: "The shoot is already locked." })).ok).toBe(true);
    expect((await listProposals(await viewer("priya"), { status: ["dismissed"] })).map((p) => p.id)).toContain(id);
    expect((await getPlan(maya, w.plans["p-social"]))!.currentVersion).toBe(1);
  });

  it("only the decision owner decides, and a finance record can't be attached", async () => {
    const leah = await viewer("leah");
    const c = await createProposal(leah, draft(), randomUUID());
    const id = c.ok ? c.value.id : "";
    await routeProposal(leah, id);
    expect((await decideProposal(await viewer("priya"), id, { decision: "accept" })).ok).toBe(false);
    const ben = await viewer("ben");
    const bad = await createProposal(ben, { ...draft(), targetPlanId: w.plans["p-paid"], sourceIds: w.updates["w-brightline-invoice"] }, randomUUID());
    expect(bad).toEqual({ ok: false, error: "Finance records can't be attached to a proposal." });
  });
});

describe("Brand chat", () => {
  const Q = "What are the other teams seeing that should change my plan?";

  it("gives the same facts to social, SEO and CRM, with actions for each team's own plan", async () => {
    const people = ["leah", "priya", "tom"] as const;
    const answers: Stored[] = [];
    for (const p of people) {
      const v = await viewer(p);
      const r = await ask(v, null, { question: Q }, randomUUID());
      expect(r.ok, p).toBe(true);
      const conv = (await getConversation(v, r.ok ? r.value.conversationId : ""))!;
      answers.push(conv.messages.find((m) => m.role === "assistant")!.stored!);
    }
    expect(answers[1].factsKey).toBe(answers[0].factsKey);
    expect(answers[2].factsKey).toBe(answers[0].factsKey);
    expect(answers[1].facts).toEqual(answers[0].facts);
    const targets = answers.map((a) => a.answer!.proposal?.planRef);
    expect(targets[0]).toBe(`plan:${w.plans["p-social"]}`);
    expect(targets[1]).toBe(`plan:${w.plans["p-seo"]}`);
    expect(targets[2]).toBe(`plan:${w.plans["p-crm"]}`);
    // Social is shown SEO's fit finding and paid's test, each cited with its record.
    const socialRefs = answers[0].answer!.points.flatMap((p) => p.refs);
    expect(socialRefs).toContain(`update:${w.updates["w-fit-searches"]}`);
    expect(socialRefs).toContain(`update:${w.updates["w-promo-ad-test"]}`);
    expect(answers[0].answer!.approvedMessage).not.toBeNull();
    // An idea to test is kept apart from what was seen, and the shoot date is in the channel summary.
    expect(answers[0].answer!.points.some((p) => p.type === "hypothesis")).toBe(true);
    expect(answers[0].answer!.points.some((p) => p.type === "observation")).toBe(true);
    const allSocialRefs = [...socialRefs, ...answers[0].answer!.byChannel.flatMap((c) => c.refs)];
    expect(allSocialRefs).toContain(`update:${w.updates["w-shoot-booked"]}`);
  });

  it("never cites finance records or another agency's drafts", async () => {
    const forbidden = [w.updates["w-brightline-invoice"], w.updates["w-signal-retainer"], w.updates["w-caption-draft"]].map((id) => `update:${id}`);
    for (const p of ["priya", "ben", "maya", "grace"]) {
      const v = await viewer(p);
      const r = await ask(v, null, { question: "What is everyone doing and what did it cost?" }, randomUUID());
      const msgs = await db.chatMessage.findMany({ where: { conversationId: r.ok ? r.value.conversationId : "" } });
      const refs = msgs.flatMap((m) => m.citedRefs);
      for (const f of forbidden) expect(refs, p).not.toContain(f);
      expect(JSON.stringify(msgs.map((m) => m.answer))).not.toContain("6% under budget");
    }
  });

  it("answers 'what evidence supports that?' with the cited records, without a new answer", async () => {
    const leah = await viewer("leah");
    const first = await ask(leah, null, { question: "What should I do?" }, randomUUID());
    const id = first.ok ? first.value.conversationId : "";
    await ask(leah, id, { question: "What evidence supports that?" }, randomUUID());
    const conv = (await getConversation(leah, id))!;
    const [, a1, , a2] = conv.messages;
    expect(a2.stored!.evidence!.length).toBeGreaterThan(0);
    expect(a2.stored!.evidence!.sort()).toEqual([...(await db.chatMessage.findUnique({ where: { id: a1.id } }))!.citedRefs].sort());
    expect(a2.stored!.facts).toBeUndefined();
  });

  it("a repeated submit returns the first answer", async () => {
    const leah = await viewer("leah");
    const key = randomUUID();
    const a = await ask(leah, null, { question: Q }, key);
    const b = await ask(leah, null, { question: Q }, key);
    expect(b).toEqual(a);
    expect(await db.chatMessage.count({ where: { conversationId: a.ok ? a.value.conversationId : "" } })).toBe(2);
  });

  it("removed access applies to saved conversations", async () => {
    const leah = await viewer("leah");
    const maya = await viewer("maya");
    const r = await ask(leah, null, { question: Q }, randomUUID());
    const id = r.ok ? r.value.conversationId : "";
    expect(await getConversation(leah, id)).not.toBeNull();
    expect(await getConversation(maya, id)).toBeNull(); // someone else's conversation
    await revokeMember(maya, leah.membershipId);
    expect(await findViewer(w.people.leah, "wrenfield")).toBeNull(); // so the conversation can't be opened at all
  });

  it("hides the parts of a saved answer whose records the reader can no longer see", () => {
    const answer: Answer = {
      headline: "h",
      byChannel: [],
      points: [
        { type: "observation", text: "kept", refs: ["update:a"] },
        { type: "observation", text: "gone", refs: ["update:b"] },
      ],
      approvedMessage: null,
      gaps: [],
      proposal: null,
    };
    const visible = new Map([["update:a", { ref: "update:a", title: "", date: null, channel: null, link: "", type: "update" as const }]]);
    const { stored, hidden } = redact({ provider: "builtin", answer }, visible);
    expect(hidden).toBe(1);
    expect(stored.answer!.points.map((p) => p.text)).toEqual(["kept"]);
    expect(stored.answer!.headline).toContain("no longer see");
  });

  it("drops citations the asker can't see, and observations left with none", () => {
    const rec = (ref: string, extra: Partial<ChatRecord> = {}): ChatRecord => ({ ref, type: "update", id: ref, date: null, title: "", channel: "SEO", text: "", shared: true, link: "", ...extra });
    const allowed = new Map([["update:ok", rec("update:ok")], ["plan:mine", rec("plan:mine", { type: "plan", planId: "mine" })]]);
    const { answer, removed } = checkAnswer(
      {
        headline: "",
        byChannel: [],
        points: [
          { type: "observation", text: "fine", refs: ["update:ok", "update:secret"] },
          { type: "observation", text: "invented", refs: ["update:secret"] },
          { type: "hypothesis", text: "an idea", refs: [] },
        ],
        approvedMessage: { text: "x", ref: "update:ok" },
        gaps: [],
        proposal: { planRef: "plan:theirs", title: "", change: "", newBrief: "", sourceRefs: [] },
      },
      allowed,
      new Set(["mine"]),
    );
    expect(answer.points.map((p) => p.text)).toEqual(["fine", "an idea"]);
    expect(answer.points[0].refs).toEqual(["update:ok"]);
    expect(removed).toBe(1);
    expect(answer.approvedMessage).toBeNull(); // not an approved message record
    expect(answer.proposal).toBeNull(); // not the asker's plan
  });

  it("answers memory questions with the dated goal versions", async () => {
    const maya = await viewer("maya");
    const r1 = await ask(maya, null, { question: "What are we aiming for now?" }, randomUUID());
    const now = (await getConversation(maya, r1.ok ? r1.value.conversationId : ""))!.messages[1].stored!;
    expect(now.answer!.points.flatMap((p) => p.refs)).toContain(`strategy:${w.strategy["goal-linen@2"]}`);
    const r2 = await ask(maya, null, { question: "Why did we prioritise loyalty members last quarter?" }, randomUUID());
    const past = (await getConversation(maya, r2.ok ? r2.value.conversationId : ""))!.messages[1].stored!;
    const refs = past.answer!.points.flatMap((p) => p.refs);
    expect(refs).toContain(`strategy:${w.strategy["aud-loyalty@1"]}`);
  });
});
