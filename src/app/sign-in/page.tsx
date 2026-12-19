import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current";
import { usesDevMail } from "@/lib/env";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="center">
      <div className="card auth-card">
        <div className="wordmark">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" />
          Marketing Brain
        </div>
        <h1>Sign in</h1>
        <p className="lead">Enter your work email and we&apos;ll send you a link. No password needed.</p>
        <SignInForm />
        {usesDevMail() && (
          <p className="small muted" style={{ marginTop: 18 }}>
            Running locally: emails are not sent. Open the <Link href="/dev/mail">local mailbox</Link> to find your link.
          </p>
        )}
      </div>
    </main>
  );
}
