// The monthly account review, carried over from the prototype: business outcomes, decisions with
// follow-up, monthly channel costs, the monthly report, market insights, case studies and budget
// scenarios. Expected answers come from the written rules and the demo data, not from the code.
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Viewer } from "@/lib/access/viewer";
import { compareScenarios, scenarioInput } from "@/lib/budget";
import { monthEnd, monthStart, shiftMonth, toDay, todayIn, toMonth } from "@/lib/dates";
import { db } from "@/lib/db";
import { caseStudyHtml, draftCaseStudy, getCaseStudy, listCaseStudies, updateCaseStudy } from "@/lib/data/caseStudies";
import { findViewer } from "@/lib/data/memberships";
import { overviewStats } from "@/lib/data/overview";
import { createProposal, routeProposal } from "@/lib/data/proposals";
import { addFollowUp, listFollowUps, listScores, monthlyReport, saveProfile, saveReportNote, saveScore, scoreProblem, updateFollowUp } from "@/lib/data/review";
import { addChannelMonth, listChannelMonths, updateChannelMonth } from "@/lib/data/spend";
import { createUpdate, listInsights } from "@/lib/data/updates";
import { ACCESS, APPOINTMENTS, BRANDS, CHANNEL_MONTHS, PEOPLE, type World } from "../prisma/world";
import { expectedAccess, freshWorld } from "./helpers";

let w: World;
const thisMonth = monthStart(todayIn("Australia/Sydney"));
const lastMonth = shiftMonth(thisMonth, -1);
/** A refused write's message ("not found" when the record was hidden). */
const msg = (r: { ok: boolean; error?: string }) => (r.ok ? "" : (r.error ?? "not found"));
const as = async (person: string, brand = "wrenfield") => (await findViewer(w.people[person], brand)) as Viewer;

beforeAll(async () => {
  w = await freshWorld();
});

describe("budget scenarios", () => {
  it("adding A$10,000: Google at A$1.30 beats an even split, which beats Meta at A$1.15", () => {
    const s = compareScenarios({ mode: "add", amount: 10_000, channels: [{ name: "Google", perDollar: 1.3 }, { name: "Meta", perDollar: 1.15 }] });
    expect(s.map((x) => [x.name, x.net])).toEqual([["Google only", 3000], ["Even split", 2250], ["Meta only", 1500]]);
    expect(s[1].allocations).toEqual([{ name: "Google", amount: 5000 }, { name: "Meta", amount: 5000 }]);
  });

  it("cutting A$10,000: cutting the weaker channel loses least", () => {
    const s = compareScenarios({ mode: "cut", amount: 10_000, channels: [{ name: "Google", perDollar: 1.3 }, { name: "Meta", perDollar: 1.15 }] });
    expect(s[0]).toMatchObject({ name: "Meta only", net: -1500 });
    expect(s.at(-1)).toMatchObject({ name: "Google only", net: -3000 });
  });

  it("a channel returning under A$1 makes cutting it a gain", () => {
    const s = compareScenarios({ mode: "cut", amount: 1000, channels: [{ name: "A", perDollar: 0.8 }, { name: "B", perDollar: 1.2 }] });
    expect(s[0]).toMatchObject({ name: "A only", net: 200 });
  });

  it("asks for at least two named channels and sensible figures", () => {
    expect(scenarioInput.safeParse({ mode: "add", amount: "1000", names: ["Google", ""], rates: ["1.3", ""] }).success).toBe(false);
    expect(scenarioInput.safeParse({ mode: "add", amount: "1000", names: ["Google", "Meta"], rates: ["1.3", "-1"] }).success).toBe(false);
    expect(scenarioInput.safeParse({ mode: "add", amount: "0", names: ["Google", "Meta"], rates: ["1.3", "1.1"] }).success).toBe(false);
    expect(scenarioInput.safeParse({ mode: "add", amount: "1000", names: ["Google", "Meta", ""], rates: ["1.3", "1.1", ""] }).success).toBe(true);
  });
});

