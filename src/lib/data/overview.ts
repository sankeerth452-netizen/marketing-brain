// The headline numbers on a brand's overview page. Tasks and launches are shared with everyone on
// the brand; proposals follow the same visibility as the proposals page.
import { proposalWhere } from "../access/scope";
import type { Viewer } from "../access/viewer";
import { monthEnd, monthStart } from "../dates";
import { db } from "../db";
import { today } from "./shared";

export type OverviewStats = {
  openTasks: number;
  lateTasks: number;
  awaitingDecision: number;
  reviewsDue: number;
  /** This month's work: tasks due or finished this month (cancelled ones left out), and how many of them are done. */
  delivery: { done: number; due: number };
};

export async function overviewStats(v: Viewer): Promise<OverviewStats> {
  const t = today(v);
  const from = monthStart(t);
  const to = monthEnd(t);
  const brand = { brandId: v.brandId };
  const [openTasks, lateTasks, awaitingDecision, reviewsDue, due, done] = await Promise.all([
    db.task.count({ where: { ...brand, status: { in: ["todo", "doing"] } } }),
    db.task.count({ where: { ...brand, status: { in: ["todo", "doing"] }, dueOn: { lt: t } } }),
    db.proposal.count({ where: { AND: [proposalWhere(v), { status: "pending" }] } }),
    db.launch.count({ where: { ...brand, releasedOn: { not: null }, reviewOn: { lte: t }, OR: [{ outcome: null }, { outcome: { approved: false } }] } }),
    db.task.count({ where: { ...brand, status: { not: "cancelled" }, OR: [{ dueOn: { gte: from, lte: to } }, { completedOn: { gte: from, lte: to } }] } }),
    db.task.count({ where: { ...brand, status: "done", OR: [{ dueOn: { gte: from, lte: to } }, { completedOn: { gte: from, lte: to } }] } }),
  ]);
  return { openTasks, lateTasks, awaitingDecision, reviewsDue, delivery: { done, due } };
}
