// Release gate: retry-safe writes. Double clicks and repeated requests create nothing twice.
import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { findViewer } from "@/lib/data/memberships";
import { createUpdate } from "@/lib/data/updates";
import { todayIn, toDay } from "@/lib/dates";
import type { World } from "../prisma/world";
import { freshWorld } from "./helpers";

let w: World;
beforeAll(async () => {
  w = await freshWorld();
});

const input = async () => ({
  channelId: (await db.channel.findFirstOrThrow({ where: { brand: { slug: "wrenfield" }, slug: "crm" } })).id,
  kind: "live",
  scope: "brand_shared",
  title: "Retry test",
  body: "Details",
  observedOn: toDay(todayIn("Australia/Sydney")),
  sourceRef: "Test",
});

describe("posting the same form twice", () => {
  it("a second submit with the same key returns the first update", async () => {
    const tom = (await findViewer(w.people.tom, "wrenfield"))!;
    const key = randomUUID();
    const a = await createUpdate(tom, await input(), key);
    const b = await createUpdate(tom, await input(), key);
    expect(a.ok && b.ok && a.value.id === b.value.id).toBe(true);
    expect(await db.update.count({ where: { externalId: key } })).toBe(1);
  });

  it("ten submits at the same moment make one update and one audit entry", async () => {
    const tom = (await findViewer(w.people.tom, "wrenfield"))!;
    const key = randomUUID();
    const data = await input();
    const results = await Promise.all(Array.from({ length: 10 }, () => createUpdate(tom, data, key)));
    const ids = new Set(results.map((r) => (r.ok ? r.value.id : "failed")));
    expect([...ids]).toHaveLength(1);
    expect(ids.has("failed")).toBe(false);
    expect(await db.update.count({ where: { externalId: key } })).toBe(1);
    const [only] = [...ids];
    expect(await db.auditEvent.count({ where: { action: "update.created", recordId: only } })).toBe(1);
  });

  it("refuses a form with no key, rather than risk a duplicate", async () => {
    const tom = (await findViewer(w.people.tom, "wrenfield"))!;
    expect((await createUpdate(tom, await input(), "")).ok).toBe(false);
  });
});
