// Case studies: a first draft of a website article from a campaign's (or the brand's) launches and
// reviewed results, for someone to edit before publishing.
//
// Honesty rules carried over from launch reviews: only results the brand lead approved are used, each
// keeps its caveat, and anything short of strong evidence is called an observed change, not proof.
// Only brand-shared records are used. Fees and spend go in only when someone with billing access ticks
// the box, and that part is shown only to brand staff with billing access and to its author.
import type { CaseStudy, Comparison, EvidenceStrength, OutcomeResult } from "@prisma/client";
import { z } from "zod";
import { can, isBrandStaff, type Viewer } from "../access/viewer";
import { formatDay, formatMonth, monthStart } from "../dates";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { money } from "./billing";
import { channelMonthsBetween, spendTotals } from "./spend";
import { addDays, createOnce, optionalId, parseInput, today, validFormKey } from "./shared";

const METHOD: Record<Comparison, string> = { before_after: "before and after comparison", new_page: "first figures for a new page" };
const RESULT_WORD: Record<OutcomeResult, string> = { gain: "Gain", decline: "Decline", flat: "No clear change", inconclusive: "Inconclusive" };
const caution = (s: EvidenceStrength, r: OutcomeResult) =>
  r === "inconclusive" ? "There wasn't enough evidence to tell either way." : s === "strong" ? "" : "This is an observed change, not proof the work caused it.";

export const SECTIONS = [
  ["challenge", "The challenge"],
  ["approach", "Our approach"],
  ["results", "Results"],
  ["learning", "What we learned"],
] as const;

/** Who may see the fees and spend part of a case study. */
const seesInvestment = (v: Viewer, cs: Pick<CaseStudy, "createdById">) => can(v, "see_finance") && (isBrandStaff(v) || cs.createdById === v.userId);

/** Strip the fees and spend part for anyone not allowed to see it. */
function forViewer<T extends CaseStudy>(v: Viewer, cs: T): T {
  return seesInvestment(v, cs) ? cs : { ...cs, investment: null };
}

export async function listCaseStudies(v: Viewer) {
  const rows = await db.caseStudy.findMany({ where: { brandId: v.brandId }, include: { campaign: { select: { id: true, name: true } } }, orderBy: { updatedAt: "desc" } });
  return rows.map((r) => forViewer(v, r));
}

export async function getCaseStudy(v: Viewer, id: string) {
  const r = await db.caseStudy.findFirst({ where: { id, brandId: v.brandId }, include: { campaign: { select: { id: true, name: true } } } });
  return r ? forViewer(v, r) : null;
}

const draftInput = z.object({
  campaignId: optionalId,
  publicName: z.string().trim().min(2, "Say how the client should be named in public.").max(120),
  includeFinance: z.preprocess((x) => x === "on" || x === "true" || x === true, z.boolean()),
});

/** Build the draft text. Exported for tests. */
export async function buildDraft(v: Viewer, campaignId: string | undefined, publicName: string) {
  const t = today(v);
  const campaign = campaignId ? await db.campaign.findFirst({ where: { id: campaignId, brandId: v.brandId } }) : null;
  const from = campaign ? campaign.startsOn : addDays(t, -365);
  const to = campaign ? campaign.endsOn : t;
  const goal = await db.strategyItem.findFirst({ where: { brandId: v.brandId, kind: "goal", effectiveTo: null }, orderBy: { effectiveFrom: "desc" } });

  const launches = await db.launch.findMany({
    where: campaign ? { brandId: v.brandId, OR: [{ campaignId: campaign.id }, { tasks: { some: { campaignId: campaign.id } } }] } : { brandId: v.brandId, releasedOn: { gte: from, lte: to } },
    include: { outcome: true },
    orderBy: { releasedOn: { sort: "asc", nulls: "last" } },
  });
  const plans = campaign
    ? await db.channelPlan.findMany({ where: { brandId: v.brandId, campaignId: campaign.id, scope: "brand_shared" }, include: { channel: { select: { name: true, sortOrder: true } }, versions: { orderBy: { version: "desc" }, take: 1 } }, orderBy: { channel: { sortOrder: "asc" } } })
    : [];
  const uses = await db.insightUse.findMany({
    where: { brandId: v.brandId, update: { scope: "brand_shared" }, ...(campaign ? { OR: [{ plan: { campaignId: campaign.id } }, { update: { campaignId: campaign.id } }] } : { usedOn: { gte: from, lte: to } }) },
    include: { channel: { select: { name: true } }, update: { select: { title: true, channel: { select: { name: true } } } } },
    orderBy: { usedOn: "asc" },
  });

  const reviewed = launches.filter((l) => l.outcome?.approved);
  const lower = (s: string) => s.replace(/[.!?]$/, "").replace(/^./, (c) => c.toLowerCase());
  const challenge = [campaign?.summary, goal ? `The objective was to ${lower(goal.title)}.` : ""].filter(Boolean).join(" ");
  const approach = [
    ...plans.filter((p) => p.versions[0]).map((p) => `${p.channel.name}: ${p.versions[0].title}.`),
    ...launches.filter((l) => l.releasedOn).map((l) => `${l.title} went live on ${formatDay(l.releasedOn!, t)}.`),
  ].join("\n");
  const results = reviewed
    .map((l) => {
      const o = l.outcome!;
      return [`${l.title} (${METHOD[l.comparison]}): ${RESULT_WORD[o.result]}. ${o.summary}`, o.caveat ? `Worth knowing: ${o.caveat}` : "", caution(o.strength, o.result)].filter(Boolean).join(" ");
    })
    .join("\n");
  const learning = uses.map((u) => `${u.channel.name} used ${u.update.channel.name}'s finding "${u.update.title}": ${u.action}`).join("\n");

  return {
    campaign,
    from,
    to,
    title: campaign ? campaign.name : `Reviewed work for ${publicName}`,
    intro: `Work for ${publicName}.`,
    challenge,
    approach,
    results,
    learning,
    reviewedCount: reviewed.length,
  };
}

