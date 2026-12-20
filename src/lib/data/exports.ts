// CSV exports. Every export runs through the same sharing rules as the screens. Financial details
// are left out unless the person has finance access AND ticks "include financial details", and
// every export is recorded in the audit log.
import { feeWhere, planWhere, visibleWhere } from "../access/scope";
import type { Viewer } from "../access/viewer";
import { toDay } from "../dates";
import { db } from "../db";
import { recordAudit } from "./audit";
import { crossChannelUses } from "./launches";
import { addDays, today } from "./shared";
import { monthlyEquivalentCents } from "./billing";

export const EXPORTS = {
  updates: "Updates",
  tasks: "Tasks",
  results: "Launches and results",
  plans: "Channel plans",
  learning: "Who used which finding",
  billing: "Billing (finance only)",
} as const;
export type ExportKind = keyof typeof EXPORTS;

const cell = (x: unknown) => {
  const s = x === null || x === undefined ? "" : x instanceof Date ? toDay(x) : String(x);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // stop spreadsheet formulas
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csv = (header: string[], rows: unknown[][]) => [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

/** Build a CSV, or null when the viewer can't export this at all. */
export async function exportCsv(v: Viewer, kind: ExportKind, includeFinance: boolean): Promise<{ filename: string; body: string } | null> {
  const withFinance = includeFinance && v.finance !== "none";
  let body: string;
  switch (kind) {
    case "updates": {
      const rows = await db.update.findMany({
        where: { AND: [visibleWhere(v), withFinance ? {} : { scope: { not: "finance_restricted" } }] },
        include: { channel: { select: { name: true } }, agency: { select: { name: true } }, owner: { select: { name: true } }, campaign: { select: { name: true } } },
        orderBy: { observedOn: "desc" },
      });
      body = csv(
        ["id", "observed_on", "channel", "kind", "who_can_see", "title", "details", "source", "source_url", "campaign", "audience", "posted_by", "agency", "last_updated"],
        rows.map((u) => [u.id, u.observedOn, u.channel.name, u.kind, u.scope, u.title, u.body, u.sourceRef, u.sourceUrl, u.campaign?.name, u.audience, u.owner.name, u.agency?.name ?? "Brand team", u.updatedAt.toISOString()]),
      );
      break;
    }
    case "tasks": {
      const rows = await db.task.findMany({ where: { brandId: v.brandId }, include: { ownerChannel: { select: { name: true } }, campaign: { select: { name: true } }, launch: { select: { title: true, releasedOn: true } } }, orderBy: { createdAt: "desc" } });
      const people = new Map((await db.user.findMany({ where: { id: { in: rows.flatMap((t) => [t.creatorId, t.assigneeId, t.implementerId]).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
      body = csv(
        ["id", "title", "status", "channel", "campaign", "creator", "assignee", "done_by", "starts_on", "due_on", "completed_on", "launch", "released_on", "review_on", "proposal_id"],
        rows.map((t) => [t.id, t.title, t.status, t.ownerChannel?.name, t.campaign?.name, people.get(t.creatorId), t.assigneeId && people.get(t.assigneeId), t.implementerId && people.get(t.implementerId), t.startsOn, t.dueOn, t.completedOn, t.launch?.title, t.launch?.releasedOn, t.reviewOn, t.proposalId]),
      );
      break;
    }
    case "results": {
      const rows = await db.launch.findMany({ where: { brandId: v.brandId }, include: { outcome: true }, orderBy: { createdAt: "desc" } });
      body = csv(
        ["id", "change", "affects", "kpi", "released_on", "review_on", "result", "evidence", "summary", "caveat", "before", "after", "approved"],
        rows.map((l) => [l.id, l.title, l.targets.join("; "), l.kpi, l.releasedOn, l.reviewOn, l.outcome?.result, l.outcome?.strength, l.outcome?.summary, l.outcome?.caveat, l.outcome?.baseline, l.outcome?.current, l.outcome ? (l.outcome.approved ? "yes" : "no") : ""]),
      );
      break;
    }
    case "plans": {
      const rows = await db.channelPlan.findMany({ where: planWhere(v), include: { channel: { select: { name: true } }, campaign: { select: { name: true } }, agency: { select: { name: true } }, versions: { orderBy: { version: "desc" }, take: 1 } } });
      body = csv(
        ["id", "campaign", "channel", "team", "version", "title", "status", "objective", "audience", "message", "starts_on", "ends_on", "launch_on", "assets", "last_change"],
        rows.map((p) => {
          const c = p.versions[0];
          return [p.id, p.campaign.name, p.channel.name, p.agency?.name ?? "Brand team", p.currentVersion, c?.title, c?.status, c?.objective, c?.audience, c?.message, c?.startsOn, c?.endsOn, c?.launchOn, c?.assets, c?.changeNote];
        }),
      );
      break;
    }
    case "learning": {
      const uses = await crossChannelUses(v, addDays(today(v), -365), today(v));
      body = csv(
        ["used_on", "finding", "finding_channel", "finding_date", "used_by_channel", "what_they_did", "proposal", "result", "caveat"],
        uses.map((u) => [u.usedOn, u.update.title, u.update.channel.name, u.update.observedOn, u.channel.name, u.action, u.proposal?.title, u.outcome?.result, u.outcome?.caveat]),
      );
      break;
    }
    case "billing": {
      const where = feeWhere(v);
      if (!where || !includeFinance) return null;
      const rows = await db.feeSchedule.findMany({ where, include: { agency: { select: { name: true } }, channel: { select: { name: true } }, invoices: true } });
      body = csv(
        ["id", "label", "type", "who_pays", "agency", "channel", "currency", "amount", "how_often", "monthly_equivalent", "planned", "actual", "starts_on", "ends_on", "next_invoice_on", "payment_terms_days", "invoices_drafted", "invoices_paid"],
        rows.map((s) => [s.id, s.label, s.kind, s.payer, s.agency?.name, s.channel?.name, s.currency, (s.amountCents / 100).toFixed(2), s.cadence, (monthlyEquivalentCents(s) / 100).toFixed(2), s.plannedCents === null ? "" : (s.plannedCents / 100).toFixed(2), s.actualCents === null ? "" : (s.actualCents / 100).toFixed(2), s.startsOn, s.endsOn, s.nextInvoiceOn, s.paymentTermsDays, s.invoices.length, s.invoices.filter((i) => i.status === "paid").length]),
      );
      break;
    }
    default:
      return null;
  }
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: "export.downloaded", recordType: "Export", recordId: kind, detail: { includeFinance: withFinance } });
  return { filename: `${v.brandSlug}-${kind}-${toDay(today(v))}.csv`, body };
}
