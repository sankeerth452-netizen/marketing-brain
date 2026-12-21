"use client";
// The task board: drag a card to another column to change its status. The status menu on each card
// does the same from the keyboard. Moves show at once and are undone if the server says no.
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Avatar, Channel, Pill } from "@/components/ui";

export type Lane = "todo" | "doing" | "done";
export type BoardTask = {
  id: string;
  title: string;
  status: Lane;
  href: string;
  campaign: string | null;
  channel: { name: string; slug: string } | null;
  assignee: string | null;
  when: string;
  late: boolean;
};

const LANES: { key: Lane; label: string; note?: string }[] = [
  { key: "todo", label: "To do" },
  { key: "doing", label: "In progress" },
  { key: "done", label: "Done", note: "The last 30 days." },
];
const LABEL: Record<Lane, string> = { todo: "To do", doing: "In progress", done: "Done" };

type Move = (id: string, status: Lane) => Promise<{ error?: string }>;

function CardBody({ t, dragging }: { t: BoardTask; dragging?: boolean }) {
  return (
    <>
      {t.campaign && <p className="eyebrow">{t.campaign}</p>}
      <h3>{dragging ? t.title : <Link href={t.href}>{t.title}</Link>}</h3>
      <p className="meta-line">
        {t.channel && <Channel name={t.channel.name} slug={t.channel.slug} />}
        {t.late && t.status !== "done" && <Pill tone="bad">Late</Pill>}
      </p>
      <div className="task-foot">
        <span className="task-who">{t.assignee ? <><Avatar name={t.assignee} size={22} />{t.assignee}</> : <span className="muted">Nobody yet</span>}</span>
        <span className="small muted">{t.when}</span>
      </div>
    </>
  );
}

function Card({ t, move }: { t: BoardTask; move: (status: Lane) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: t.id, data: { status: t.status } });
  return (
    <article ref={setNodeRef} className={`card task-card${isDragging ? " is-ghost" : ""}`}>
      <button type="button" className="drag-handle" aria-label={`Drag ${t.title}`} {...listeners} {...attributes}>
        <GripVertical aria-hidden />
      </button>
      <CardBody t={t} />
      <label className="sr-only" htmlFor={`status-${t.id}`}>Status for {t.title}</label>
      <select id={`status-${t.id}`} className="move-select" value={t.status} onChange={(e) => move(e.target.value as Lane)}>
        {LANES.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
      </select>
    </article>
  );
}

function Column({ lane, tasks, move }: { lane: (typeof LANES)[number]; tasks: BoardTask[]; move: (id: string, status: Lane) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: lane.key });
  return (
    <section ref={setNodeRef} className={`lane lane-${lane.key}${isOver ? " is-over" : ""}`} aria-label={lane.label}>
      <h2>{lane.label} <span className="count">{tasks.length}</span></h2>
      {lane.note && <p className="small muted">{lane.note}</p>}
      {tasks.map((t) => <Card key={t.id} t={t} move={(s) => move(t.id, s)} />)}
      {tasks.length === 0 && <p className="lane-empty">{isOver ? "Drop it here." : "Nothing here."}</p>}
    </section>
  );
}

export function TaskBoard({ tasks: initial, move }: { tasks: BoardTask[]; move: Move }) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initial);
  const [active, setActive] = useState<BoardTask | null>(null);
  const [, startTransition] = useTransition();
  useEffect(() => setTasks(initial), [initial]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const moveTo = (id: string, status: Lane) => {
    const before = tasks.find((t) => t.id === id);
    if (!before || before.status === status) return;
    setTasks((all) => all.map((t) => (t.id === id ? { ...t, status } : t)));
    startTransition(async () => {
      const r = await move(id, status);
      if (r.error) {
        setTasks((all) => all.map((t) => (t.id === id ? before : t)));
        toast.error(r.error);
        return;
      }
      toast.success(`Moved to ${LABEL[status]}`, { description: before.title });
      router.refresh();
    });
  };

  const onStart = (e: DragStartEvent) => setActive(tasks.find((t) => t.id === e.active.id) ?? null);
  const onEnd = (e: DragEndEvent) => {
    setActive(null);
    if (e.over) moveTo(String(e.active.id), e.over.id as Lane);
  };

  return (
    <DndContext sensors={sensors} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setActive(null)}>
      <div className="board">
        {LANES.map((l) => <Column key={l.key} lane={l} tasks={tasks.filter((t) => t.status === l.key)} move={moveTo} />)}
      </div>
      <DragOverlay dropAnimation={{ duration: 160, easing: "ease-out" }}>
        {active ? <article className="card task-card is-lifted"><CardBody t={active} dragging /></article> : null}
      </DragOverlay>
    </DndContext>
  );
}
