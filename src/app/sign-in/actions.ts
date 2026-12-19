"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { endSession, startSession } from "@/lib/auth/current";
import { emailField, requestSignIn } from "@/lib/auth/signin";
import { consumeLoginToken } from "@/lib/auth/tokens";
import type { FormState } from "@/lib/forms";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

export async function requestLink(_prev: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "");
  if (!emailField.safeParse(email).success) return { error: "Enter your work email address." };
  try {
    await requestSignIn(email, await clientIp());
  } catch (e) {
    console.error("Sign-in link failed", e);
    return { error: "We couldn't send the email just now. Please try again in a minute." };
  }
  return { done: "If that email has access, a sign-in link is on its way. It works once and expires in 15 minutes." };
}

/** Second step of an emailed link. A button press, not the link itself, signs in: email scanners that open links can't use them up. */
export async function continueSignIn(fd: FormData) {
  const session = await consumeLoginToken(String(fd.get("token") ?? ""));
  if (!session) redirect("/sign-in/continue?error=expired");
  await startSession(session.userId, session.sessionVersion);
  redirect("/");
}

export async function signOut() {
  await endSession();
  redirect("/sign-in");
}
