import type { Metadata } from "next";
import Link from "next/link";
import { SubmitButton } from "@/components/SubmitButton";
import { continueSignIn } from "../actions";

export const metadata: Metadata = { title: "Continue" };

type Props = { searchParams: Promise<{ token?: string; error?: string }> };

export default async function ContinuePage({ searchParams }: Props) {
  const { token, error } = await searchParams;
  return (
    <main className="center">
      <div className="card auth-card">
        <div className="wordmark">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" />
          Marketing Brain
        </div>
        {error || !token ? (
          <>
            <h1>That link has run out</h1>
            <p className="lead">Sign-in links work once and expire after a while. Ask for a new one and use the newest email.</p>
            <Link className="btn wide" href="/sign-in">Get a new link</Link>
          </>
        ) : (
          <>
            <h1>Welcome back</h1>
            <p className="lead">Press continue to sign in on this device.</p>
            <form action={continueSignIn}>
              <input type="hidden" name="token" value={token} />
              <SubmitButton className="btn wide" pendingText="Signing in…">Continue</SubmitButton>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