/** Fees and spend over the period, for the finance part. Only what the author may see is counted. */
async function investmentText(v: Viewer, from: Date, to: Date) {
  const rows = await channelMonthsBetween(v, from, to);
  if (!rows?.length) return "No channel costs were recorded for this period.";
  const totals = spendTotals(rows);
  const channels = new Set(rows.map((r) => r.channel.name)).size;
  const months = [...new Set(rows.map((r) => r.month.getTime()))].sort((a, b) => a - b);
  const span = months.length === 1 ? formatMonth(new Date(months[0])) : `${formatMonth(new Date(months[0]))} to ${formatMonth(new Date(months.at(-1)!))}`;
  return `Across ${channels} channel${channels === 1 ? "" : "s"} from ${span}: ${money(totals.feeCents)} in agency fees and ${money(totals.actualCents)} in media, ${money(totals.totalCents)} in all.`;
}

/** Draft a case study. Fees and spend are added only by someone with billing access who ticked the box. */
export async function draftCaseStudy(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string; reviewedCount: number }>> {
  if (!can(v, "write_case_study")) return fail("Only the brand team and agency leads can draft case studies.");
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(draftInput, raw);
  if (!p.ok) return fail(p.error);
  if (p.data.campaignId && !(await db.campaign.count({ where: { id: p.data.campaignId, brandId: v.brandId } }))) return fail("Choose one of this brand's campaigns.");
  if (p.data.includeFinance && !can(v, "see_finance")) return fail("Only people with billing access can include fees and spend.");
  const existing = await db.caseStudy.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } });
  if (existing) return ok({ ...existing, reviewedCount: 0 });
  const d = await buildDraft(v, p.data.campaignId, p.data.publicName);
  const investment = p.data.includeFinance ? await investmentText(v, monthStart(d.from), d.to) : null;
  const row = await createOnce(
    () => db.caseStudy.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.caseStudy.create({
        data: {
          brandId: v.brandId,
          campaignId: d.campaign?.id ?? null,
          title: d.title,
          publicName: p.data.publicName,
          intro: d.intro,
          challenge: d.challenge,
          approach: d.approach,
          results: d.results,
          learning: d.learning,
          investment,
          includesFinance: !!investment,
          createdById: v.userId,
          updatedById: v.userId,
          formKey: key,
        },
        select: { id: true },
      }),
  );
  await recordAudit({ brandId: v.brandId, userId: v.userId, action: "case_study.drafted", recordType: "CaseStudy", recordId: row.id, detail: { includesFinance: !!investment } });
  return ok({ ...row, reviewedCount: d.reviewedCount });
}

const text = (max: number) => z.string().trim().max(max, `Keep each part under ${max.toLocaleString("en-AU")} characters.`).default("");
const editInput = z.object({
  title: z.string().trim().min(3, "Add a headline.").max(200),
  intro: text(2000),
  challenge: text(6000),
  approach: text(6000),
  results: text(6000),
  learning: text(6000),
});

/** Edit the copy (its author or the brand team). The fees and spend part is left exactly as it was. */
export async function updateCaseStudy(v: Viewer, id: string, raw: unknown): Promise<Result> {
  const cs = await db.caseStudy.findFirst({ where: { id, brandId: v.brandId } });
  if (!cs) return missing();
  if (!(isBrandStaff(v) || cs.createdById === v.userId)) return fail("Only its author or the brand team can edit this case study.");
  const p = parseInput(editInput, raw);
  if (!p.ok) return fail(p.error);
  await db.caseStudy.update({ where: { id }, data: { ...p.data, updatedById: v.userId } });
  return ok(undefined);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const paras = (s: string) => s.trim().split(/\n+/).filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join("");

/** The article as a standalone web page. Everything is escaped; the fees part only if this viewer may see it. */
export function caseStudyHtml(cs: Pick<CaseStudy, "title" | "intro" | "challenge" | "approach" | "results" | "learning" | "investment">) {
  const sections = SECTIONS.filter(([k]) => cs[k].trim())
    .map(([k, label]) => `<section><h2>${label}</h2>${paras(cs[k])}</section>`)
    .join("");
  const investment = cs.investment ? `<section><h2>Investment</h2>${paras(cs.investment)}</section>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(cs.title)}</title></head><body><article><h1>${esc(cs.title)}</h1>${paras(cs.intro)}${sections}${investment}</article></body></html>`;
}

export const fileName = (title: string) => (title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "case-study") + ".html";
