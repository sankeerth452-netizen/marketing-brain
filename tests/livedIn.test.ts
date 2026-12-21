// The demo history (prisma/livedIn.ts): adds once, keeps each brand's records to itself, and keeps
// agency drafts and finance records to the people allowed to see them.
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { findViewer } from "@/lib/data/memberships";
import { listProposals } from "@/lib/data/proposals";
import { listTasks } from "@/lib/data/tasks";
import { listUpdates } from "@/lib/data/updates";
import { seedLivedIn } from "../prisma/livedIn";
import type { World } from "../prisma/world";
import { freshWorld } from "./helpers";

let w: World;
let firstRun = 0;

beforeAll(async () => {
  w = await freshWorld();
  firstRun = await seedLivedIn(db);
}, 120_000);

const viewer = async (email: string, brand: string) => {
  const u = await db.user.findUniqueOrThrow({ where: { email } });
  return (await findViewer(u.id, brand))!;
};

describe("demo history", () => {
  it("adds its records once, and a second run adds nothing", async () => {
    expect(firstRun).toBeGreaterThan(100);
    const before = await db.update.count();
    expect(await seedLivedIn(db)).toBe(0);
    expect(await db.update.count()).toBe(before);
  });

  it("keeps each brand's records to that brand", async () => {
    const jon = await viewer("jon@kestrel.test", "kestrel");
    const titles = (await listUpdates(jon)).map((u) => u.title).join(" | ");
    expect(titles).toContain("Kids' bike");
    expect(titles).not.toContain("Black Friday");
    expect((await listTasks(jon)).some((t) => t.title.includes("gift guide"))).toBe(false);
    expect(await findViewer(w.people.maya, "kestrel")).toBeNull();
  });

  it("keeps agency drafts to that agency", async () => {
    const draft = "Draft: launch-week bid plan";
    const sees = async (email: string) => (await listUpdates(await viewer(email, "wrenfield"))).some((u) => u.title === draft);
    expect(await sees("hana@brightline.test")).toBe(true);
    expect(await sees("ben@brightline.test")).toBe(true);
    expect(await sees("priya@signalsearch.test")).toBe(false);
    expect(await sees("maya@wrenfield.test")).toBe(false);
  });

  it("keeps finance records from people without finance access", async () => {
    const invoice = "Gift reels production invoice";
    const sees = async (email: string) => (await listUpdates(await viewer(email, "wrenfield"))).some((u) => u.title === invoice);
    expect(await sees("maya@wrenfield.test")).toBe(true);
    expect(await sees("tom@wrenfield.test")).toBe(false);
    expect(await sees("marcus@signalsearch.test")).toBe(false);
  });

  it("leaves proposals in every state for the demo", async () => {
    const all = await listProposals(await viewer("maya@wrenfield.test", "wrenfield"));
    const states = new Set(all.map((p) => p.status));
    for (const s of ["pending", "accepted", "amended", "deferred", "dismissed"]) expect(states.has(s as never)).toBe(true);
  });
});
