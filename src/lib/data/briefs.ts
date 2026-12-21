// Pasted briefs. The brand team pastes a client or campaign brief; it is read into goals,
// deliverables, constraints, open questions and proposed tasks (by Claude when connected, otherwise
// by plain rules over the brief's headings and bullet points). Each proposed task is approved, edited
// or rejected one at a time. An approved item becomes exactly one task, however many times the
// approval is retried; a rejected one is kept with its reason.
import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { can, type Viewer } from "../access/viewer";
import { askStructured, ClaudeDeclined } from "../ai/claude";
import { db } from "../db";
import { fail, missing, ok, type Result } from "../result";
import { recordAudit } from "./audit";
import { createOnce, isUniqueViolation, parseInput, validFormKey } from "./shared";
import { claudeAllowed, recordUsage } from "./usage";

export const ExtractSchema = z.object({
  goals: z.array(z.string()),
  deliverables: z.array(z.string()),
  constraints: z.array(z.string()),
  questions: z.array(z.string()).describe("Open questions the brief leaves unanswered"),
  tasks: z.array(
    z.object({
      title: z.string(),
      rationale: z.string().describe("Which part of the brief this comes from"),
      channel: z.string().describe("Best-fit channel slug from the list given, or empty"),
      dependency: z.string().describe("What must happen first, or empty"),
      kpi: z.string().describe("How success would be measured, or empty"),
      reviewAfterDays: z.number().int(),
    }),
  ),
});
export type Extracted = z.infer<typeof ExtractSchema>;

const SECTION: [keyof Omit<Extracted, "tasks">, RegExp][] = [
  ["goals", /^(goals?|objectives?|aims?|what we want)/i],
  ["deliverables", /^(deliverables?|outputs?|scope|what we need)/i],
  ["constraints", /^(constraints?|mandatories|must|limits?|budget|timing|guardrails)/i],
  ["questions", /^(questions?|open questions|unknowns|to confirm)/i],
];
const CHANNEL_HINTS: [string, RegExp][] = [
  ["seo", /\b(seo|organic|search console|faq|landing page|page copy|collection page|blog)\b/i],
  ["paid_search", /\b(paid search|google ads|ppc|search ads|shopping ads|ad copy|bids?)\b/i],
  ["social", /\b(social|instagram|tiktok|facebook|creator|influencer|shoot|reel|video)\b/i],
  ["crm", /\b(email|crm|newsletter|loyalty|sms|edm)\b/i],
];

/** Plain-rules reading of a brief, used when Claude isn't connected. */
export function readBriefWithRules(body: string, channels: string[]): Extracted {
  const out: Extracted = { goals: [], deliverables: [], constraints: [], questions: [], tasks: [] };
  let section: keyof Omit<Extracted, "tasks"> | null = null;
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const heading = line.replace(/^#+\s*/, "").replace(/:$/, "");
    const match = SECTION.find(([, re]) => re.test(heading) && heading.length < 40);
    if (match && (/^#/.test(line) || /:$/.test(line) || heading.split(" ").length <= 3)) {
      section = match[0];
      continue;
    }
    const item = line.replace(/^([-*•]|\d+[.)])\s*/, "").trim();
    if (!item) continue;
    if (section) out[section].push(item);
    else if (/\?$/.test(item)) out.questions.push(item);
  }
  for (const d of out.deliverables) {
    const channel = CHANNEL_HINTS.find(([slug, re]) => channels.includes(slug) && re.test(d))?.[0] ?? "";
    out.tasks.push({ title: d.length > 120 ? `${d.slice(0, 117)}…` : d, rationale: "Listed as a deliverable in the brief.", channel, dependency: "", kpi: "", reviewAfterDays: 28 });
  }
  return out;
}

const briefInput = z.object({
  title: z.string().trim().min(3, "Give the brief a title.").max(200),
  body: z.string().trim().min(40, "Paste the whole brief (at least a few lines).").max(40_000, "That brief is too long; paste up to 40,000 characters."),
  lineageId: z.string().optional(),
});

