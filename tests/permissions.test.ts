// Who may do what: posting rules, team management, and access that ends.
import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { verifySession, createSessionToken } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { findViewer, listMyBrands } from "@/lib/data/memberships";
import { inviteMember, revokeMember } from "@/lib/data/team";
import { createUpdate, getUpdate } from "@/lib/data/updates";
import { todayIn, toDay } from "@/lib/dates";
import type { World } from "../prisma/world";
import { freshWorld } from "./helpers";

let w: World;
beforeEach(async () => {
  w = await freshWorld();
});

const viewer = async (person: string, brand: string) => (await findViewer(w.people[person], brand))!;
const channelId = async (brand: string, slug: string) => (await db.channel.findFirstOrThrow({ where: { brand: { slug: brand }, slug } })).id;
const today = () => toDay(todayIn("Australia/Sydney"));
const post = async (brand: string, channel: string, scope: string, extra: Record<string, string> = {}) => ({
  channelId: await channelId(brand, channel),
  kind: "result",
  scope,
  title: "A test update",
  body: "Details",
  observedOn: today(),
  sourceRef: "Test",
  ...extra,
});

describe("posting updates", () => {
  it("an agency posts on its own channel, privately or shared", async () => {
    const leah = await viewer("leah", "wrenfield");
    for (const scope of ["agency_private", "brand_shared"]) {
      const r = await createUpdate(leah, await post("wrenfield", "social", scope), randomUUID());
      expect(r.ok).toBe(true);
    }
  });

  it("an agency can't post on a channel it doesn't cover", async () => {
    const ben = await viewer("ben", "wrenfield");
    const r = await createUpdate(ben, await post("wrenfield", "seo", "brand_shared"), randomUUID());
    expect(r).toEqual({ ok: false, error: "You can't post on that channel." });
  });

  it("can't post onto another brand's channel", async () => {
    const priya = await viewer("priya", "wrenfield");
    const r = await createUpdate(priya, await post("kestrel", "seo", "brand_shared"), randomUUID());
    expect(r.ok).toBe(false);
  });

  it("brand staff can't make agency drafts", async () => {
    const tom = await viewer("tom", "wrenfield");
    const r = await createUpdate(tom, await post("wrenfield", "crm", "agency_private"), randomUUID());
    expect(r).toEqual({ ok: false, error: "You can't share an update that way." });
  });

  it("only finance editors can post finance records", async () => {
    const priya = await viewer("priya", "wrenfield"); // finance: view
    expect((await createUpdate(priya, await post("wrenfield", "seo", "finance_restricted"), randomUUID())).ok).toBe(false);
    const ava = await viewer("ava", "kestrel"); // finance: edit
    expect((await createUpdate(ava, await post("kestrel", "paid_search", "finance_restricted"), randomUUID())).ok).toBe(true);
  });

  it("the agency comes from the person's access, never from the form", async () => {
    const leah = await viewer("leah", "wrenfield");
    const r = await createUpdate(leah, { ...(await post("wrenfield", "social", "agency_private")), agencyId: w.agencies.signal }, randomUUID());
    expect(r.ok).toBe(true);
    const u = await db.update.findUniqueOrThrow({ where: { id: r.ok ? r.value.id : "" } });
    expect(u.agencyId).toBe(w.agencies.loop);
  });

  it("rejects future dates, bad links and missing fields with a plain message", async () => {
    const tom = await viewer("tom", "wrenfield");
    const bad: Record<string, string>[] = [
      { observedOn: "2999-01-01" },
      { sourceUrl: "javascript:alert(1)" },
      { title: "" },
      { observedOn: "2026-02-30" },
    ];
    for (const extra of bad) {
      const r = await createUpdate(tom, await post("wrenfield", "crm", "brand_shared", extra), randomUUID());
      expect(r.ok, JSON.stringify(extra)).toBe(false);
      if (!r.ok && !r.notFound) expect(r.error.length).toBeGreaterThan(5);
    }
  });
});

