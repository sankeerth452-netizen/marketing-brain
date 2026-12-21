import type { Metadata } from "next";
import Link from "next/link";
import type { TaskStatus } from "@prisma/client";
import { Day, Empty, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { formatDay } from "@/lib/dates";
import { namesFor, today as todayOf } from "@/lib/data/shared";
import { listTasks, TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { moveTask } from "./actions";
import { type Lane, TaskBoard } from "./Board";
import { statusTone } from "./tone";

export const metadata: Metadata = { title: "Tasks" };

const TABS: { key: string; label: string; status?: TaskStatus[]; mine?: boolean }[] = [
  { key: "board", label: "Board", status: ["todo", "doing", "done"] },
  { key: "open", label: "Open", status: ["todo", "doing"] },
  { key: "mine", label: "Mine", status: ["todo", "doing"], mine: true },
  { key: "done", label: "Done", status: ["done"] },
  { key: "all", label: "All" },
];

export default async function TasksPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ tab?: string; q?: string }> }) {
  const v = await viewerFor((await params).brand);
  const q = await searchParams;
  const tab = TABS.find((x) => x.key === q.tab) ?? TABS[1];
  const t = todayOf(v);
  const tasks = await listTasks(v, { status: tab.status, assigneeId: tab.mine ? v.userId : undefined, q: q.q?.slice(0, 100) });
  const names = await namesFor(v, tasks.flatMap((k) => [k.assigneeId, k.implementerId]));
  const b = `/b/${v.brandSlug}`;
  return (
    <>
      <PageHead title="Tasks" sub="Work across every team, with who asked, who it's assigned to and who did it.">
        <Link className="btn" href={`${b}/tasks/new`}>New task</Link>
      </PageHead>
      <nav className="tabs">
        {TABS.map((x) => <Link key={x.key} href={`${b}/tasks?tab=${x.key}`} aria-current={x.key === tab.key ? "true" : undefined}>{x.label}</Link>)}
      </nav>
      <form method="get" className="actions" style={{ marginBottom: 16 }}>
        <input type="hidden" name="tab" value={tab.key} />
        <input type="search" name="q" defaultValue={q.q} placeholder="Search tasks" aria-label="Search tasks" style={{ width: 280 }} />
        <button className="btn secondary" type="submit">Search</button>
      </form>
      {tab.key === "board" ? (
        <TaskBoard
          move={moveTask.bind(null, v.brandSlug)}
          tasks={tasks
            .filter((k) => k.status !== "cancelled" && (k.status !== "done" || (k.completedOn && +t - +k.completedOn <= 30 * 86_400_000)))
            .map((k) => ({
              id: k.id,
              title: k.title,
              status: k.status as Lane,
              href: `${b}/tasks/${k.id}`,
              campaign: k.campaign?.name ?? null,
              channel: k.ownerChannel ? { name: k.ownerChannel.name, slug: k.ownerChannel.slug } : null,
              assignee: k.assigneeId ? names.get(k.assigneeId) ?? null : null,
              when: k.status === "done" ? `Done ${formatDay(k.completedOn!, t)}` : k.dueOn ? `Due ${formatDay(k.dueOn, t)}` : "No due date",
              late: k.status !== "done" && !!k.dueOn && k.dueOn < t,
            }))}
        />
      ) : tasks.length === 0 ? (
        <Empty>No tasks here.</Empty>
      ) : (
        <table className="list">
          <thead>
            <tr><th style={{ width: "40%" }}>Task</th><th>Status</th><th>Channel</th><th>Assigned to</th><th>Due</th></tr>
          </thead>
          <tbody>
            {tasks.map((k) => (
              <tr key={k.id}>
                <td><Link href={`${b}/tasks/${k.id}`}>{k.title}</Link>{k.campaign && <div className="small muted">{k.campaign.name}</div>}</td>
                <td><Pill tone={statusTone(k.status)}>{TASK_STATUS_LABEL[k.status]}</Pill></td>
                <td>{k.ownerChannel?.name ?? <span className="muted">none</span>}</td>
                <td>{k.assigneeId ? names.get(k.assigneeId) : <span className="muted">nobody yet</span>}</td>
                <td>{k.status === "done" ? <>done <Day d={k.completedOn} today={t} /></> : <Day d={k.dueOn} today={t} />}{k.status !== "done" && k.dueOn && k.dueOn < t && <> <Pill tone="bad">Late</Pill></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
