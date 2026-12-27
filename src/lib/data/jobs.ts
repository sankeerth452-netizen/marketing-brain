// Background jobs. Two ways to start them: scripts/jobs.ts on a schedule, or the first visit to a brand
// each day (runDueWork), which needs no scheduler and so works on free hosting. JobRun keeps one row per
// brand and day, so the two never do the same day's work twice.
// Every job is safe to rerun: notices are unique per person, kind and record; invoice drafts are
// unique per occurrence; analytics syncs replace the days they cover; imports are keyed by source ID.
import type { Viewer } from "../access/viewer";
import { toDay, todayIn } from "../dates";
import { db } from "../db";
import { sendEmail } from "../email";
import { env } from "../env";
import { syncSource } from "./analytics";
import { pullFeed } from "./brandAssistant";
import { generateInvoiceDrafts } from "./billing";
import { findViewer } from "./memberships";
import { brandUserIds, notify } from "./notifications";
import { channelFreshness } from "./updates";
import { weeklyView } from "./weekly";

/** A read-only stand-in for jobs that need brand settings, never used to show records to anyone. */
async function systemViewer(brandId: string): Promise<Viewer> {
  const b = await db.brand.findUniqueOrThrow({ where: { id: brandId } });
  return { userId: "system", userName: "Marketing Brain", brandId, brandSlug: b.slug, brandName: b.name, brandTimezone: b.timezone, membershipId: "system", role: "brand_member", agencyId: null, agencyName: null, finance: "none", defaultChannelId: null };
}