describe("team management", () => {
  it("only the brand lead can invite or remove people", async () => {
    const tom = await viewer("tom", "wrenfield");
    const priya = await viewer("priya", "wrenfield");
    const input = { email: "new@person.test", name: "New Person", role: "brand_member" };
    expect(await inviteMember(tom, input)).toEqual({ ok: false, error: "Only the brand lead can invite people." });
    expect((await inviteMember(priya, input)).ok).toBe(false);
    const sam = await db.membership.findFirstOrThrow({ where: { userId: w.people.sam } });
    expect((await revokeMember(tom, sam.id)).ok).toBe(false);
    expect(await db.membership.count({ where: { revokedAt: { not: null } } })).toBe(0);
  });

  it("a brand lead can't invite into an agency the brand hasn't appointed", async () => {
    const jon = await viewer("jon", "kestrel"); // Loop Social's Kestrel appointment has ended
    const r = await inviteMember(jon, { email: "x@loopsocial.test", name: "X", role: "agency_member", agencyId: w.agencies.loop });
    expect(r).toEqual({ ok: false, error: "Choose one of the brand's agencies." });
  });

  it("a brand lead can't remove access on another brand", async () => {
    const maya = await viewer("maya", "wrenfield");
    const ava = await db.membership.findFirstOrThrow({ where: { userId: w.people.ava } });
    expect(await revokeMember(maya, ava.id)).toEqual({ ok: false, notFound: true });
  });

  it("the last brand lead can't be removed", async () => {
    const maya = await viewer("maya", "wrenfield");
    const r = await revokeMember(maya, maya.membershipId);
    expect(r.ok).toBe(false);
  });

  it("inviting creates the person once; inviting again says they already have access", async () => {
    const maya = await viewer("maya", "wrenfield");
    const input = { email: "  Zoe@NewAgency.test ", name: "Zoe", role: "agency_member", agencyId: w.agencies.signal };
    expect((await inviteMember(maya, input)).ok).toBe(true);
    const again = await inviteMember(maya, input);
    expect(again.ok).toBe(false);
    expect(await db.user.count({ where: { email: "zoe@newagency.test" } })).toBe(1);
    const zoe = await findViewer((await db.user.findUniqueOrThrow({ where: { email: "zoe@newagency.test" } })).id, "wrenfield");
    expect(zoe?.agencyId).toBe(w.agencies.signal);
  });
});

describe("access that ends takes effect at once", () => {
  it("removing someone locks them out on their next request", async () => {
    const maya = await viewer("maya", "wrenfield");
    const sam = await viewer("sam", "wrenfield");
    expect(await getUpdate(sam, w.updates["w-caption-draft"])).not.toBeNull();
    expect((await revokeMember(maya, sam.membershipId)).ok).toBe(true);
    expect(await findViewer(w.people.sam, "wrenfield")).toBeNull();
    expect(await listMyBrands(w.people.sam)).toEqual([]);
  });

  it("a removed person can be invited back", async () => {
    const maya = await viewer("maya", "wrenfield");
    const sam = await viewer("sam", "wrenfield");
    await revokeMember(maya, sam.membershipId);
    const r = await inviteMember(maya, { email: "sam@loopsocial.test", name: "Sam Reid", role: "agency_member", agencyId: w.agencies.loop });
    expect(r.ok).toBe(true);
    expect(await findViewer(w.people.sam, "wrenfield")).not.toBeNull();
  });

  it("when an agency's appointment ends, its people lose the brand", async () => {
    const yesterday = new Date(todayIn("Australia/Sydney").getTime() - 86_400_000);
    await db.appointment.updateMany({ where: { agencyId: w.agencies.brightline, brand: { slug: "wrenfield" } }, data: { endsOn: yesterday } });
    expect(await findViewer(w.people.ben, "wrenfield")).toBeNull();
    expect(await findViewer(w.people.ava, "kestrel")).not.toBeNull(); // other brand unaffected
  });

  it("a switched-off account stops working everywhere", async () => {
    const token = await createSessionToken(w.people.priya, 1);
    expect(await verifySession(token)).not.toBeNull();
    await db.user.update({ where: { id: w.people.priya }, data: { disabledAt: new Date() } });
    expect(await verifySession(token)).toBeNull();
    expect(await findViewer(w.people.priya, "wrenfield")).toBeNull();
  });

  it("signing out everywhere ends old sessions", async () => {
    const token = await createSessionToken(w.people.tom, 1);
    await db.user.update({ where: { id: w.people.tom }, data: { sessionVersion: { increment: 1 } } });
    expect(await verifySession(token)).toBeNull();
  });
});
