import type { Viewer } from "./access/viewer";
import { continueUrl } from "./auth/signin";
import { issueLoginToken } from "./auth/tokens";
import { inviteMember, type Invited } from "./data/team";
import { linkEmail, sendEmail } from "./email";
import { ok, type Result } from "./result";

/** Invite someone to the viewer's brand and email them a link that signs them straight in. */
export async function inviteAndEmail(v: Viewer, raw: unknown): Promise<Result<Invited & { emailed: boolean }>> {
  const r = await inviteMember(v, raw);
  if (!r.ok) return r;
  const token = await issueLoginToken(r.value.userId, "invite");
  try {
    await sendEmail(
      linkEmail({
        to: r.value.email,
        subject: `${v.userName} invited you to ${v.brandName} on Marketing Brain`,
        intro: `Hi ${r.value.name}, ${v.userName} has given you access to ${v.brandName} on Marketing Brain, the shared workspace for the brand and its agencies.`,
        button: "Accept invitation",
        url: continueUrl(token),
        footer: "The link works once and expires in 7 days. After that, sign in with your email address at any time.",
      }),
    );
    return ok({ ...r.value, emailed: true });
  } catch (e) {
    console.error("Invitation email failed", e);
    return ok({ ...r.value, emailed: false });
  }
}