export const isoWeek = (d: Date) => {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const year = t.getUTCFullYear();
  const week = Math.ceil(((t.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
};

/** When a review window ends, tell the launch's creator and implementer once. */
export async function reviewNotifications(brandId: string, asOf?: Date): Promise<number> {
  const b = await db.brand.findUniqueOrThrow({ where: { id: brandId } });
  const t = asOf ?? todayIn(b.timezone);
  const live = new Set(await brandUserIds(brandId));
  const launches = await db.launch.findMany({ where: { brandId, outcome: null, releasedOn: { not: null }, reviewOn: { lte: t } } });
  const tasks = await db.task.findMany({ where: { brandId, status: "done", reviewOn: { lte: t }, launchId: null } });
  return notify([
    ...launches.flatMap((l) =>
      [l.createdById, l.implementerId].filter((u): u is string => !!u && live.has(u)).map((userId) => ({
        brandId, userId, kind: "review_due", recordType: "Launch", recordId: l.id, title: `Time to review: ${l.title}`, link: `/b/${b.slug}/launches/${l.id}`,
      })),
    ),
    ...tasks.flatMap((k) =>
      [k.creatorId, k.assigneeId, k.implementerId].filter((u): u is string => !!u && live.has(u)).map((userId) => ({
        brandId, userId, kind: "task_review_due", recordType: "Task", recordId: k.id, title: `Time to check how this went: ${k.title}`, link: `/b/${b.slug}/tasks/${k.id}`,
      })),
    ),
  ]);
}

/** Once a week, tell the brand leads and the covering agency leads about channels that have gone quiet. */
export async function staleNotifications(brandId: string, asOf?: Date): Promise<number> {
  const v = await systemViewer(brandId);
  const week = isoWeek(asOf ?? todayIn(v.brandTimezone));
  const quiet = (await channelFreshness(v)).filter((f) => f.state !== "fresh");
  const leads = await brandUserIds(brandId, { brandStaffOnly: true, leadsOnly: true });
  const notices = [];
  for (const f of quiet) {
    const agencies = await db.appointment.findMany({ where: { brandId, channelId: f.channelId }, select: { agencyId: true } });
    const agencyLeads = (await Promise.all(agencies.map((a) => brandUserIds(brandId, { agencyId: a.agencyId, leadsOnly: true })))).flat();
    for (const userId of new Set([...leads, ...agencyLeads])) {
      notices.push({
        brandId, userId, kind: "stale_channel", recordType: "Channel", recordId: `${f.channelId}:${week}`,
        title: f.state === "missing" ? `${f.channelName} hasn't shared an update yet` : `${f.channelName} hasn't shared an update in a while`, link: `/b/${v.brandSlug}/updates?channel=${f.slug}`,
      });
    }
  }
  return notify(notices);
}

/** The weekly email to each brand lead, once per week. */
export async function weeklyDigest(brandId: string, asOf?: Date): Promise<number> {
  const b = await db.brand.findUniqueOrThrow({ where: { id: brandId } });
  const week = isoWeek(asOf ?? todayIn(b.timezone));
  const leads = await db.membership.findMany({ where: { brandId, role: "brand_lead", revokedAt: null, user: { disabledAt: null } }, include: { user: true } });
  let sent = 0;
  for (const m of leads) {
    const first = await notify([{ brandId, userId: m.userId, kind: "weekly_digest", recordType: "Week", recordId: week, title: `Your week on ${b.name}`, link: `/b/${b.slug}/week` }]);
    if (!first) continue;
    const v = await findViewer(m.userId, b.slug);
    if (!v) continue;
    const w = await weeklyView(v);
    const url = `${env().APP_URL}/b/${b.slug}/week`;
    const lines = [
      `Launching in the next two weeks: ${w.launches.length ? w.launches.map((l) => `${l.title} (${l.channel}, ${toDay(l.on)})`).join("; ") : "nothing"}.`,
      `Open needs: ${w.dependencies.length}${w.dependencies.some((d) => d.unassigned) ? `, ${w.dependencies.filter((d) => d.unassigned).length} with no owner` : ""}.`,
      `Clashes to sort out: ${w.conflicts.length}.`,
      `Channels gone quiet: ${w.quiet.length ? w.quiet.map((q) => q.channelName).join(", ") : "none"}.`,
      `Waiting on a decision: ${w.decisions.length}.`,
      `Teams that used another team's finding this week: ${w.learning.length}.`,
      `Results due for review: ${w.reviews.length}.`,
    ];
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
    await sendEmail({
      to: m.user.email,
      subject: `Your week on ${b.name}`,
      text: `Hi ${m.user.name.split(" ")[0]},\n\n${lines.join("\n")}\n\nOpen the weekly view: ${url}\n`,
      html: `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2328;max-width:560px"><p>Hi ${esc(m.user.name.split(" ")[0])},</p><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p><a href="${esc(url)}" style="display:inline-block;background:#1f5f4a;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px">Open the weekly view</a></p></div>`,
    });
    sent++;
  }
  return sent;
}

export type JobReport = Record<string, Record<string, unknown>>;

type BrandRef = { id: string; slug: string; timezone: string };
const brandRef = { id: true, slug: true, timezone: true } as const;
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** One brand's daily work. A step that fails is reported and doesn't stop the others. */
async function dailyWork(b: BrandRef): Promise<Record<string, unknown>> {
  const r: Record<string, unknown> = {};
  const step = async (name: string, run: () => Promise<unknown>) => {
    r[name] = await run().catch((e) => ({ error: errorText(e) }));
  };
  await step("analytics", async () => {
    const sources = await db.analyticsSource.findMany({ where: { brandId: b.id } });
    return Promise.all(sources.map(async (s) => ({ source: s.kind, ...(await syncSource(s.id)) })));
  });
  await step("brandAssistant", () => pullFeed(b.slug));
  await step("reviewNotices", () => reviewNotifications(b.id));
  await step("staleNotices", () => staleNotifications(b.id));
  await step("invoiceDrafts", () => generateInvoiceDrafts(b.id));
  return r;
}
const weeklyWork = async (b: BrandRef) => ({ digests: await weeklyDigest(b.id) });

const mondayOf = (d: Date) => new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000);
/** A run that hasn't finished after this long is taken to have died, and may be started again. */
const STUCK_MS = 15 * 60_000;

/** Do a brand's work for the period unless it's already done (or being done). `force` does it again. */
async function runOnce(b: BrandRef, kind: "daily" | "weekly", force: boolean): Promise<Record<string, unknown> | null> {
  const t = todayIn(b.timezone);
  const where = { brandId_kind_day: { brandId: b.id, kind, day: kind === "daily" ? t : mondayOf(t) } };
  const started = await db.jobRun.createMany({ data: [where.brandId_kind_day], skipDuplicates: true });
  if (!started.count) {
    const again = await db.jobRun.updateMany({ where: { ...where.brandId_kind_day, ...(force ? {} : { finishedAt: null, startedAt: { lt: new Date(Date.now() - STUCK_MS) } }) }, data: { startedAt: new Date(), finishedAt: null } });
    if (!again.count) return null;
  }
  const report = await (kind === "daily" ? dailyWork(b) : weeklyWork(b)).catch((e) => ({ error: errorText(e) }));
  await db.jobRun.update({ where, data: { finishedAt: new Date(), report: JSON.parse(JSON.stringify(report)) } });
  return report;
}

async function runAll(kind: "daily" | "weekly"): Promise<JobReport> {
  const report: JobReport = {};
  for (const b of await db.brand.findMany({ select: brandRef })) report[b.slug] = (await runOnce(b, kind, true)) ?? {};
  return report;
}
/** Everything that runs each night, brand by brand. */
export const runNightly = () => runAll("daily");
export const runWeekly = () => runAll("weekly");

/** The last day each brand was checked by this server, so most visits don't even ask the database. */
const checked = new Map<string, string>();

/** Called after a page of the brand has been sent: do today's and this week's work if nobody has yet. */
export async function runDueWork(brandId: string): Promise<{ daily: boolean; weekly: boolean }> {
  const b = await db.brand.findUniqueOrThrow({ where: { id: brandId }, select: brandRef });
  const day = toDay(todayIn(b.timezone));
  if (checked.get(brandId) === day) return { daily: false, weekly: false };
  checked.set(brandId, day);
  try {
    const daily = await runOnce(b, "daily", false);
    const weekly = await runOnce(b, "weekly", false);
    return { daily: !!daily, weekly: !!weekly };
  } catch (e) {
    checked.delete(brandId); // the database was unreachable, say: let the next visit try again
    throw e;
  }
}

/** Brand staff press "Run now". */
export async function runDailyNow(v: Viewer): Promise<Record<string, unknown>> {
  return (await runOnce({ id: v.brandId, slug: v.brandSlug, timezone: v.brandTimezone }, "daily", true)) ?? {};
}

export const lastDailyRun = (v: Viewer) => db.jobRun.findFirst({ where: { brandId: v.brandId, kind: "daily", finishedAt: { not: null } }, orderBy: { day: "desc" } });
/** For tests: forget which brands were checked today. */
export const forgetChecks = () => checked.clear();