/** Read a pasted brief into proposed work. A repeated submit returns the first reading. */
export async function importBrief(v: Viewer, raw: unknown, key: string): Promise<Result<{ id: string }>> {
  if (!can(v, "import_brief")) return fail("Only the brand team can import briefs.");
  if (!validFormKey(key)) return fail("Please refresh the page and try again.");
  const p = parseInput(briefInput, raw);
  if (!p.ok) return fail(p.error);
  const found = await db.brief.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } });
  if (found) return ok(found);
  const channels = await db.channel.findMany({ where: { brandId: v.brandId }, select: { id: true, slug: true, name: true } });
  let extracted: Extracted;
  let note: string | null = null;
  if (await claudeAllowed(v.brandId)) {
    try {
      const { value, usage } = await askStructured({
        system:
          "You read marketing briefs for a brand's shared workspace. Pull out the goals, deliverables, constraints and open questions exactly as the brief states them, then propose concrete tasks (one per deliverable or clear action), each with the part of the brief it comes from. Use only the brief. Pick a channel only from the list given. Plain English, no jargon.",
        prompt: `Channels: ${channels.map((c) => `${c.slug} (${c.name})`).join(", ")}\n\nBrief title: ${p.data.title}\n\n${p.data.body}`,
        schema: ExtractSchema,
        effort: "medium",
      });
      await recordUsage(v.brandId, v.userId, "brief_import", usage);
      extracted = value;
    } catch (e) {
      extracted = readBriefWithRules(p.data.body, channels.map((c) => c.slug));
      note = e instanceof ClaudeDeclined ? "This brief couldn't be read automatically; it was read with simple rules instead." : "Claude was unavailable; the brief was read with simple rules instead.";
    }
  } else extracted = readBriefWithRules(p.data.body, channels.map((c) => c.slug));

  const lineage = p.data.lineageId ? await db.brief.findFirst({ where: { brandId: v.brandId, lineageId: p.data.lineageId }, orderBy: { version: "desc" } }) : null;
  if (p.data.lineageId && !lineage) return missing();
  const channelId = (slug: string) => channels.find((c) => c.slug === slug)?.id ?? null;
  const row = await createOnce(
    () => db.brief.findFirst({ where: { brandId: v.brandId, createdById: v.userId, formKey: key }, select: { id: true } }),
    () =>
      db.$transaction(async (tx) => {
        const b = await tx.brief.create({
          data: {
            brandId: v.brandId,
            lineageId: lineage?.lineageId ?? randomUUID(),
            version: (lineage?.version ?? 0) + 1,
            title: p.data.title,
            body: p.data.body,
            extracted: { goals: extracted.goals, deliverables: extracted.deliverables, constraints: extracted.constraints, questions: extracted.questions, note } as Prisma.InputJsonValue,
            createdById: v.userId,
            formKey: key,
            items: {
              create: extracted.tasks.slice(0, 40).map((t, position) => ({
                position, title: t.title.slice(0, 200), rationale: t.rationale.slice(0, 1000), suggestedChannelId: channelId(t.channel), dependency: t.dependency.slice(0, 500), kpi: t.kpi.slice(0, 200),
                reviewAfterDays: Math.min(Math.max(t.reviewAfterDays || 28, 7), 180),
              })),
            },
          },
          select: { id: true },
        });
        await recordAudit({ brandId: v.brandId, userId: v.userId, action: "brief.imported", recordType: "Brief", recordId: b.id }, tx);
        return b;
      }),
  );
  return ok(row);
}

export async function listBriefs(v: Viewer) {
  return db.brief.findMany({ where: { brandId: v.brandId }, include: { items: { select: { status: true } } }, orderBy: { createdAt: "desc" } });
}

export async function getBrief(v: Viewer, id: string) {
  return db.brief.findFirst({ where: { id, brandId: v.brandId }, include: { items: { orderBy: { position: "asc" }, include: { task: { select: { id: true, title: true, status: true } } } } } });
}

const decisionInput = z.object({
  decision: z.enum(["approve", "reject"]),
  title: z.string().trim().min(3, "Give the task a title.").max(200).optional(),
  channelId: z.preprocess((x) => (x === "" ? undefined : x), z.string().optional()),
  assigneeId: z.preprocess((x) => (x === "" ? undefined : x), z.string().optional()),
  reason: z.string().trim().max(1000).optional(),
});

/** Approve (with edits) or reject one proposed task. Retrying an approval makes no second task. */
export async function decideBriefItem(v: Viewer, itemId: string, raw: unknown): Promise<Result<{ taskId: string | null }>> {
  if (!can(v, "import_brief")) return fail("Only the brand team can approve work from a brief.");
  const item = await db.briefItem.findFirst({ where: { id: itemId, brief: { brandId: v.brandId } }, include: { brief: true, task: { select: { id: true } } } });
  if (!item) return missing();
  const p = parseInput(decisionInput, raw);
  if (!p.ok) return fail(p.error);
  const d = p.data;
  if (item.task) return ok({ taskId: item.task.id });
  if (d.decision === "reject") {
    if (!d.reason || d.reason.length < 3) return fail("Say why this isn't going ahead, so the reason is kept.");
    await db.briefItem.update({ where: { id: itemId }, data: { status: "rejected", decidedById: v.userId, decidedAt: new Date(), rejectReason: d.reason } });
    return ok({ taskId: null });
  }
  const channelId = d.channelId ?? item.suggestedChannelId;
  if (channelId && !(await db.channel.count({ where: { id: channelId, brandId: v.brandId } }))) return fail("Choose a channel.");
  if (d.assigneeId && !(await db.membership.count({ where: { brandId: v.brandId, userId: d.assigneeId, revokedAt: null } }))) return fail("Choose someone on the brand.");
  try {
    const task = await db.$transaction(async (tx) => {
      const t = await tx.task.create({
        data: {
          brandId: v.brandId, title: d.title ?? item.title, detail: [item.rationale, item.dependency && `Depends on: ${item.dependency}`, item.kpi && `Measure: ${item.kpi}`].filter(Boolean).join("\n"),
          ownerChannelId: channelId, creatorId: v.userId, assigneeId: d.assigneeId ?? null, briefId: item.briefId, briefItemId: item.id,
        },
        select: { id: true },
      });
      await tx.briefItem.update({ where: { id: itemId }, data: { status: "approved", decidedById: v.userId, decidedAt: new Date(), title: d.title ?? item.title } });
      return t;
    });
    return ok({ taskId: task.id });
  } catch (e) {
    if (isUniqueViolation(e)) {
      const t = await db.task.findUnique({ where: { briefItemId: itemId }, select: { id: true } });
      if (t) return ok({ taskId: t.id });
    }
    throw e;
  }
}
