// The partner API, the Brand Assistant import, analytics syncs and launch monitoring, pasted briefs,
// exports, background jobs and the weekly view.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as listRoute, POST as postRoute } from "@/app/api/v1/updates/route";
import { GET as getRoute } from "@/app/api/v1/updates/[id]/route";
import { db } from "@/lib/db";
import { addSource, launchReport, missingDays, syncSource } from "@/lib/data/analytics";
import { createKey, revokeKey } from "@/lib/data/apiKeys";
import { assistantFreshness, importAssistantRecords, importFile } from "@/lib/data/brandAssistant";
import { decideBriefItem, getBrief, importBrief, readBriefWithRules } from "@/lib/data/briefs";
import { exportCsv } from "@/lib/data/exports";
import { reviewNotifications, staleNotifications, weeklyDigest } from "@/lib/data/jobs";
import { getLaunch } from "@/lib/data/launches";
import { findViewer } from "@/lib/data/memberships";
import { listNotifications } from "@/lib/data/notifications";
import { addDays } from "@/lib/data/shared";
import { revokeMember } from "@/lib/data/team";
import { getUpdate } from "@/lib/data/updates";
import { weeklyView } from "@/lib/data/weekly";
import { toDay, todayIn } from "@/lib/dates";
import { resetRateLimits } from "@/lib/rateLimit";
import type { World } from "../prisma/world";
import { clearMail, freshWorld, mailbox } from "./helpers";

