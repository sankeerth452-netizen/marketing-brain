// Small pure rules: dates and posting choices.
import { describe, expect, it } from "vitest";
import { allowedScopes, can } from "@/lib/access/viewer";
import { ago, parseDay, todayIn } from "@/lib/dates";

describe("dates", () => {
  it("today follows the brand's time zone, not the server's", () => {
    const utcEvening = new Date("2026-03-14T20:00:00Z"); // already the 15th in Sydney
    expect(todayIn("Australia/Sydney", utcEvening).toISOString().slice(0, 10)).toBe("2026-03-15");
    expect(todayIn("UTC", utcEvening).toISOString().slice(0, 10)).toBe("2026-03-14");
  });

  it("only real calendar dates are accepted", () => {
    expect(parseDay("2026-02-28")).not.toBeNull();
    expect(parseDay("2026-02-30")).toBeNull();
    expect(parseDay("14/03/2026")).toBeNull();
  });

  it("reads ages plainly", () => {
    const t = new Date("2026-03-15T00:00:00Z");
    expect(ago(new Date("2026-03-15T00:00:00Z"), t)).toBe("today");
    expect(ago(new Date("2026-03-14T00:00:00Z"), t)).toBe("yesterday");
    expect(ago(new Date("2026-03-10T00:00:00Z"), t)).toBe("5 days ago");
    expect(ago(new Date("2026-03-16T00:00:00Z"), t)).toBe("tomorrow");
    expect(ago(new Date("2026-03-25T00:00:00Z"), t)).toBe("in 10 days");
  });
});

describe("posting choices", () => {
  it("brand staff share with the brand; agencies can also keep drafts; finance needs edit access", () => {
    expect(allowedScopes({ role: "brand_member", finance: "none" })).toEqual(["brand_shared"]);
    expect(allowedScopes({ role: "agency_member", finance: "view" })).toEqual(["agency_private", "brand_shared"]);
    expect(allowedScopes({ role: "brand_lead", finance: "edit" })).toEqual(["brand_shared", "finance_restricted"]);
  });

  it("only brand leads manage the team", () => {
    expect(can({ role: "brand_lead", finance: "none" }, "manage_team")).toBe(true);
    for (const role of ["brand_member", "agency_lead", "agency_member"] as const) expect(can({ role, finance: "edit" }, "manage_team")).toBe(false);
  });
});

describe("demo addresses", () => {
  it("only .test addresses count as demo people", async () => {
    const { isDemoAddress } = await import("@/lib/env");
    expect(isDemoAddress("maya@wrenfield.test")).toBe(true);
    expect(isDemoAddress(" Leah@LoopSocial.TEST ")).toBe(true);
    expect(isDemoAddress("someone@brand.com")).toBe(false);
    expect(isDemoAddress("someone@test.com")).toBe(false);
  });
});
