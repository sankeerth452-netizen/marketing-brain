// The AI helpers: the monthly spending limit, the weekly briefing and the drafts. Tests run without
// Claude, so they check the built-in versions and that each one only draws on what the viewer can see.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { briefingRecords, draftOutcome, draftProposal, draftReportSummary, getBriefing } from "@/lib/data/assist";
import { findViewer } from "@/lib/data/memberships";
import { aiMonthlyLimitUsd, claudeAllowed } from "@/lib/data/usage";
import { seedLivedIn } from "../prisma/livedIn";
import { freshWorld } from "./helpers";

beforeAll(async () => {
  await freshWorld();
  await seedLivedIn(db);
}, 120_000);

const viewer = async (email: string, brand = "wrenfield") => {
  const u = await db.user.findUniqueOrThrow({ where: { email } });
  return (await findViewer(u.id, brand))!;
};

const savedKey = process.env.ANTHROPIC_API_KEY;
const savedLimit = process.env.AI_MONTHLY_LIMIT_USD;
afterEach(async () => {
  if (savedKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = savedKey;
  if (savedLimit === undefined) delete process.env.AI_MONTHLY_LIMIT_USD;
  else process.env.AI_MONTHLY_LIMIT_USD = savedLimit;
  await db.usageEvent.deleteMany({ where: { feature: "test_spend" } });
});

describe("the monthly AI limit", () => {
  it("uses Claude only when it's connected and the brand is under this month's limit", async () => {
    const brandId = (await db.brand.findUniqueOrThrow({ where: { slug: "wrenfield" } })).id;
    delete process.env.ANTHROPIC_API_KEY;
    expect(await claudeAllowed(brandId)).toBe(false);

    process.env.ANTHROPIC_API_KEY = "test-key-not-used";
    process.env.AI_MONTHLY_LIMIT_USD = "1";
    expect(aiMonthlyLimitUsd()).toBe(1);
    expect(await claudeAllowed(brandId)).toBe(true);

    await db.usageEvent.create({ data: { brandId, userId: null, feature: "test_spend", model: "test", inputTokens: 0, outputTokens: 0, cachedTokens: 0, costMicros: 1_200_000 } });
    expect(await claudeAllowed(brandId)).toBe(false);
    // Another brand's spend doesn't count against this one.
    const kestrel = (await db.brand.findUniqueOrThrow({ where: { slug: "kestrel" } })).id;
    expect(await claudeAllowed(kestrel)).toBe(true);
  });

  it("falls back to the default limit when the setting is missing or nonsense", () => {
    process.env.AI_MONTHLY_LIMIT_USD = "lots";
    expect(aiMonthlyLimitUsd()).toBe(25);
  });
});

describe("the weekly briefing", () => {
  it("is put together from the records, with every link inside the brand", async () => {
    const maya = await viewer("maya@wrenfield.test");
    const b = await getBriefing(maya);
    expect(b.provider).toBe("builtin");
    expect(b.headline.length).toBeGreaterThan(10);
    expect(b.points.length).toBeGreaterThan(1);
    for (const l of [...b.points, ...b.next].flatMap((p) => p.links)) expect(l.href.startsWith("/b/wrenfield/")).toBe(true);
  });

  it("only draws on what the reader can see: no other agency's drafts, no finance without access", async () => {
    const lines = async (email: string) => (await briefingRecords(await viewer(email))).refs.map((r) => r.line).join("\n");
    const brand = await lines("tom@wrenfield.test");
    expect(brand).not.toContain("Draft: launch-week bid plan");
    expect(brand).not.toContain("Draft: linen care guide refresh");
    const loop = await lines("sam@loopsocial.test");
    expect(loop).not.toContain("Draft: launch-week bid plan");
    expect(loop).not.toContain("Draft: linen care guide refresh");
    const brightline = await lines("ben@brightline.test");
    expect(brightline).toContain("Draft: launch-week bid plan");
    expect(brightline).not.toContain("Draft: linen care guide refresh");
  });
});

describe("drafts", () => {
  it("drafts a launch's result from its figures, and nothing for another brand's launch", async () => {
    const maya = await viewer("maya@wrenfield.test");
    const launch = await db.launch.findFirstOrThrow({ where: { brand: { slug: "wrenfield" }, title: "Size guide link on every dress page" } });
    const r = await draftOutcome(maya, launch.id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(["gain", "decline", "flat", "inconclusive"]).toContain(r.value.fields.result);
    expect(["strong", "moderate", "weak"]).toContain(r.value.fields.strength);
    expect(r.value.fields.summary.length).toBeGreaterThan(20);
    expect(r.value.provider).toBe("builtin");

    const jon = await viewer("jon@kestrel.test", "kestrel");
    const other = await draftOutcome(jon, launch.id);
    expect(other.ok).toBe(false);
  });

  it("drafts a proposal only from findings the person can see", async () => {
    const tom = await viewer("tom@wrenfield.test");
    const seen = await db.update.findFirstOrThrow({ where: { brand: { slug: "wrenfield" }, scope: "brand_shared", response: { not: null } } });
    const ok = await draftProposal(tom, { sourceIds: [seen.id] });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.fields.title.length).toBeGreaterThan(5);
      expect(ok.value.fields.rationale).toContain(seen.title);
    }
    const finance = await db.update.findFirstOrThrow({ where: { title: "Gift reels production invoice" } });
    const privateDraft = await db.update.findFirstOrThrow({ where: { title: "Draft: launch-week bid plan" } });
    expect((await draftProposal(tom, { sourceIds: [finance.id] })).ok).toBe(false);
    expect((await draftProposal(tom, { sourceIds: [privateDraft.id] })).ok).toBe(false);
    expect((await draftProposal(tom, { sourceIds: [] })).ok).toBe(false);
  });

  it("drafts the monthly report summary for the brand team only", async () => {
    const maya = await viewer("maya@wrenfield.test");
    const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1));
    const r = await draftReportSummary(maya, month);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.fields.body.split("\n\n").length).toBe(3);
    const sam = await viewer("sam@loopsocial.test");
    expect((await draftReportSummary(sam, month)).ok).toBe(false);
  });
});
