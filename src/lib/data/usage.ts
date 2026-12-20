// The Claude spend ledger: every call's tokens and cost, per brand and feature.
import type { Viewer } from "../access/viewer";
import type { Usage } from "../ai/claude";
import { db } from "../db";

export async function recordUsage(brandId: string, userId: string | null, feature: string, u: Usage) {
  await db.usageEvent.create({
    data: { brandId, userId, feature, model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, cachedTokens: u.cachedTokens, costMicros: u.costMicros },
  });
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
