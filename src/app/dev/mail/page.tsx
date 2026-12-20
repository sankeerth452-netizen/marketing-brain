import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { listDevMail } from "@/lib/email";
import { mailboxOpen, usesDevMail } from "@/lib/env";

export const metadata: Metadata = { title: "Mailbox" };
export const dynamic = "force-dynamic";

/** Local work only: the emails the app would have sent. Gone in production and whenever an email service is set up. */
export default async function DevMailPage() {
  if (!mailboxOpen()) notFound();
  const local = usesDevMail();
  const mail = await listDevMail();
  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>{local ? "Local mailbox" : "Demo mailbox"}</h1>
          <p className="sub">
            {local
              ? "Emails are not sent while running locally. They land here instead, newest first."
              : "Sign-in links for the demo accounts (addresses ending in .test) land here instead of being emailed, newest first. Each link works once and expires in 15 minutes."}
          </p>
        </div>
      </div>
      {mail.length === 0 ? (
        <div className="card empty">No emails yet. Ask for a sign-in link first.</div>
      ) : (
        <div className="stack">
          {mail.map((m) => {
            const link = m.text.match(/https?:\/\/\S+/)?.[0];
            return (
              <div key={m.sentAt + m.to} className="card">
                <p className="small muted">To {m.to} · {new Date(m.sentAt).toLocaleString("en-AU")}</p>
                <h3 style={{ margin: "4px 0 10px" }}>{m.subject}</h3>
                {link && <a className="btn secondary" href={link}>Open the link</a>}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
