// Similar-work checks, tasks, launches, outcomes and the trace from finding to result.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { findViewer } from "@/lib/data/memberships";
import { createLaunch, getLaunch, recordInsightUse, recordOutcome, releaseLaunch, traceUse, usesOfUpdate } from "@/lib/data/launches";
import { createProposal, decideProposal, routeProposal } from "@/lib/data/proposals";
import { terms } from "@/lib/ai/words";
import { findSimilar, recordSimilarityChoice } from "@/lib/data/similarity";
import { createTask, updateTask } from "@/lib/data/tasks";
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

describe("have we done this before?", () => {
  it("finds a reworded version of finished work, with its age, status and result", async () => {
    const ben = await viewer("ben");
    const matches = await findSimilar(ben, { title: "Improve sizing guidance on dress pages" });
    const hit = matches.find((m) => m.id === w.tasks["t-fit-notes"]);
    expect(hit).toBeDefined();
    expect(hit!.status).toBe("Done");
    expect(hit!.ageDays).toBeGreaterThan(150);
    expect(hit!.prior?.result).toBe("Gain");
    expect(hit!.why.join(" ")).toMatch(/size|guide|dress/);
  });

  it("flags work that was tried before with an inconclusive result", async () => {
    const leah = await viewer("leah");
    const matches = await findSimilar(leah, { title: "Fit demonstration video for the summer ads" });
    const tried = matches.find((m) => m.id === w.outcomes["o-fit-video"] || m.id === w.tasks["t-fit-video"]);
    expect(tried).toBeDefined();
    expect(tried!.why.join(" ")).toContain("inconclusive");
  });

  it("matches on the same page even when the words differ", async () => {
    const priya = await viewer("priya");
    const matches = await findSimilar(priya, { title: "Rework the dresses landing copy", targets: ["/dresses"] });
    expect(matches.some((m) => m.id === w.tasks["t-fit-notes"] && m.why.some((x) => x.includes("/dresses")))).toBe(true);
  });

  it("never shows another brand's work", async () => {
    const jon = await viewer("jon", "kestrel");
    const matches = await findSimilar(jon, { title: "Refresh the FAQ on the collection pages" });
    expect(matches.map((m) => m.id)).toContain(w.tasks["k-faq-refresh"]);
    expect(matches.map((m) => m.id)).not.toContain(w.tasks["t-faq-refresh"]);
    const maya = await viewer("maya");
    expect((await findSimilar(maya, { title: "Refresh the FAQ on the collection pages" })).map((m) => m.id)).not.toContain(w.tasks["k-faq-refresh"]);
  });

  it("does not flag unrelated work", async () => {
    const tom = await viewer("tom");
    expect(await findSimilar(tom, { title: "Plan the loyalty birthday email" })).toEqual([]);
  });

  it("pushes down matches that people keep marking as different work", async () => {
    const maya = await viewer("maya");
    const before = (await findSimilar(maya, { title: "Refresh the FAQ on the collection pages" })).find((m) => m.id === w.tasks["t-faq-refresh"])!;
    for (let i = 0; i < 3; i++) await recordSimilarityChoice(maya, { draftTitle: "x", matchType: "task", matchId: w.tasks["t-faq-refresh"], choice: "dismissed" });
    const after = (await findSimilar(maya, { title: "Refresh the FAQ on the collection pages" })).find((m) => m.id === w.tasks["t-faq-refresh"])!;
    expect(after.score).toBeLessThan(before.score);
    expect(after.why.join(" ")).toContain("different work 3 times");
  });

  it("stems and groups words", () => {
    expect(terms("Improve sizing guidance").map((t) => t.key)).toEqual(["fit", "guide"]);
    expect(terms("Text people who left items in their basket").map((t) => t.key)).toEqual(expect.arrayContaining(["sms", "abandon", "cart"]));
  });
});