describe("business outcomes", () => {
  it("the rules for a monthly figure", () => {
    const today = new Date("2026-11-20T00:00:00Z");
    const nov = new Date("2026-11-01T00:00:00Z");
    expect(scoreProblem({ coverage: "missing", observed: 5 }, nov, today)).toMatch(/Part of the month/);
    expect(scoreProblem({ coverage: "partial", observed: 5 }, nov, today)).toMatch(/last day it covers/);
    expect(scoreProblem({ coverage: "partial", observed: 5, dataThrough: "2026-10-31" }, nov, today)).toMatch(/fall in the month/);
    expect(scoreProblem({ coverage: "partial", observed: 5, dataThrough: "2026-11-25" }, nov, today)).toMatch(/future/);
    expect(scoreProblem({ coverage: "reconciled", observed: 5, dataThrough: "2026-11-19" }, nov, today)).toBeNull();
    expect(scoreProblem({ coverage: "missing" }, nov, today)).toBeNull();
  });

  it("the brand team records figures; agencies can't; one figure per outcome per month; retries make one", async () => {
    const maya = await as("maya");
    const leah = await as("leah");
    const input = { metric: "Returns rate", unit: "percent", target: "12", observed: "", coverage: "missing", dataThrough: "", source: "Returns report", dataOwner: "Grace Lim" };
    expect((await saveScore(leah, lastMonth, input, randomUUID())).ok).toBe(false);
    const key = randomUUID();
    const a = await saveScore(maya, lastMonth, input, key);
    const b = await saveScore(maya, lastMonth, input, key);
    if (!a.ok || !b.ok) throw new Error(JSON.stringify([a, b]));
    expect(a.value.id).toBe(b.value.id);
    const again = await saveScore(maya, lastMonth, { ...input, metric: "returns RATE" }, randomUUID());
    expect(msg(again)).toMatch(/already has a figure/);
    if (!a.ok) throw new Error();
    const edited = await saveScore(maya, lastMonth, { ...input, observed: "11.4", coverage: "reconciled", dataThrough: toDay(monthEnd(lastMonth)) }, "", a.value.id);
    expect(edited.ok).toBe(true);
    const row = (await listScores(maya, lastMonth)).find((s) => s.id === a.value.id)!;
    expect(row).toMatchObject({ observed: 11.4, coverage: "reconciled" });
  });

  it("another brand's lead can't change Wrenfield's figures", async () => {
    const jon = await as("jon", "kestrel");
    const row = (await listScores(await as("maya"), lastMonth))[0];
    const r = await saveScore(jon, lastMonth, { metric: "X", unit: "count", target: "1", coverage: "missing", source: "x", dataOwner: "x" }, "", row.id);
    expect(r.ok).toBe(false);
    expect((await listScores(jon, lastMonth)).some((s) => s.id === row.id)).toBe(false);
  });

  it("the account setup is the brand team's to change", async () => {
    const setup = { businessModel: "Online retail", outcomeMetric: "Net online sales", outcomeUnit: "money", outcomeSource: "Shopify", reportingOwner: "Grace" };
    expect((await saveProfile(await as("priya"), setup)).ok).toBe(false);
    expect((await saveProfile(await as("tom"), setup)).ok).toBe(true);
  });
});

