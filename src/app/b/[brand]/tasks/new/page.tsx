import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { PageHead } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { listCampaigns } from "@/lib/data/campaigns";
import { listLaunches } from "@/lib/data/launches";
import { brandChannels, brandPeople } from "@/lib/data/shared";
import { listTasks } from "@/lib/data/tasks";
import { checkSimilarWork, newTask, noteSimilarChoice } from "../actions";
import { TaskForm } from "./TaskForm";

export const metadata: Metadata = { title: "New task" };

export default async function NewTaskPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ campaign?: string; followUp?: string; title?: string }> }) {
  const v = await viewerFor((await params).brand);
  const q = await searchParams;
  const [channels, campaigns, launches, people, tasks] = await Promise.all([brandChannels(v), listCampaigns(v), listLaunches(v), brandPeople(v), listTasks(v, { status: ["todo", "doing"] })]);
  return (
    <>
      <PageHead title="New task" sub="Before you save, check whether the brand has done something like this before." back={{ href: `/b/${v.brandSlug}/tasks`, label: "Tasks" }} />
      <div className="card" style={{ maxWidth: 760 }}>
        <TaskForm
          action={newTask.bind(null, v.brandSlug)}
          check={checkSimilarWork.bind(null, v.brandSlug)}
          note={noteSimilarChoice.bind(null, v.brandSlug)}
          formKey={randomUUID()}
          channels={channels.map((c) => ({ id: c.id, name: c.name }))}
          campaigns={campaigns.filter((c) => c.status !== "reviewed").map((c) => ({ id: c.id, name: c.name }))}
          launches={launches.filter((l) => !l.outcome).map((l) => ({ id: l.id, name: l.title }))}
          people={people.map((p) => ({ id: p.id, name: `${p.name}${p.agencyName ? ` (${p.agencyName})` : ""}` }))}
          tasks={tasks.map((t) => ({ id: t.id, name: t.title }))}
          defaults={{ campaignId: q.campaign, followUpOfId: q.followUp, title: q.title?.slice(0, 200) }}
        />
      </div>
    </>
  );
}
