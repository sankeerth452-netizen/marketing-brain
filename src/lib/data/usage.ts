// The Claude spend ledger: every call's tokens and cost, per brand and feature.
import type { Viewer } from "../access/viewer";
import { claudeAvailable, type Usage } from "../ai/claude";
import { db } from "../db";

export async function recordUsage(brandId: string, userId: string | null, feature: string, u: Usage) {
  await db.usageEvent.create({
    data: { brandId, userId, feature, model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, cachedTokens: u.cachedTokens, costMicros: u.costMicros },
  });
}

/** Each brand's monthly limit for Claude, in US dollars (AI_MONTHLY_LIMIT_USD, default 25). */
export function aiMonthlyLimitUsd(): number {
  const n = Number(process.env.AI_MONTHLY_LIMIT_USD);
  return Number.isFinite(n) && n > 0 ? n : 25;
}

/** What the brand has spent on Claude since the start of this month (UTC), in US dollars. */
export async function aiSpendThisMonthUsd(brandId: string): Promise<number> {
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const r = await db.usageEvent.aggregate({ where: { brandId, createdAt: { gte: since } }, _sum: { costMicros: true } });
  return (r._sum.costMicros ?? 0) / 1_000_000;
}

/** Claude is used only when it's connected and the brand is still under this month's limit. */
export async function claudeAllowed(brandId: string): Promise<boolean> {
  if (!claudeAvailable()) return false;
  return (await aiSpendThisMonthUsd(brandId)) < aiMonthlyLimitUsd();
}

/** Why a feature used plain rules instead of Claude, in the reader's words. */
export function whyNotClaude(): string {
  if (!claudeAvailable()) return "Claude isn't connected, so this was put together with simple rules.";
  return "This month's AI limit has been reached, so this was put together with simple rules.";
}

/** Spend by feature since a date (brand lead only; the page checks). */
export async function usageSummary(v: Viewer, since: Date) {
  const rows = await db.usageEvent.groupBy({
    by: ["feature"],
    where: { brandId: v.brandId, createdAt: { gte: since } },
    _sum: { costMicros: true, inputTokens: true, outputTokens: true },
    _count: true,
  });
  return rows.map((r) => ({ feature: r.feature, calls: r._count, costMicros: r._sum.costMicros ?? 0, inputTokens: r._sum.inputTokens ?? 0, outputTokens: r._sum.outputTokens ?? 0 }));
}