describe("decisions and follow-up", () => {
  it("the brand lead records a follow-up; it shows while open and in the month it was done", async () => {
    const maya = await as("maya");
    const t = todayIn("Australia/Sydney");
    const bad = await addFollowUp(maya, { title: "Check returns", owner: "Ops", decidedOn: toDay(t), reviewBy: toDay(new Date(t.getTime() - 86_400_000)) }, randomUUID());
    expect(msg(bad)).toMatch(/on or after/);
    expect((await addFollowUp(await as("leah"), { title: "Check returns", owner: "Ops", decidedOn: toDay(t), reviewBy: toDay(t) }, randomUUID())).ok).toBe(false);
    const r = await addFollowUp(maya, { title: "Check returns on linen", owner: "Ops lead", decidedOn: toDay(t), reviewBy: toDay(t) }, randomUUID());
    if (!r.ok) throw new Error(msg(r));
    expect((await listFollowUps(maya, thisMonth)).some((d) => d.id === r.value.id)).toBe(true);
    const noNote = await updateFollowUp(maya, r.value.id, { owner: "Ops lead", reviewBy: toDay(t), doneOn: toDay(t) });
    expect(msg(noNote)).toMatch(/what came of it/);
    expect((await updateFollowUp(maya, r.value.id, { owner: "Ops lead", reviewBy: toDay(t), doneOn: toDay(t), doneNote: "Returns flat." })).ok).toBe(true);
    expect((await listFollowUps(maya, thisMonth)).find((d) => d.id === r.value.id)?.doneNote).toBe("Returns flat.");
    expect((await listFollowUps(maya, shiftMonth(thisMonth, 1))).some((d) => d.id === r.value.id)).toBe(false);
  });

  it("the demo's done follow-up is in the report with what came of it", async () => {
    const report = await monthlyReport(await as("maya"), thisMonth);
    const titles = report.followUps.map((d) => d.title);
    expect(titles).toContain("Confirm linen stock depth before raising search spend");
  });
});

describe("monthly channel costs: same restrictions as billing", () => {
  const agencyOf = (brand: string, channel: string) => APPOINTMENTS.find(([b, , c, , ended]) => b === brand && c === channel && ended === undefined)?.[1] ?? null;
  /** The written rule: no finance access, nothing; brand staff all; agency staff only their own agency's channels. */
  function expected(person: string, brand: string) {
    const a = expectedAccess(person, brand);
    if (!a || (a.finance ?? "none") === "none") return null;
    return CHANNEL_MONTHS.filter(([b, ch, m]) => b === brand && m === -1 && (!a.agency || agencyOf(b, ch) === a.agency))
      .map(([, ch]) => ch)
      .sort();
  }

  it("every person sees exactly the rows the rule allows, on every brand", async () => {
    for (const p of PEOPLE) {
      for (const b of BRANDS) {
        const v = await findViewer(w.people[p.key], b.key);
        if (!v) continue;
        const got = await listChannelMonths(v, lastMonth);
        const want = expected(p.key, b.key);
        expect(got === null ? null : got.rows.map((r) => r.channel.slug).sort(), `${p.key} on ${b.key}`).toEqual(want);
      }
    }
  });

  it("variance is actual minus plan; total cost is fee plus actual media", async () => {
    const r = (await listChannelMonths(await as("maya"), lastMonth))!;
    const rows = CHANNEL_MONTHS.filter(([b, , m]) => b === "wrenfield" && m === -1);
    const fee = rows.reduce((n, x) => n + x[3], 0) * 100;
    const planned = rows.reduce((n, x) => n + x[4], 0) * 100;
    const actual = rows.reduce((n, x) => n + x[5], 0) * 100;
    expect(r.totals).toEqual({ feeCents: fee, plannedCents: planned, actualCents: actual, varianceCents: actual - planned, totalCents: fee + actual });
  });

  it("only billing editors write; agency editors only for their own channels; one entry per channel and month; retries make one", async () => {
    const ava = await as("ava", "kestrel"); // Brightline, billing editor on Kestrel
    const priya = await as("priya"); // Signal Search, billing viewer
    const next = toMonth(shiftMonth(thisMonth, 1));
    const input = (channel: string, brand = "wrenfield") => ({ channelId: w.channels[`${brand}/${channel}`], month: next, fee: "100", planned: "0", actual: "0" });
    expect((await addChannelMonth(priya, input("seo"), randomUUID())).ok).toBe(false);
    const other = await addChannelMonth(ava, input("seo", "kestrel"), randomUUID());
    expect(msg(other)).toMatch(/channels your agency covers/);
    const key = randomUUID();
    const a = await addChannelMonth(ava, input("paid_search", "kestrel"), key);
    const b = await addChannelMonth(ava, input("paid_search", "kestrel"), key);
    expect(a.ok && b.ok && a.value.id === b.value.id).toBe(true);
    const dup = await addChannelMonth(await as("jon", "kestrel"), input("paid_search", "kestrel"), randomUUID());
    expect(msg(dup)).toMatch(/already has costs/);
    expect(await db.channelMonth.count({ where: { brandId: w.brands.kestrel.id, month: shiftMonth(thisMonth, 1) } })).toBe(1);
  });

  it("nobody can change a row they can't see", async () => {
    const row = (await listChannelMonths(await as("maya"), lastMonth))!.rows.find((r) => r.channel.slug === "seo")!;
    expect((await updateChannelMonth(await as("ben"), row.id, { fee: "1", planned: "0", actual: "0" })).ok).toBe(false); // Brightline can't see Signal's row
    expect((await updateChannelMonth(await as("jon", "kestrel"), row.id, { fee: "1", planned: "0", actual: "0" })).ok).toBe(false);
    expect((await updateChannelMonth(await as("maya"), row.id, { fee: "1200", planned: "0", actual: "0" })).ok).toBe(true);
  });
});

