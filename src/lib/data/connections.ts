// Everything the app can connect to, in one list: what each adds, what it costs, whether it's working,
// and a check that really tries it. Also the pilot scorecard: how useful people find what the AI says.
import { z } from "zod";
import { can, type Viewer } from "../access/viewer";
import { askStructured, claudeAvailable } from "../ai/claude";
import { meaningAvailable } from "../ai/meaning";
import { fetchGa4, fetchSearchConsole, googleAccountEmail } from "../analytics/google";
import { formatDay, toDay } from "../dates";
import { db } from "../db";
import { linkEmail, sendEmail } from "../email";
import { env, isDemoAddress, mailboxOpen, usesDevMail } from "../env";
import { fail, ok, type Result } from "../result";
import { UPLOADED } from "./analytics";
import { quoted } from "./answers";
import { recordAudit } from "./audit";
import { assistantFreshness, checkFeed } from "./brandAssistant";
import { lastDailyRun, runDailyNow } from "./jobs";
import { searchRecords } from "./search";
import { addDays, dayOf, today } from "./shared";
import { aiMonthlyLimitUsd, aiSpendThisMonthUsd, recordUsage } from "./usage";

export const CONNECTIONS = ["built_in", "claude", "ga4", "search_console", "email", "brand_assistant", "daily"] as const;
export type ConnectionId = (typeof CONNECTIONS)[number];
/** working: in use. partial: a free stand-in is doing the job. off: not in use. problem: it was tried and failed. */
export type ConnectionState = "working" | "partial" | "off" | "problem";
export type Connection = {
  id: ConnectionId;
  name: string;
  state: ConnectionState;
  status: string;
  adds: string;
  cost: string;
  /** How to turn it on, when it isn't. */
  steps: string[];
  /** The button's words, or null when there's nothing to try yet. */
  check: string | null;
  link?: { href: string; label: string };
  lastCheck?: { ok: boolean; note: string; at: Date };
};

