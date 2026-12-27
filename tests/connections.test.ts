// Phase 2: the Connections page, figures from files, work that runs once a day without a scheduler,
// answer ratings, and who an update matters to.
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFigures } from "@/lib/analytics/files";
import { db } from "@/lib/db";
import { importFigures, launchReport, listSources, syncNow, UPLOADED } from "@/lib/data/analytics";
import { ask, getConversation, rateAnswer } from "@/lib/data/chat";
import { aiScorecard, checkConnection, CONNECTIONS, listConnections } from "@/lib/data/connections";
import { forgetChecks, runDueWork } from "@/lib/data/jobs";
import { findViewer } from "@/lib/data/memberships";
import { whoItMattersTo } from "@/lib/data/opportunities";
import { listUpdates } from "@/lib/data/updates";
import { seedLivedIn } from "../prisma/livedIn";
import { seedPilot } from "../prisma/pilot";
import type { World } from "../prisma/world";
import { freshWorld, mailbox } from "./helpers";

let w: World;
const viewer = async (key: string, brand = "wrenfield") => (await findViewer(w.people[key], brand))!;

beforeAll(async () => {
  w = await freshWorld();
  await seedLivedIn(db);
}, 120_000);

describe("figures from a file", () => {
  it("reads Search Console's Dates file, given the page", () => {
    const r = readFigures("Date,Clicks,Impressions,CTR,Position\n2026-05-02,\"1,204\",30000,4%,8.1\n2026-05-01,90,2000,4.5%,8.3\n", "https://shop.example/collections/linen?x=1");
    expect(r.rows).toContainEqual({ day: "2026-05-02", page: "/collections/linen", metric: "clicks", value: 1204 });
    expect(r.rows).toHaveLength(4);
  });

  it("reads an Analytics report with title lines, compact dates, pages and a total", () => {
    const r = readFigures("# ----\n# Landing page\n# 20260501-20260502\n\nDate,Landing page + query string,Sessions,Key events\n20260501,/a?ref=1,10,1\n20260501,/a?ref=2,5,2\n,,15,3\n");
    expect(r.rows).toEqual([
      { day: "2026-05-01", page: "/a", metric: "sessions", value: 15 },
      { day: "2026-05-01", page: "/a", metric: "conversions", value: 3 },
    ]);
    expect(r.skipped).toBe(1);
  });

  it("says what's wrong with a file it can't use", () => {
    expect(() => readFigures("Page,Clicks\n/a,1")).toThrow(/no Date column/);
    expect(() => readFigures("Date,Colour\n2026-05-01,red", "/a")).toThrow(/no figures/);
    expect(() => readFigures("Date,Clicks\n2026-05-01,1")).toThrow(/which page/);
    expect(() => readFigures("Date,Clicks\n01/05/2026,1", "/a")).toThrow(/2026-12-01/);
  });

  it("adds figures once however often the file is uploaded, for the brand team only", async () => {
    const file = "Date,Clicks,Impressions\n2026-05-01,10,100\n2026-05-02,12,110\n";
    expect((await importFigures(await viewer("priya"), file, "/x")).ok).toBe(false);
    const maya = await viewer("maya");
    for (let i = 0; i < 2; i++) expect(await importFigures(maya, file, "/x")).toMatchObject({ ok: true, value: { figures: 4, days: 2 } });
    const s = await db.analyticsSource.findFirstOrThrow({ where: { property: UPLOADED, brand: { slug: "wrenfield" } } });
    expect(await db.metricDaily.count({ where: { sourceId: s.id } })).toBe(4);
    expect(await syncNow(maya, s.id)).toMatchObject({ ok: false });
    expect((await listSources(await viewer("jon", "kestrel"))).some((x) => x.property === UPLOADED)).toBe(false);
  });

  it("uses the file for a launch whose page it covers, and leaves other launches alone", async () => {
    const maya = await viewer("maya");
    const released = new Date(Date.now() - 40 * 86_400_000);
    const day = (n: number) => new Date(released.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    const file = ["Date,Clicks", ...Array.from({ length: 56 }, (_, i) => `${day(i - 28)},${i < 28 ? 10 : 20}`)].join("\n");
    expect((await importFigures(maya, file, "/lin")).ok).toBe(true);
    const launch = (targets: string[]) => ({ id: "none", targets, metric: "clicks", direction: "up" as const, comparison: "before_after" as const, releasedOn: new Date(`${day(0)}T00:00:00Z`), reviewOn: new Date(`${day(27)}T00:00:00Z`) });
    const mine = await launchReport(maya, launch(["/lin"]));
    expect(mine.source).toContain("uploaded file");
    expect(mine.change?.percent).toBe(100);
    // A page only the sample covers still reads the sample, though its name starts the same way.
    const sample = await db.analyticsSource.findFirstOrThrow({ where: { kind: "sample", brandId: maya.brandId }, select: { id: true } });
    await db.metricDaily.create({ data: { sourceId: sample.id, day: new Date(`${day(1)}T00:00:00Z`), page: "/lin-other", metric: "clicks", value: 5 } });
    await db.analyticsSource.update({ where: { id: sample.id }, data: { dataThrough: new Date(`${day(27)}T00:00:00Z`) } });
    expect((await launchReport(maya, launch(["/lin-other"]))).source).toContain("Sample");
  });
});

describe("connections", () => {
  it("lists every connection for the brand team, with steps for those not connected", async () => {
    const list = await listConnections(await viewer("maya"));
    expect(list.map((c) => c.id)).toEqual([...CONNECTIONS]);
    expect(list.find((c) => c.id === "built_in")!.state).toBe("working");
    for (const c of list.filter((x) => x.state === "off" && x.id !== "daily")) expect(c.steps.length).toBeGreaterThan(0);
  });

  it("checks a connection for real and remembers how it went", async () => {
    const maya = await viewer("maya");
    expect((await checkConnection(maya, "built_in")).ok).toBe(true);
    const before = (await mailbox()).length;
    expect((await checkConnection(maya, "email")).ok).toBe(true);
    expect((await mailbox()).length).toBe(before + 1);
    expect(await checkConnection(maya, "claude")).toMatchObject({ ok: false });
    const list = await listConnections(maya);
    expect(list.find((c) => c.id === "email")!.lastCheck?.ok).toBe(true);
    expect(list.find((c) => c.id === "claude")!.lastCheck?.ok).toBe(false);
  });

  it("is only for the brand team", async () => {
    for (const who of ["priya", "ben", "leah"]) expect((await checkConnection(await viewer(who), "daily")).ok).toBe(false);
    expect((await checkConnection(await viewer("maya"), "nonsense")).ok).toBe(false);
  });
});

describe("daily work without a scheduler", () => {
  beforeEach(async () => {
    forgetChecks();
    await db.jobRun.deleteMany();
  });

  it("runs once a day, even when several people arrive together", async () => {
    const id = (await viewer("maya")).brandId;
    const runs = await Promise.all([1, 2, 3, 4].map(() => (forgetChecks(), runDueWork(id))));
    expect(runs.filter((r) => r.daily)).toHaveLength(1);
    expect(runs.filter((r) => r.weekly)).toHaveLength(1);
    forgetChecks();
    expect(await runDueWork(id)).toEqual({ daily: false, weekly: false });
    expect(await db.jobRun.count({ where: { brandId: id, finishedAt: { not: null } } })).toBe(2);
  });

  it("starts again if an earlier run died part-way", async () => {
    const id = (await viewer("maya")).brandId;
    await runDueWork(id);
    await db.jobRun.updateMany({ where: { kind: "daily" }, data: { finishedAt: null, startedAt: new Date(Date.now() - 3_600_000) } });
    forgetChecks();
    expect(await runDueWork(id)).toEqual({ daily: true, weekly: false });
  });
});

describe("answers and updates", () => {
  it("lets only the asker rate an answer, and pressing again takes it back", async () => {
    const maya = await viewer("maya");
    const r = await ask(maya, null, { question: "What are shoppers asking about linen?" }, "11111111-1111-4111-8111-111111111111");
    if (!r.ok) throw new Error("ask failed");
    const answer = async () => (await getConversation(maya, r.value.conversationId))!.messages.at(-1)!;
    const id = (await answer()).id;
    expect((await rateAnswer(await viewer("tom"), id, true)).ok).toBe(false);
    await rateAnswer(maya, id, true);
    expect((await answer()).helpful).toBe(true);
    await rateAnswer(maya, id, true);
    expect((await answer()).helpful).toBeNull();
  });

  it("names other teams' plans an update bears on, and only plans the reader can see", async () => {
    const maya = await viewer("maya");
    const u = (await listUpdates(maya)).find((x) => /see-through/.test(x.title))!;
    const full = await db.update.findUniqueOrThrow({ where: { id: u.id } });
    const seen = await whoItMattersTo(maya, full);
    expect(seen.length).toBeGreaterThan(0);
    const from = await db.channel.findUniqueOrThrow({ where: { id: full.channelId } });
    expect(seen.map((m) => m.channel)).not.toContain(from.name);
    expect(await whoItMattersTo(await viewer("jon", "kestrel"), full).then((m) => m.some((x) => seen.some((s) => s.planId === x.planId)))).toBe(false);
  });

  it("fills the scorecard from demo activity once", async () => {
    await db.chatMessage.updateMany({ data: { helpful: null } });
    expect(await seedPilot(db)).toBeGreaterThan(12);
    expect(await seedPilot(db)).toBe(0);
    const s = await aiScorecard(await viewer("maya"));
    expect(s.answers.rated).toBeGreaterThan(4);
    expect(s.similar.shown).toBeGreaterThan(4);
    expect(s.suggestions.decided).toBe(3);
    expect((await aiScorecard(await viewer("jon", "kestrel"))).suggestions.decided).toBe(0);
  });
});