describe("tasks and launches", () => {
  it("a task can be created once, depend on another, and record who did it and when", async () => {
    const tom = await viewer("tom");
    const key = randomUUID();
    const input = { title: "Write the launch email subject lines", ownerChannelId: w.channels["wrenfield/crm"], campaignId: w.campaigns.summer, dependsOnIds: w.tasks["t-clips"], dueOn: toDay(addDays(today(), 8)) };
    const a = await createTask(tom, input, key);
    const b = await createTask(tom, input, key);
    expect(b).toEqual(a);
    const id = a.ok ? a.value.id : "";
    expect(await db.taskDependency.count({ where: { taskId: id } })).toBe(1);
    expect((await updateTask(tom, id, { status: "done" })).ok).toBe(true);
    const t = (await db.task.findUnique({ where: { id } }))!;
    expect(toDay(t.completedOn!)).toBe(toDay(today()));
    expect(t.implementerId).toBe(w.people.tom);
    expect((await updateTask(tom, id, { status: "done", completedOn: toDay(addDays(today(), 3)) })).ok).toBe(false);
  });

  it("someone outside the task and its team can't change it", async () => {
    const ben = await viewer("ben");
    expect((await updateTask(ben, w.tasks["t-clips"], { status: "done" })).ok).toBe(false);
    expect((await updateTask(await viewer("sam"), w.tasks["t-clips"], { status: "doing" })).ok).toBe(true);
  });

  it("measurement starts from the launch's release date, not each task's completion", async () => {
    const maya = await viewer("maya");
    const l = (await getLaunch(maya, w.launches["l-size-guide"]))!;
    const completions = l.tasks.map((t) => toDay(t.completedOn!)).sort();
    expect(completions).toEqual([toDay(addDays(today(), -12)), toDay(addDays(today(), -8))]);
    expect(toDay(l.releasedOn!)).toBe(toDay(addDays(today(), -7)));
    expect(l.tasks.find((t) => t.implementerId === w.people.grace)?.assigneeId).toBe(w.people.maya); // assigned to Maya, done by Grace
  });

  it("an outcome is recorded once per launch, however many tasks sit under it", async () => {
    const priya = await viewer("priya");
    const input = { result: "gain", strength: "moderate", summary: "Sessions to the size guide grew steadily.", reviewedOn: toDay(today()) };
    const a = await recordOutcome(priya, w.launches["l-size-guide"], input);
    const b = await recordOutcome(priya, w.launches["l-size-guide"], { ...input, summary: "A second try" });
    expect(a.ok && b.ok && a.value.id === b.value.id).toBe(true);
    expect(await db.outcome.count({ where: { launchId: w.launches["l-size-guide"] } })).toBe(1);
    const o = (await db.outcome.findFirst({ where: { launchId: w.launches["l-size-guide"] } }))!;
    expect(o.approved).toBe(false); // waits for the brand lead
    expect((await recordOutcome(priya, w.launches["l-collection"], input)).ok).toBe(false); // not released yet
  });

  it("a launch can't be released in the future, and its review defaults to four weeks later", async () => {
    const priya = await viewer("priya");
    expect((await releaseLaunch(priya, w.launches["l-collection"], { releasedOn: toDay(addDays(today(), 2)) })).ok).toBe(false);
    expect((await releaseLaunch(priya, w.launches["l-collection"], { releasedOn: toDay(today()) })).ok).toBe(true);
    const l = (await getLaunch(priya, w.launches["l-collection"]))!;
    expect(toDay(l.reviewOn!)).toBe(toDay(addDays(today(), 28)));
    const created = await createLaunch(priya, { title: "Fabric close-ups on product pages", targets: "/products/linen-dress\n/products/linen-shirt", kpi: "Conversion rate" }, randomUUID());
    expect(created.ok).toBe(true);
  });
});

describe("tracing a finding to its result", () => {
  it("follows SEO's finding through the social proposal, plan change, task, launch and outcome", async () => {
    const leah = await viewer("leah");
    const maya = await viewer("maya");
    const p = await createProposal(leah, { title: "Fit demonstration in the shoot", rationale: "SEO's fit finding.", change: "Add a fit demonstration.", targetPlanId: w.plans["p-social"], newBrief: "Film a fit demonstration.", sourceIds: w.updates["w-fit-searches"] }, randomUUID());
    const id = p.ok ? p.value.id : "";
    await routeProposal(leah, id);
    await decideProposal(maya, id, { decision: "accept", note: "Good idea." });
    const task = (await db.task.findFirst({ where: { proposalId: id } }))!;
    const launch = await createLaunch(leah, { title: "Fit demonstration clip on social", targets: "Instagram linen launch posts", kpi: "Saves per post" }, randomUUID());
    const launchId = launch.ok ? launch.value.id : "";
    await updateTask(leah, task.id, { launchId, status: "done" });
    await releaseLaunch(leah, launchId, { releasedOn: toDay(today()) });
    await recordOutcome(maya, launchId, { result: "gain", strength: "weak", summary: "Saves rose on the fit clip.", caveat: "Only one week of data.", reviewedOn: toDay(today()) });

    const uses = await usesOfUpdate(maya, w.updates["w-fit-searches"]);
    const use = uses.find((u) => u.proposalId === id)!;
    expect(use.outcome?.result).toBe("gain");
    const trace = (await traceUse(maya, use.id))!;
    expect(trace.update.channel.name).toBe("SEO");
    expect(trace.channel.name).toBe("Social");
    expect(trace.planVersion?.version).toBe(2);
    expect(trace.proposal?.task?.id).toBe(task.id);
    expect(trace.launch?.id).toBe(launchId);
    expect(trace.outcome?.caveat).toContain("one week");
  });

  it("only brand-shared findings can be recorded as used, by a team on its own channel", async () => {
    const ben = await viewer("ben");
    expect((await recordInsightUse(ben, w.updates["w-sheer-question"], { action: "Added a 'not see-through' line to ad copy.", channelId: w.channels["wrenfield/paid_search"] }, randomUUID())).ok).toBe(true);
    expect((await recordInsightUse(ben, w.updates["w-sheer-question"], { action: "Added a line to the email.", channelId: w.channels["wrenfield/crm"] }, randomUUID())).ok).toBe(false);
    expect((await recordInsightUse(await viewer("leah"), w.updates["w-caption-draft"], { action: "Used our own draft.", channelId: w.channels["wrenfield/social"] }, randomUUID())).ok).toBe(false);
    expect((await recordInsightUse(ben, w.updates["w-caption-draft"], { action: "x x x x x", channelId: w.channels["wrenfield/paid_search"] }, randomUUID()))).toEqual({ ok: false, notFound: true });
  });
});