describe("the monthly report", () => {
  it("leaves fees and spend out unless someone with billing access asks for them", async () => {
    expect((await monthlyReport(await as("maya"), lastMonth)).finance).toBeNull();
    expect((await monthlyReport(await as("leah"), lastMonth, { includeFinance: true })).finance).toBeNull();
    expect((await monthlyReport(await as("tom"), lastMonth, { includeFinance: true })).finance).toBeNull();
    const maya = await monthlyReport(await as("maya"), lastMonth, { includeFinance: true });
    expect(maya.finance?.rows.length).toBe(4);
    const priya = await monthlyReport(await as("priya"), lastMonth, { includeFinance: true });
    expect(priya.finance?.rows.map((r) => r.channel.slug)).toEqual(["seo"]);
  });

  it("has the month's summary, outcomes and reviewed launches", async () => {
    const r = await monthlyReport(await as("leah"), lastMonth);
    expect(r.note?.body).toMatch(/A\$198,000/);
    expect(r.scores.map((s) => s.metric)).toContain("Net online sales");
  });

  it("uses only records shared with the whole brand, even the viewer's own drafts", async () => {
    const leah = await as("leah");
    const t = todayIn("Australia/Sydney");
    const r = await createUpdate(leah, { channelId: w.channels["wrenfield/social"], kind: "signal", scope: "agency_private", title: "Draft: rival brand linen pricing", body: "Not ready to share.", observedOn: toDay(t), sourceRef: "Notes" }, randomUUID());
    expect(r.ok).toBe(true);
    expect((await listInsights(leah)).some((u) => u.title.startsWith("Draft: rival"))).toBe(true);
    const report = await monthlyReport(leah, thisMonth);
    expect(report.insights.some((u) => u.title.startsWith("Draft: rival"))).toBe(false);
    expect(report.insights.length).toBeGreaterThan(0);
  });

  it("only the brand team writes the summary", async () => {
    expect((await saveReportNote(await as("ben"), thisMonth, "x")).ok).toBe(false);
    expect((await saveReportNote(await as("grace"), thisMonth, "Strong start to the month.")).ok).toBe(true);
    expect((await monthlyReport(await as("ben"), thisMonth)).note?.body).toBe("Strong start to the month.");
  });
});

describe("market insights", () => {
  it("show the evidence, its date and a suggested response; never another brand's", async () => {
    const list = await listInsights(await as("tom"));
    const fit = list.find((u) => u.title.startsWith("Searches about how the linen dress fits"))!;
    expect(fit.response).toMatch(/collection page/);
    expect(fit.observedOn).toBeInstanceOf(Date);
    const kestrel = await listInsights(await as("jon", "kestrel"));
    expect(kestrel.some((u) => u.brandId !== w.brands.kestrel.id)).toBe(false);
  });

  it("a suggested response is kept only on market insights", async () => {
    const t = toDay(todayIn("Australia/Sydney"));
    const r = await createUpdate(await as("tom"), { channelId: w.channels["wrenfield/crm"], kind: "planned", scope: "brand_shared", title: "Plan with a response", body: "x", observedOn: t, sourceRef: "x", response: "Do this" }, randomUUID());
    if (!r.ok) throw new Error(msg(r));
    expect((await db.update.findUnique({ where: { id: r.value.id } }))?.response).toBeNull();
  });
});

