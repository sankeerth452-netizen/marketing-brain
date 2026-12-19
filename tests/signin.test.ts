// Sign-in links and invitations.
import { beforeEach, describe, expect, it } from "vitest";
import { createSessionToken, verifySession } from "@/lib/auth/session";
import { requestSignIn } from "@/lib/auth/signin";
import { TOKEN_TTL_MS, consumeLoginToken, issueLoginToken } from "@/lib/auth/tokens";
import { db } from "@/lib/db";
import { findViewer } from "@/lib/data/memberships";
import { inviteAndEmail } from "@/lib/invite";
import type { World } from "../prisma/world";
import { freshWorld, mailbox, tokenFromMail } from "./helpers";

let w: World;
beforeEach(async () => {
  w = await freshWorld();
});

describe("sign-in links", () => {
  it("emails a link that signs the person in exactly once", async () => {
    await requestSignIn("  Maya@Tallowood.TEST ", "1.1.1.1");
    const token = await tokenFromMail("maya@tallowood.test");
    const first = await consumeLoginToken(token);
    expect(first?.userId).toBe(w.people.maya);
    expect(await consumeLoginToken(token)).toBeNull();
  });

  it("only a hash of the token is stored", async () => {
    await requestSignIn("maya@tallowood.test", "1.1.1.1");
    const token = await tokenFromMail("maya@tallowood.test");
    expect(await db.loginToken.count({ where: { tokenHash: token } })).toBe(0);
  });

  it("says nothing and sends nothing for unknown or switched-off accounts", async () => {
    await requestSignIn("stranger@nowhere.test", "1.1.1.1");
    await db.user.update({ where: { id: w.people.tom }, data: { disabledAt: new Date() } });
    await requestSignIn("tom@tallowood.test", "1.1.1.1");
    await requestSignIn("not an email", "1.1.1.1");
    expect(await mailbox()).toEqual([]);
  });

  it("expired links don't work", async () => {
    const past = new Date(Date.now() - TOKEN_TTL_MS.sign_in - 1000);
    const token = await issueLoginToken(w.people.maya, "sign_in", past);
    expect(await consumeLoginToken(token)).toBeNull();
  });

  it("five clicks at the same moment sign in once", async () => {
    const token = await issueLoginToken(w.people.maya, "sign_in");
    const results = await Promise.all(Array.from({ length: 5 }, () => consumeLoginToken(token)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("limits how many links one address can ask for", async () => {
    for (let i = 0; i < 8; i++) await requestSignIn("maya@tallowood.test", `10.0.0.${i}`);
    expect((await mailbox()).length).toBe(5);
  });

  it("a garbled or tampered session cookie is ignored", async () => {
    const token = await createSessionToken(w.people.maya, 1);
    expect((await verifySession(token))?.email).toBe("maya@tallowood.test");
    expect(await verifySession(token.slice(0, -3) + "abc")).toBeNull();
    expect(await verifySession("nonsense")).toBeNull();
  });
});

describe("invitations", () => {
  it("the brand lead's invitation emails a link that signs the new person straight in", async () => {
    const maya = (await findViewer(w.people.maya, "tallowood"))!;
    const r = await inviteAndEmail(maya, { email: "kim@signalsearch.test", name: "Kim Lee", role: "agency_member", agencyId: w.agencies.signal });
    expect(r.ok && r.value.emailed).toBe(true);
    const [email] = await mailbox();
    expect(email.subject).toBe("Maya Chen invited you to Tallowood Home on Marketing Brain");
    const session = await consumeLoginToken(await tokenFromMail("kim@signalsearch.test"));
    expect(session).not.toBeNull();
    const kim = await findViewer(session!.userId, "tallowood");
    expect(kim?.role).toBe("agency_member");
    expect(await findViewer(session!.userId, "kestrel")).toBeNull();
    expect(await db.auditEvent.count({ where: { action: "member.invited" } })).toBe(1);
  });
});
