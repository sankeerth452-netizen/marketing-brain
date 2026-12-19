import { z } from "zod";
import { db } from "../db";
import { linkEmail, sendEmail } from "../email";
import { env } from "../env";
import { rateLimit } from "../rateLimit";
import { issueLoginToken } from "./tokens";

const WINDOW = 15 * 60 * 1000;
export const emailField = z.string().trim().toLowerCase().pipe(z.email());

export const continueUrl = (token: string) => `${env().APP_URL}/sign-in/continue?token=${encodeURIComponent(token)}`;

/**
 * Email a sign-in link if this address belongs to an active account. Says nothing either way,
 * so the sign-in form cannot be used to find out who has an account.
 */
export async function requestSignIn(rawEmail: string, ip: string): Promise<void> {
  const parsed = emailField.safeParse(rawEmail);
  if (!parsed.success) return;
  const email = parsed.data;
  if (!rateLimit(`signin:ip:${ip}`, 20, WINDOW) || !rateLimit(`signin:email:${email}`, 5, WINDOW)) return;

  const user = await db.user.findUnique({ where: { email } });
  if (!user || user.disabledAt) return;

  const token = await issueLoginToken(user.id, "sign_in");
  await sendEmail(
    linkEmail({
      to: email,
      subject: "Your Marketing Brain sign-in link",
      intro: `Hi ${user.name}, here is your link to sign in to Marketing Brain.`,
      button: "Sign in",
      url: continueUrl(token),
      footer: "The link works once and expires in 15 minutes. If you didn't ask for it, you can ignore this email.",
    }),
  );
}