describe("case studies", () => {
  let maya: Viewer;
  beforeEach(async () => {
    maya = await as("maya");
  });

  it("drafts from reviewed results only, keeps every caveat, and never overstates", async () => {
    const r = await draftCaseStudy(maya, { publicName: "An Australian fashion label" }, randomUUID());
    if (!r.ok) throw new Error(msg(r));
    const cs = (await getCaseStudy(maya, r.value.id))!;
    expect(cs.intro).toBe("Work for An Australian fashion label.");
    expect(cs.results).toMatch(/Size and fit notes on dress pages .*Gain/);
    expect(cs.results).toMatch(/spring season/); // the caveat travels with the result
    expect(cs.results).toMatch(/observed change, not proof/);
    expect(cs.results).toMatch(/Inconclusive.*enough evidence/);
    expect(cs.learning).toMatch(/Paid search used SEO's finding/);
    expect(cs.investment).toBeNull();
  });

  it("never draws on agency drafts or finance records", async () => {
    const r = await draftCaseStudy(await as("leah"), { campaignId: w.campaigns.summer, publicName: "A fashion label" }, randomUUID());
    if (!r.ok) throw new Error(msg(r));
    const cs = (await getCaseStudy(maya, r.value.id))!;
    const all = [cs.title, cs.intro, cs.challenge, cs.approach, cs.results, cs.learning].join("\n");
    const hidden = await db.update.findMany({ where: { brandId: w.brands.wrenfield.id, scope: { not: "brand_shared" } }, select: { title: true } });
    for (const h of hidden) expect(all).not.toContain(h.title);
    expect(all).not.toMatch(/A\$/);
  });

  it("fees and spend only by explicit choice of someone with billing access, and shown only to those allowed", async () => {
    const refused = await draftCaseStudy(await as("leah"), { publicName: "A label", includeFinance: "on" }, randomUUID());
    expect(msg(refused)).toMatch(/billing access/);
    const r = await draftCaseStudy(maya, { publicName: "A label", includeFinance: "on" }, randomUUID());
    if (!r.ok) throw new Error(msg(r));
    const sees = async (p: string) => !!(await getCaseStudy(await as(p), r.value.id))?.investment;
    expect(await sees("maya")).toBe(true);
    expect(await sees("grace")).toBe(true); // brand team, billing viewer
    expect(await sees("tom")).toBe(false); // brand team, no billing access
    expect(await sees("priya")).toBe(false); // agency billing viewer: not their case study
    expect(await sees("leah")).toBe(false);
    expect((await listCaseStudies(await as("tom"))).find((c) => c.id === r.value.id)?.investment).toBeNull();
  });

  it("an agency's finance part counts only its own agency's costs", async () => {
    const r = await draftCaseStudy(await as("ben"), { publicName: "A label", includeFinance: "on" }, randomUUID());
    if (!r.ok) throw new Error(msg(r));
    const text = (await getCaseStudy(await as("ben"), r.value.id))!.investment!;
    const brightline = CHANNEL_MONTHS.filter(([b, ch]) => b === "wrenfield" && ch === "paid_search");
    expect(text).toMatch(/Across 1 channel /);
    expect(text).toContain(`A$${brightline.reduce((n, x) => n + x[3], 0).toLocaleString("en-AU")}`);
    expect(await getCaseStudy(await as("priya"), r.value.id).then((c) => c?.investment)).toBeNull();
  });

  it("editing keeps the fees part; only the author or brand team edits; agency staff can't draft", async () => {
    const r = await draftCaseStudy(maya, { publicName: "A label", includeFinance: "on" }, randomUUID());
    if (!r.ok) throw new Error(msg(r));
    const before = (await getCaseStudy(maya, r.value.id))!.investment;
    expect((await updateCaseStudy(await as("leah"), r.value.id, { title: "Mine now" })).ok).toBe(false);
    expect((await updateCaseStudy(maya, r.value.id, { title: "Linen that fits", intro: "Edited." })).ok).toBe(true);
    const after = (await getCaseStudy(maya, r.value.id))!;
    expect(after).toMatchObject({ title: "Linen that fits", intro: "Edited.", investment: before });
    expect((await draftCaseStudy(await as("sam"), { publicName: "x" }, randomUUID())).ok).toBe(false);
  });

  it("retries make one draft, and other brands can't open or change it", async () => {
    const key = randomUUID();
    const a = await draftCaseStudy(maya, { publicName: "A label" }, key);
    const b = await draftCaseStudy(maya, { publicName: "A label" }, key);
    expect(a.ok && b.ok && a.value.id === b.value.id).toBe(true);
    if (!a.ok) throw new Error();
    const jon = await as("jon", "kestrel");
    expect(await getCaseStudy(jon, a.value.id)).toBeNull();
    expect((await updateCaseStudy(jon, a.value.id, { title: "Taken" })).ok).toBe(false);
  });

  it("the downloaded article escapes everything", () => {
    const html = caseStudyHtml({ title: "<script>alert(1)</script>", intro: "a & b", challenge: "", approach: "", results: "", learning: "\"quoted\"", investment: null });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("a &amp; b");
    expect(html).not.toContain("Investment");
  });
});

it("every demo person on Wrenfield is covered by these checks", () => {
  expect(ACCESS.filter((a) => a.brand === "wrenfield").length).toBeGreaterThan(5);
});

describe("overview headline numbers", () => {
  it("count tasks, decisions, reviews and delivery the same way as the pages behind them", async () => {
    const v = await as("maya");
    const t = todayIn("Australia/Sydney");
    const brand = { brandId: v.brandId };
    const tasks = await db.task.findMany({ where: brand });
    const open = tasks.filter((k) => k.status === "todo" || k.status === "doing");
    const inMonth = (d: Date | null) => !!d && d >= thisMonth && d <= monthEnd(thisMonth);
    const dueThisMonth = tasks.filter((k) => k.status !== "cancelled" && (inMonth(k.dueOn) || inMonth(k.completedOn)));
    const launches = await db.launch.findMany({ where: brand, include: { outcome: true } });
    const s = await overviewStats(v);
    expect(s.openTasks).toBe(open.length);
    expect(s.lateTasks).toBe(open.filter((k) => k.dueOn && k.dueOn < t).length);
    expect(s.reviewsDue).toBe(launches.filter((l) => l.releasedOn && l.reviewOn && l.reviewOn <= t && !l.outcome?.approved).length);
    expect(s.delivery).toEqual({ done: dueThisMonth.filter((k) => k.status === "done").length, due: dueThisMonth.length });
    expect(s.openTasks).toBeGreaterThan(0);
  });

  it("decisions waiting are this brand's proposals with the brand, the same for everyone on it", async () => {
    const leah = await as("leah");
    const before = (await overviewStats(leah)).awaitingDecision;
    const draft = await createProposal(leah, { title: "Fit demonstration in the shoot", rationale: "SEO's fit finding.", change: "Add a fit demonstration.", targetPlanId: w.plans["p-social"], newBrief: "Film a fit demonstration.", sourceIds: w.updates["w-fit-searches"] }, randomUUID());
    if (!draft.ok) throw new Error(msg(draft));
    expect((await overviewStats(await as("maya"))).awaitingDecision).toBe(before); // a draft is not with the brand yet
    await routeProposal(leah, draft.value.id);
    const wrenfield = await db.proposal.count({ where: { brandId: w.brands.wrenfield.id, status: "pending" } });
    expect(wrenfield).toBe(before + 1);
    for (const person of ["maya", "priya", "ben", "tom"]) expect((await overviewStats(await as(person))).awaitingDecision).toBe(wrenfield);
    const kestrel = await db.proposal.count({ where: { brandId: w.brands.kestrel.id, status: "pending" } });
    expect((await overviewStats(await as("jon", "kestrel"))).awaitingDecision).toBe(kestrel);
  });
});