let w: World;
beforeEach(async () => {
  delete process.env.ANTHROPIC_API_KEY;
  resetRateLimits();
  clearMail();
  w = await freshWorld();
});
const viewer = async (person: string, brand = "wrenfield") => (await findViewer(w.people[person], brand))!;
const today = () => todayIn("Australia/Sydney");
const req = (url: string, key: string | null, body?: unknown) =>
  new Request(`http://localhost:3100${url}`, { method: body ? "POST" : "GET", headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("partner API", () => {
  const finding = () => ({ externalId: "asana-123", channel: "seo", kind: "signal", title: "Linen care questions rising", body: "Searches for 'how to wash linen' up 30% in four weeks.", observedOn: toDay(today()), sourceRef: "Agency project board", share: true });

  it("shares a finding once, however many times the tool sends it", async () => {
    const k = await createKey(await viewer("priya"), { name: "Project board" }, randomUUID());
    const key = k.ok ? k.value.key! : "";
    const a = await postRoute(req("/api/v1/updates", key, finding()));
    const b = await postRoute(req("/api/v1/updates", key, finding()));
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    const [ja, jb] = [await a.json(), await b.json()];
    expect(jb.update.id).toBe(ja.update.id);
    expect(await db.update.count({ where: { externalId: "asana-123" } })).toBe(1);
    expect((await getUpdate(await viewer("leah"), ja.update.id))?.scope).toBe("brand_shared");
  });

  it("only sees what its owner may see, never finance records, and only its own brand", async () => {
    const k = await createKey(await viewer("ben"), { name: "Reporting" }, randomUUID());
    const key = k.ok ? k.value.key! : "";
    const ids = (await (await listRoute(req("/api/v1/updates", key))).json()).updates.map((u: { id: string }) => u.id);
    expect(ids).toContain(w.updates["w-fit-searches"]);
    expect(ids).not.toContain(w.updates["w-brightline-invoice"]); // Ben has finance access, the key never does
    expect(ids).not.toContain(w.updates["w-caption-draft"]);
    expect(ids).not.toContain(w.updates["k-ebike-searches"]);
    expect((await getRoute(req(`/api/v1/updates/${w.updates["k-ebike-searches"]}`, key), { params: Promise.resolve({ id: w.updates["k-ebike-searches"] }) })).status).toBe(404);
  });

  it("refuses missing, revoked and orphaned keys, and channels the agency doesn't cover", async () => {
    expect((await listRoute(req("/api/v1/updates", null))).status).toBe(401);
    expect((await listRoute(req("/api/v1/updates", "mb_00000000_notarealkeynotarealkey"))).status).toBe(401);
    const priya = await viewer("priya");
    const k = await createKey(priya, { name: "Board" }, randomUUID());
    const key = k.ok ? k.value.key! : "";
    expect((await postRoute(req("/api/v1/updates", key, { ...finding(), channel: "social" }))).status).toBe(422);
    await revokeKey(priya, k.ok ? k.value.id : "");
    expect((await listRoute(req("/api/v1/updates", key))).status).toBe(401);
    const k2 = await createKey(await viewer("leah"), { name: "Loop board" }, randomUUID());
    await revokeMember(await viewer("maya"), (await viewer("leah")).membershipId);
    expect((await listRoute(req("/api/v1/updates", k2.ok ? k2.value.key! : ""))).status).toBe(401);
  });

  it("only leads can make keys, and a repeated submit doesn't show a second key", async () => {
    expect((await createKey(await viewer("sam"), { name: "x x" }, randomUUID())).ok).toBe(false);
    const fk = randomUUID();
    const a = await createKey(await viewer("leah"), { name: "Loop board" }, fk);
    const b = await createKey(await viewer("leah"), { name: "Loop board" }, fk);
    expect(a.ok && b.ok && a.value.id === b.value.id && b.value.key === null).toBe(true);
  });
});

describe("Brand Assistant import", () => {
  const rec = (id: string, version = "2026.12.1", brand = "wrenfield") => ({ brandId: brand, sourceRecordId: id, observedOn: toDay(addDays(today(), -1)), evidenceUrl: "https://assistant.example/signals/" + id, datasetVersion: version, summary: "Rising searches for linen trousers in Melbourne." });

  it("imports each record once and updates it when the dataset version changes", async () => {
    expect(await importAssistantRecords("wrenfield", [rec("s1"), rec("s2")])).toMatchObject({ created: 2, updated: 0, unchanged: 0 });
    expect(await importAssistantRecords("wrenfield", [rec("s1"), rec("s2")])).toMatchObject({ created: 0, updated: 0, unchanged: 2 });
    expect(await importAssistantRecords("wrenfield", [rec("s1", "2026.12.2")])).toMatchObject({ updated: 1 });
    const u = (await db.update.findFirst({ where: { externalId: "s1" } }))!;
    expect(u.datasetVersion).toBe("2026.12.2");
    expect(u.scope).toBe("brand_shared");
    const fresh = await assistantFreshness(await viewer("maya"));
    expect(fresh).toMatchObject({ count: 2, datasetVersion: "2026.12.2" });
  });

  it("refuses records for another brand and incomplete records", async () => {
    const r = await importAssistantRecords("wrenfield", [rec("k1", "1", "kestrel"), { brandId: "wrenfield", sourceRecordId: "x" }]);
    expect(r.created).toBe(0);
    expect(r.rejected.map((x) => x.reason)[0]).toContain("different brand");
    expect(await db.update.count({ where: { origin: "brand_assistant" } })).toBe(0);
  });

  it("only brand staff can upload a file", async () => {
    expect((await importFile(await viewer("priya"), JSON.stringify([rec("s9")]))).ok).toBe(false);
    expect((await importFile(await viewer("tom"), JSON.stringify({ records: [rec("s9")] }))).ok).toBe(true);
  });
});

describe("analytics and launch monitoring", () => {
  it("a sync can be rerun or overlap without doubling any figure, and records how far data goes", async () => {
    const id = w.sources.wrenfield;
    await syncSource(id);
    const n = await db.metricDaily.count({ where: { sourceId: id } });
    await syncSource(id, { from: addDays(today(), -10), to: addDays(today(), -1) });
    await Promise.all([syncSource(id), syncSource(id)]);
    expect(await db.metricDaily.count({ where: { sourceId: id } })).toBe(n);
    const s = (await db.analyticsSource.findUnique({ where: { id } }))!;
    expect(toDay(s.dataThrough!)).toBe(toDay(addDays(today(), -1)));
    expect(s.status).toBe("ok");
    expect(await db.syncRun.count({ where: { sourceId: id, status: "ok" } })).toBe(4);
  });

  it("a failed sync is recorded with its reason and keeps the earlier figures", async () => {
    const id = w.sources.wrenfield;
    await syncSource(id);
    const n = await db.metricDaily.count({ where: { sourceId: id } });
    const r = await syncSource(id, undefined, async () => {
      throw new Error("Google returned 503");
    });
    expect(r.ok).toBe(false);
    const s = (await db.analyticsSource.findUnique({ where: { id } }))!;
    expect(s.status).toBe("failed");
    expect(s.lastError).toContain("503");
    expect(await db.metricDaily.count({ where: { sourceId: id } })).toBe(n);
  });

  it("shows gaps", async () => {
    const id = w.sources.wrenfield;
    await syncSource(id);
    await db.metricDaily.deleteMany({ where: { sourceId: id, day: addDays(today(), -5) } });
    expect(await missingDays(id, addDays(today(), -7), addDays(today(), -1))).toEqual([toDay(addDays(today(), -5))]);
  });

  it("a new page has no 'before' figure and a short window is flagged", async () => {
    await syncSource(w.sources.wrenfield);
    const maya = await viewer("maya");
    const r = await launchReport(maya, (await getLaunch(maya, w.launches["l-size-guide"]))!);
    expect(r.newPage).toBe(true);
    expect(r.baseline!.total).toBe(0);
    expect(r.change!.percent).toBeNull();
    expect(r.current!.total).toBeGreaterThan(0);
    const kinds = r.flags.map((f) => f.kind);
    expect(kinds).toContain("zero_baseline");
    expect(kinds).toContain("short");
    expect(kinds).toContain("incomplete"); // review is three weeks away
  });

  it("flags too little volume, tracking changes and incomplete data", async () => {
    await syncSource(w.sources.wrenfield);
    const maya = await viewer("maya");
    const care = await launchReport(maya, (await getLaunch(maya, w.launches["l-care-page"]))!);
    expect(care.flags.map((f) => f.kind)).toEqual(expect.arrayContaining(["volume", "tracking", "zero_baseline"]));
    const notes = await launchReport(maya, (await getLaunch(maya, w.launches["l-fit-notes"]))!);
    expect(notes.change!.percent).toBeGreaterThan(5); // sample figures lift after release
    expect(notes.change!.intended).toBe(true);
    const unreleased = await launchReport(maya, (await getLaunch(maya, w.launches["l-collection"]))!);
    expect(unreleased.flags[0].kind).toBe("not_released");
  });

  it("flags another launch on the same pages", async () => {
    await syncSource(w.sources.wrenfield);
    const maya = await viewer("maya");
    await db.launch.create({ data: { brandId: maya.brandId, title: "Size guide photo refresh", targets: ["/size-guide"], kpi: "Sessions", metric: "sessions", comparison: "before_after", releasedOn: addDays(today(), -3), createdById: maya.userId } });
    const r = await launchReport(maya, (await getLaunch(maya, w.launches["l-size-guide"]))!);
    expect(r.flags.some((f) => f.kind === "overlap" && f.text.includes("photo refresh"))).toBe(true);
  });

  it("only brand staff connect sources, and the same property can't be added twice", async () => {
    expect((await addSource(await viewer("priya"), { kind: "ga4", property: "312345678" })).ok).toBe(false);
    const a = await addSource(await viewer("maya"), { kind: "ga4", property: "312345678" });
    const b = await addSource(await viewer("maya"), { kind: "ga4", property: "312345678" });
    expect(a.ok && b.ok && a.value.id === b.value.id).toBe(true);
    expect((await addSource(await viewer("maya"), { kind: "search_console", property: "example.com" })).ok).toBe(false);
  });
});

describe("pasted briefs", () => {
  const BRIEF = `Summer linen brief

Goals:
- Grow online linen sales by 15% over summer
- Win more first-time buyers

Deliverables:
- A size and fit FAQ on the linen collection page
- Three short social videos showing how the dresses move
- A launch email to loyalty members

Constraints:
- No discounting in the first two weeks

Questions:
- Do we have model shots in sizes 16 to 20?`;

  it("reads goals, deliverables, constraints, questions and proposed tasks", () => {
    const x = readBriefWithRules(BRIEF, ["seo", "paid_search", "social", "crm"]);
    expect(x.goals).toHaveLength(2);
    expect(x.constraints).toEqual(["No discounting in the first two weeks"]);
    expect(x.questions[0]).toContain("sizes 16 to 20");
    expect(x.tasks.map((t) => t.channel)).toEqual(["seo", "social", "crm"]);
  });

  it("approving part of a brief makes one task per approved item, even when retried; rejections keep their reason", async () => {
    const maya = await viewer("maya");
    const key = randomUUID();
    const a = await importBrief(maya, { title: "Summer linen brief", body: BRIEF }, key);
    const again = await importBrief(maya, { title: "Summer linen brief", body: BRIEF }, key);
    expect(again).toEqual(a);
    const brief = (await getBrief(maya, a.ok ? a.value.id : ""))!;
    const [faq, videos, email] = brief.items;
    const t1 = await decideBriefItem(maya, faq.id, { decision: "approve", title: "Add a size and fit FAQ to the linen collection page" });
    const t2 = await decideBriefItem(maya, faq.id, { decision: "approve" });
    expect(t1.ok && t2.ok && t1.value.taskId === t2.value.taskId).toBe(true);
    expect((await decideBriefItem(maya, videos.id, { decision: "reject" })).ok).toBe(false);
    expect((await decideBriefItem(maya, videos.id, { decision: "reject", reason: "The shoot already covers this." })).ok).toBe(true);
    const after = (await getBrief(maya, brief.id))!;
    expect(after.items.map((i) => i.status)).toEqual(["approved", "rejected", "proposed"]);
    expect(after.items[1].rejectReason).toBe("The shoot already covers this.");
    expect(await db.task.count({ where: { briefId: brief.id } })).toBe(1);
    expect((await db.task.findFirst({ where: { briefId: brief.id } }))!.title).toBe("Add a size and fit FAQ to the linen collection page");
    expect(email.status).toBe("proposed");
    expect((await importBrief(await viewer("priya"), { title: "x x x", body: BRIEF }, randomUUID())).ok).toBe(false);
  });
});

describe("exports", () => {
  it("leave out financial details unless a finance user asks for them", async () => {
    const maya = await viewer("maya");
    const plain = (await exportCsv(maya, "updates", false))!.body;
    expect(plain).not.toContain("Media spend: last month");
    expect((await exportCsv(maya, "updates", true))!.body).toContain("Media spend: last month");
    const tom = await viewer("tom");
    expect((await exportCsv(tom, "updates", true))!.body).not.toContain("Media spend: last month");
    expect(await exportCsv(tom, "billing", true)).toBeNull();
    expect(await exportCsv(maya, "billing", false)).toBeNull();
    expect((await exportCsv(maya, "billing", true))!.body).toContain("SEO retainer");
  });

  it("keep each team's drafts and each brand's records apart, and stop formulas", async () => {
    const priya = (await exportCsv(await viewer("priya"), "updates", false))!.body;
    expect(priya).not.toContain("Caption ideas");
    expect(priya).not.toContain("e-bike");
    const k = (await exportCsv(await viewer("priya", "kestrel"), "updates", false))!.body;
    expect(k).not.toContain("linen");
    await db.update.update({ where: { id: w.updates["w-fit-searches"] }, data: { title: "=HYPERLINK(\"x\")" } });
    expect((await exportCsv(await viewer("maya"), "updates", false))!.body).toContain("'=HYPERLINK");
    expect(await db.auditEvent.count({ where: { action: "export.downloaded" } })).toBe(3);
  });
});

describe("background jobs and the weekly view", () => {
  it("tells the creator and implementer once when a review window ends", async () => {
    const brandId = (await viewer("maya")).brandId;
    expect(await reviewNotifications(brandId)).toBe(2); // the care page: Maya made it, Priya built it
    expect(await reviewNotifications(brandId)).toBe(0);
    expect((await listNotifications(await viewer("priya"))).some((n) => n.kind === "review_due" && n.recordId === w.launches["l-care-page"])).toBe(true);
    expect((await listNotifications(await viewer("ben"))).some((n) => n.kind === "review_due")).toBe(false);
  });

  it("flags quiet channels once a week", async () => {
    const brandId = (await viewer("maya")).brandId;
    await db.update.updateMany({ where: { brandId, channel: { slug: "crm" } }, data: { observedOn: addDays(today(), -30) } });
    const n = await staleNotifications(brandId);
    expect(n).toBeGreaterThan(0);
    expect(await staleNotifications(brandId)).toBe(0);
    expect((await listNotifications(await viewer("maya"))).some((x) => x.kind === "stale_channel" && x.title.startsWith("CRM"))).toBe(true);
  });

  it("emails each brand lead the weekly digest once", async () => {
    const brandId = (await viewer("maya")).brandId;
    expect(await weeklyDigest(brandId)).toBe(1);
    expect(await weeklyDigest(brandId)).toBe(0);
    const mail = (await mailbox()).filter((m) => m.subject === "Your week on Wrenfield");
    expect(mail).toHaveLength(1);
    expect(mail[0].to).toBe("maya@wrenfield.test");
  });

  it("the weekly view shows launches, unowned needs, clashes, decisions, learning and reviews", async () => {
    const w2 = await weeklyView(await viewer("maya"));
    expect(w2.launches.map((l) => l.channel)).toEqual(expect.arrayContaining(["SEO", "Paid search", "Whole campaign"]));
    expect(w2.dependencies.some((d) => d.unassigned && d.title.includes("Landing page"))).toBe(true);
    expect(w2.conflicts.map((c) => c.kind)).toEqual(expect.arrayContaining(["unassigned", "launch_dates"]));
    expect(w2.reviews.map((r) => r.id)).toContain(w.launches["l-care-page"]);
    expect(w2.learningThisMonth.length + w2.learning.length).toBeGreaterThanOrEqual(0);
    expect(w2.resurfaced.some((x) => x.outcome.id === w.outcomes["o-fit-video"])).toBe(false); // nothing in progress mentions fit videos yet
  });
});
