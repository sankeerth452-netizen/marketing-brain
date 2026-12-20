import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current";
import { demoMode, usesDevMail } from "@/lib/env";
import { AuthFrame } from "@/components/AuthFrame";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <AuthFrame>
        <h1>Sign in</h1>
        <p className="lead">Enter your work email and we&apos;ll send you a link. No password needed.</p>
        <SignInForm />
        {usesDevMail() && (
          <p className="small muted devnote">
            Running locally: emails are not sent. Open the <Link href="/dev/mail">local mailbox</Link> to find your link.
          </p>
        )}
        {demoMode() && (
          <p className="small muted devnote">
            Trying the demo? Sign in as a demo person, for example maya@wrenfield.test (brand lead) or leah@loopsocial.test (social agency), then open the <Link href="/dev/mail">demo mailbox</Link> to find your link.
          </p>
        )}
    </AuthFrame>
  );
}
