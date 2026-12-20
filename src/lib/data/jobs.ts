// Background jobs, run nightly and weekly by scripts/jobs.ts (a Render cron job in production).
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

/** Everything that runs each night, brand by brand. One brand's failure doesn't stop the others. */
export async function runNightly(): Promise<JobReport> {
  const report: JobReport = {};
  for (const b of await db.brand.findMany({ select: { id: true, slug: true } })) {
    const r: Record<string, unknown> = {};
    try {
      const sources = await db.analyticsSource.findMany({ where: { brandId: b.id } });
      r.analytics = await Promise.all(sources.map(async (s) => ({ source: s.kind, ...(await syncSource(s.id)) })));
      r.brandAssistant = await pullFeed(b.slug).catch((e: Error) => ({ error: e.message }));
      r.reviewNotices = await reviewNotifications(b.id);
      r.staleNotices = await staleNotifications(b.id);
      r.invoiceDrafts = await generateInvoiceDrafts(b.id);
    } catch (e) {
      r.error = e instanceof Error ? e.message : String(e);
    }
    report[b.slug] = r;
  }
  return report;
}

export async function runWeekly(): Promise<JobReport> {
  const report: JobReport = {};
  for (const b of await db.brand.findMany({ select: { id: true, slug: true } })) {
    try {
      report[b.slug] = { digests: await weeklyDigest(b.id) };
    } catch (e) {
      report[b.slug] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  return report;
}
