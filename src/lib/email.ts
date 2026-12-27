import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { demoMode, env, isDemoAddress, usesDevMail } from "./env";
import { appRoot } from "./root";

export type Email = { to: string; subject: string; text: string; html: string };
export type SavedEmail = Email & { sentAt: string };

const devMailDir = () => env().DEV_MAIL_DIR ?? path.join(appRoot(), ".dev-mail");

/**
 * Send an email. With no email service set up (local work, tests) it is saved to .dev-mail/
 * and shown at /dev/mail instead. On a demo site, emails to demo addresses (.test) are saved
 * the same way; anything else needs EMAIL_API_KEY.
 */
export async function sendEmail(email: Email): Promise<void> {
  if (usesDevMail() || (demoMode() && isDemoAddress(email.to))) {
    const dir = devMailDir();
    await mkdir(dir, { recursive: true });
    const sentAt = new Date().toISOString();
    const file = `${sentAt.replace(/[:.]/g, "-")}-${Math.random().toString(36).slice(2, 8)}.json`;
    await writeFile(path.join(dir, file), JSON.stringify({ ...email, sentAt } satisfies SavedEmail, null, 2));
    return;
  }
  if (!env().EMAIL_API_KEY || !env().EMAIL_FROM) throw new Error("No email service is set up: only demo addresses can get links on this site.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env().EMAIL_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env().EMAIL_FROM, to: [email.to], subject: email.subject, text: email.text, html: email.html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Email service refused the message (${res.status}): ${(await res.text()).slice(0, 300)}`);
}

/** Locally saved emails, newest first. On a demo site, only those to demo addresses. */
export async function listDevMail(limit = 50): Promise<SavedEmail[]> {
  if (!usesDevMail() && !demoMode()) return [];
  const dir = devMailDir();
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".json")).sort().reverse().slice(0, limit);
  const all = await Promise.all(files.map(async (f) => JSON.parse(await readFile(path.join(dir, f), "utf8")) as SavedEmail));
  return usesDevMail() ? all : all.filter((m) => isDemoAddress(m.to));
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A plain, readable email with one button. */
export function linkEmail(o: { to: string; subject: string; intro: string; button: string; url: string; footer: string }): Email {
  const text = `${o.intro}\n\n${o.button}: ${o.url}\n\n${o.footer}\n`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2328;max-width:520px">
<p>${escapeHtml(o.intro)}</p>
<p><a href="${escapeHtml(o.url)}" style="display:inline-block;background:#1f5f4a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px">${escapeHtml(o.button)}</a></p>
<p style="color:#5b6168;font-size:13px">${escapeHtml(o.footer)}</p>
</div>`;
  return { to: o.to, subject: o.subject, text, html };
}