export async function listConnections(v: Viewer): Promise<Connection[]> {
  const t = today(v);
  const b = `/b/${v.brandSlug}`;
  const [sources, assistant, run, spend, checks] = await Promise.all([
    db.analyticsSource.findMany({ where: { brandId: v.brandId } }),
    assistantFreshness(v),
    lastDailyRun(v),
    aiSpendThisMonthUsd(v.brandId),
    db.auditEvent.findMany({ where: { brandId: v.brandId, action: "connection.checked" }, orderBy: { createdAt: "desc" }, distinct: ["recordId"], select: { recordId: true, detail: true, createdAt: true } }),
  ]);
  const limit = aiMonthlyLimitUsd();
  const google = googleAccountEmail();

  const figures = (kind: "ga4" | "search_console"): Pick<Connection, "state" | "status" | "steps" | "check"> => {
    const live = sources.find((s) => s.kind === kind && s.property !== UPLOADED);
    const file = sources.find((s) => s.kind === kind && s.property === UPLOADED);
    const place = kind === "ga4" ? "Google Analytics, as a Viewer on the property" : "Search Console, as a user on the site";
    const steps = google
      ? [`Give ${google} read access in ${place}.`, "Add the property on the Data sources page.", "Come back and press Check it."]
      : ["Whoever runs this site adds a Google service account to the server settings. It's free.", `Give that account read access in ${place}.`, "Add the property on the Data sources page. Or skip all this and upload an exported file instead."];
    if (live) return { state: live.status === "ok" ? "working" : "problem", status: live.status === "ok" ? live.dataThrough ? `Figures up to ${formatDay(live.dataThrough, t)}.` : "No figures have arrived yet." : `The last refresh didn't work: ${live.lastError ?? "no reason given"}`, steps: [], check: "Check it" };
    if (file) return { state: "partial", status: `Using a file you uploaded, figures up to ${formatDay(file.dataThrough!, t)}.`, steps, check: null };
    return { state: "off", status: sources.some((s) => s.kind === "sample") ? "Made-up sample figures are standing in." : "Nothing is standing in, so launch results have no figures.", steps, check: null };
  };

  const list: Connection[] = [
    {
      id: "built_in",
      name: "Built-in search and answers",
      state: meaningAvailable() ? "working" : "partial",
      status: meaningAvailable() ? "Runs inside this app, so nothing is sent anywhere." : "Matching on words only, because the meaning files are missing from this server.",
      adds: "Finds records by what they mean, not only the exact words. Brand chat, search, suggestions and the similar-work check all use it.",
      cost: "Free",
      steps: [],
      check: "Check it",
    },
    {
      id: "claude",
      name: "Claude",
      state: !claudeAvailable() ? "off" : spend >= limit ? "partial" : "working",
      status: !claudeAvailable() ? "The built-in answers are used instead." : spend >= limit ? `This month's limit of US$${limit.toFixed(0)} is reached, so the built-in answers are used until next month.` : `US$${spend.toFixed(2)} of this month's US$${limit.toFixed(0)} limit used.`,
      adds: "Fuller written advice in Brand chat, and better first drafts of briefings, proposals and reports.",
      cost: `Paid by use, and stops at US$${limit.toFixed(0)} a month for each brand`,
      steps: claudeAvailable() ? [] : ["Create a key on the Claude Console website. This needs a payment method.", "Whoever runs this site adds the key to the server settings.", "Come back and press Check it."],
      check: claudeAvailable() ? "Check it (uses a tiny amount)" : null,
    },
    { id: "ga4", name: "Google Analytics", adds: "Real visits and sales for launch results, in place of sample figures.", cost: "Free", link: { href: `${b}/data#upload`, label: "Upload a file instead" }, ...figures("ga4") },
    { id: "search_console", name: "Google Search Console", adds: "Real clicks and views from Google Search for launch results.", cost: "Free", link: { href: `${b}/data#upload`, label: "Upload a file instead" }, ...figures("search_console") },
    {
      id: "email",
      name: "Email",
      state: env().EMAIL_API_KEY && env().EMAIL_FROM ? "working" : "partial",
      status: env().EMAIL_API_KEY && env().EMAIL_FROM ? "Sign-in links, invitations and the weekly summary are emailed." : "Emails are kept in this site's own mailbox instead of being sent.",
      adds: "Sends sign-in links, invitations and the Monday summary to real inboxes.",
      cost: "The email service (Resend) has a free plan",
      steps: env().EMAIL_API_KEY && env().EMAIL_FROM ? [] : ["Create a free Resend account and confirm the web address you'll send from.", "Whoever runs this site adds the Resend key and the sender address to the server settings.", "Come back and send yourself a test."],
      check: "Send me a test",
      ...(mailboxOpen() ? { link: { href: "/dev/mail", label: "Open the mailbox" } } : {}),
    },
    {
      id: "brand_assistant",
      name: "Brand Assistant",
      state: process.env.BRAND_ASSISTANT_URL ? "working" : assistant.count ? "partial" : "off",
      status: process.env.BRAND_ASSISTANT_URL ? `${assistant.count} signals imported so far.` : assistant.count ? `${assistant.count} signals imported from files. No live feed yet.` : "No signals have been imported yet.",
      adds: "Brings in market signals each day as updates everyone on the brand can use.",
      cost: "Free",
      steps: process.env.BRAND_ASSISTANT_URL ? [] : ["Ask the Brand Assistant team for the feed's address.", "Whoever runs this site adds it to the server settings. Until then, import a file on the Data sources page."],
      check: process.env.BRAND_ASSISTANT_URL ? "Check it" : null,
      link: { href: `${b}/data`, label: "Import a file" },
    },
    {
      id: "daily",
      name: "Daily work",
      state: run ? "working" : "off",
      status: run ? `Last done ${toDay(run.day) === toDay(t) ? "today" : formatDay(run.day, t)}. It runs by itself on the first visit each day.` : "Not run yet. It runs by itself on the first visit each day.",
      adds: "Refreshes figures, reminds people about results to review, flags channels that have gone quiet, drafts invoices that are due, and prepares the Monday summary.",
      cost: "Free",
      steps: [],
      check: "Run it now",
    },
  ];
  for (const c of list) {
    const k = checks.find((x) => x.recordId === c.id);
    if (!k) continue;
    const d = k.detail as { ok: boolean; note: string };
    c.lastCheck = { ok: d.ok, note: d.note, at: dayOf(v, k.createdAt) };
    if (!d.ok && c.state === "working") c.state = "problem";
  }
  return list;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

async function tryIt(v: Viewer, id: ConnectionId): Promise<string> {
  const t = today(v);
  switch (id) {
    case "built_in": {
      const started = performance.now();
      const hits = await searchRecords(v, "what are shoppers asking");
      if (!hits.length) throw new Error("It ran, but found nothing. Add some updates first.");
      return `Working. A test search read every record you can see and answered in ${Math.max(0.01, (performance.now() - started) / 1000).toFixed(2)} seconds. It found: ${quoted(hits[0].title)}`;
    }
    case "claude": {
      if (!claudeAvailable()) throw new Error("There's no Claude key in the server settings yet.");
      const { value, usage } = await askStructured({ system: "You are checking that a connection works. Set ready to true.", prompt: "Are you ready?", schema: z.object({ ready: z.boolean() }), effort: "low", maxTokens: 1000 });
      await recordUsage(v.brandId, v.userId, "connection_check", usage);
      if (!value.ready) throw new Error("Claude answered, but not as expected.");
      return `Working. Claude answered; the check cost US$${(usage.costMicros / 1_000_000).toFixed(4)}.`;
    }
    case "ga4":
    case "search_console": {
      const s = await db.analyticsSource.findFirst({ where: { brandId: v.brandId, kind: id, property: { not: UPLOADED } } });
      if (!s) throw new Error("Add the property on the Data sources page first.");
      const day = toDay(addDays(t, -4));
      const rows = await (id === "ga4" ? fetchGa4 : fetchSearchConsole)(s.property, day, day);
      return rows.length ? `Working. Google returned ${rows.length.toLocaleString("en-AU")} figures for ${formatDay(addDays(t, -4), t)}.` : `Google let us in, but had no figures for ${formatDay(addDays(t, -4), t)}.`;
    }
    case "email": {
      const me = await db.user.findUniqueOrThrow({ where: { id: v.userId }, select: { email: true } });
      await sendEmail(linkEmail({ to: me.email, subject: "Test from Marketing Brain", intro: `This is a test you asked for from ${v.brandName}'s Connections page. If you can read it, email is working.`, button: "Back to Connections", url: `${env().APP_URL}/b/${v.brandSlug}/connections`, footer: "You're getting this because you pressed Send me a test." }));
      return usesDevMail() || isDemoAddress(me.email) ? "Saved to this site's mailbox, as every email is until an email service is connected." : "Sent. Check your inbox.";
    }
    case "brand_assistant":
      return `Working. The feed has ${count(await checkFeed(v.brandSlug), "signal")} for this brand.`;
    case "daily": {
      const r = await runDailyNow(v);
      const failed = Object.entries(r).filter(([, x]) => x && typeof x === "object" && "error" in x).length;
      if (failed) throw new Error(`${count(failed, "part")} of the daily work didn't finish. The rest did.`);
      const n = (k: string) => (typeof r[k] === "number" ? (r[k] as number) : 0);
      return `Done. ${count(n("reviewNotices") + n("staleNotices"), "new reminder")}, and ${count(n("invoiceDrafts"), "invoice draft")}.`;
    }
  }
}

/** Try a connection for real and remember how it went. */
export async function checkConnection(v: Viewer, id: string): Promise<Result<string>> {
  if (!can(v, "manage_data")) return fail("Only the brand team can check connections.");
  const which = CONNECTIONS.find((c) => c === id);
  if (!which) return fail("Choose one of the connections on this page.");
  let result: { ok: boolean; note: string };
  try {
    result = { ok: true, note: await tryIt(v, which) };
  } catch (e) {
    console.error(`Checking ${which} failed`, e);
    result = { ok: false, note: (e instanceof Error ? e.message : "It didn't work.").slice(0, 300) };
  }
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: "connection.checked", recordType: "Connection", recordId: which, detail: result });
  return result.ok ? ok(result.note) : fail(result.note);
}

