// Release gate: tenant isolation. Every demo person, on every brand, against every record.
// The expected answers come from the written sharing rules (helpers.ts and below), not from the code under test.
import { beforeAll, describe, expect, it } from "vitest";
import type { Viewer } from "@/lib/access/viewer";
import { db } from "@/lib/db";
import { findViewer, listMyBrands } from "@/lib/data/memberships";
import { getUpdate, listUpdates, shareUpdate } from "@/lib/data/updates";
import { BRANDS, PEOPLE, POSTS, type World } from "../prisma/world";
import { expectedAccess, freshWorld } from "./helpers";

type Post = (typeof POSTS)[number];

/** The sharing rules, written out plainly. */
function shouldSee(person: string, brand: string, post: Post): boolean {
  const a = expectedAccess(person, brand);
  if (!a || post.brand !== brand) return false;
  if (post.scope === "brand_shared") return true;
  if (post.scope === "agency_private") return !!a.agency && a.agency === post.agency;
  const finance = a.finance ?? "none";
  if (finance === "none") return false;
  return a.agency ? a.agency === post.agency : true; // agencies only see their own agency's finance records
}

let w: World;
const viewers: { person: string; brand: string; v: Viewer }[] = [];

beforeAll(async () => {
  w = await freshWorld();
  for (const p of PEOPLE) {
    for (const b of BRANDS) {
      const v = await findViewer(w.people[p.key], b.key);
      if (v) viewers.push({ person: p.key, brand: b.key, v });
    }
  }
});

describe("who can open which brand", () => {
  for (const p of PEOPLE) {
    for (const b of BRANDS) {
      const expected = expectedAccess(p.key, b.key);
      it(`${p.name} ${expected ? "can" : "cannot"} open ${b.name}`, async () => {
        const v = await findViewer(w.people[p.key], b.key);
        expect(v !== null).toBe(expected !== null);
        if (v && expected) {
          expect(v.role).toBe(expected.role);
          expect(v.agencyId).toBe(expected.agency ? w.agencies[expected.agency] : null);
        }
      });
    }
  }

  it("an unknown brand address looks the same as a brand you can't open", async () => {
    expect(await findViewer(w.people.maya, "no-such-brand")).toBeNull();
    expect(await findViewer(w.people.maya, "kestrel")).toBeNull();
  });

  it("the brand list shows only brands each person can open", async () => {
    for (const p of PEOPLE) {
      const mine = (await listMyBrands(w.people[p.key])).map((b) => b.slug).sort();
      const expected = BRANDS.filter((b) => expectedAccess(p.key, b.key)).map((b) => b.key).sort();
      expect(mine, p.name).toEqual(expected);
    }
  });
});

describe("every person sees exactly what the sharing rules allow", () => {
  it("lists contain exactly the allowed updates, on every brand", async () => {
    expect(viewers.length).toBeGreaterThan(8);
    for (const { person, brand, v } of viewers) {
      const got = (await listUpdates(v)).map((u) => u.id).sort();
      const want = POSTS.filter((p) => shouldSee(person, brand, p)).map((p) => w.updates[p.key]).sort();
      expect(got, `${person} on ${brand}`).toEqual(want);
    }
  });

  it("direct links: every record opens for exactly the people allowed, and is 'not found' for everyone else", async () => {
    let refused = 0;
    for (const { person, brand, v } of viewers) {
      for (const p of POSTS) {
        const u = await getUpdate(v, w.updates[p.key]);
        expect(u !== null, `${person} on ${brand} opening ${p.key}`).toBe(shouldSee(person, brand, p));
        if (!u) refused++;
      }
    }
    expect(refused).toBeGreaterThan(50);
  });

  it("filtering by channel never brings in other channels or brands", async () => {
    for (const { v } of viewers) {
      for (const u of await listUpdates(v, { channel: "seo" })) {
        expect(u.channel.slug).toBe("seo");
        expect(u.brandId).toBe(v.brandId);
      }
    }
  });

  it("agency drafts: invisible to the brand team and to other agencies", async () => {
    const draft = w.updates["w-caption-draft"]; // Loop Social's private draft on Wrenfield
    for (const { person, brand, v } of viewers) {
      const sees = (await getUpdate(v, draft)) !== null;
      expect(sees, person).toBe(brand === "wrenfield" && (person === "leah" || person === "sam"));
    }
  });

  it("fees: agencies never see another agency's finance records; specialists without finance access see none", async () => {
    const wrenfield = (p: string) => viewers.find((x) => x.person === p && x.brand === "wrenfield")!.v;
    const ids = async (p: string) => (await listUpdates(wrenfield(p))).filter((u) => u.scope === "finance_restricted").map((u) => u.title);
    expect(await ids("priya")).toEqual(["Signal Search retainer for this month"]);
    expect(await ids("ben")).toEqual(["Media spend: last month's invoice and next month's budget"]);
    expect(await ids("leah")).toEqual([]);
    expect(await ids("tom")).toEqual([]);
    expect((await ids("grace")).length).toBe(2);
    expect((await ids("maya")).length).toBe(2);
  });
});

describe("writes are refused for records a person can't see", () => {
  it("nobody can share a draft that isn't their own agency's; the record stays private", async () => {
    let attempts = 0;
    for (const { person, brand, v } of viewers) {
      for (const p of POSTS.filter((x) => x.scope === "agency_private")) {
        const own = brand === p.brand && expectedAccess(person, brand)?.agency === p.agency;
        if (own) continue;
        const r = await shareUpdate(v, w.updates[p.key]);
        expect(r.ok, `${person} on ${brand} sharing ${p.key}`).toBe(false);
        attempts++;
      }
    }
    expect(attempts).toBeGreaterThan(15);
    const still = await db.update.findMany({ where: { id: { in: POSTS.filter((p) => p.scope === "agency_private").map((p) => w.updates[p.key]) } } });
    expect(still.every((u) => u.scope === "agency_private")).toBe(true);
  });

  it("an agency can share its own draft once; repeating it changes nothing", async () => {
    const leah = viewers.find((x) => x.person === "leah" && x.brand === "wrenfield")!.v;
    const maya = viewers.find((x) => x.person === "maya" && x.brand === "wrenfield")!.v;
    const id = w.updates["w-caption-draft"];
    expect(await getUpdate(maya, id)).toBeNull();
    expect((await shareUpdate(leah, id)).ok).toBe(true);
    expect((await shareUpdate(leah, id)).ok).toBe(true);
    expect((await getUpdate(maya, id))?.scope).toBe("brand_shared");
    expect(await db.auditEvent.count({ where: { action: "update.shared", recordId: id } })).toBe(1);
  });
});
