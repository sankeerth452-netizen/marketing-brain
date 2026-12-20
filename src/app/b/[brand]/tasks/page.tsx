import type { Metadata } from "next";
import Link from "next/link";
import type { TaskStatus } from "@prisma/client";
import { ActionForm } from "@/components/ActionForm";
import { Channel, Day, Empty, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { namesFor, today as todayOf } from "@/lib/data/shared";
import { listTasks, TASK_STATUS_LABEL } from "@/lib/data/tasks";
import { changeTask } from "./actions";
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
        <div className="board">
          {(["todo", "doing", "done"] as const).map((status) => {
            const lane = tasks.filter((k) => k.status === status && (status !== "done" || (k.completedOn && +t - +k.completedOn <= 30 * 86_400_000)));
            return (
              <section key={status} className={`lane lane-${status}`} aria-label={TASK_STATUS_LABEL[status]}>
                <h2>{TASK_STATUS_LABEL[status]} <span className="count">{lane.length}</span></h2>
                {status === "done" && <p className="small muted">The last 30 days.</p>}
                {lane.map((k) => (
                  <article key={k.id} className="card task-card">
                    {k.campaign && <p className="eyebrow">{k.campaign.name}</p>}
                    <h3><Link href={`${b}/tasks/${k.id}`}>{k.title}</Link></h3>
                    <p className="meta-line">
                      {k.ownerChannel && <Channel name={k.ownerChannel.name} slug={k.ownerChannel.slug} />}
                      <span>{k.assigneeId ? names.get(k.assigneeId) : "Nobody yet"}</span>
                    </p>
                    <p className="small muted">
                      {k.status === "done" ? <>Done <Day d={k.completedOn} today={t} /></> : k.dueOn ? <>Due <Day d={k.dueOn} today={t} /></> : "No due date"}
                      {k.status !== "done" && k.dueOn && k.dueOn < t && <> <Pill tone="bad">Late</Pill></>}
                    </p>
                    <ActionForm action={changeTask.bind(null, v.brandSlug, k.id)} submit="Move" pending="Moving…" className="move-form" buttonClass="btn quiet small">
                      <label className="sr-only" htmlFor={`status-${k.id}`}>Status for {k.title}</label>
                      <select id={`status-${k.id}`} name="status" defaultValue={k.status}>
                        {(["todo", "doing", "done"] as const).map((x) => <option key={x} value={x}>{TASK_STATUS_LABEL[x]}</option>)}
                      </select>
                    </ActionForm>
                  </article>
                ))}
                {lane.length === 0 && <p className="lane-empty">Nothing here.</p>}
              </section>
            );
          })}
        </div>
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