/**
 * How useful the AI is to the people using it. Counts only: conversations stay private to whoever
 * had them, so nobody's questions are shown here.
 */
export async function aiScorecard(v: Viewer) {
  const [helpful, unhelpful, choices, saved] = await Promise.all([
    db.chatMessage.count({ where: { helpful: true, conversation: { brandId: v.brandId } } }),
    db.chatMessage.count({ where: { helpful: false, conversation: { brandId: v.brandId } } }),
    db.similarityDecision.groupBy({ by: ["choice"], where: { brandId: v.brandId }, _count: true }),
    db.proposal.groupBy({ by: ["status"], where: { brandId: v.brandId, opportunityKey: { not: null }, status: { in: ["accepted", "amended", "deferred", "dismissed"] } }, _count: true }),
  ]);
  const of = (name: string) => choices.find((c) => c.choice === name)?._count ?? 0;
  const dismissed = of("dismissed");
  const used = of("opened") + of("follow_up");
  return {
    answers: { helpful, rated: helpful + unhelpful },
    similar: { used, shown: used + dismissed },
    suggestions: { agreed: saved.filter((s) => s.status === "accepted" || s.status === "amended").reduce((n, s) => n + s._count, 0), decided: saved.reduce((n, s) => n + s._count, 0) },
  };
}
