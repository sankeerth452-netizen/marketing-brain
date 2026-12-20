import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, Field, PageHead, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { isBrandStaff } from "@/lib/access/viewer";
import { claudeAvailable } from "@/lib/ai/claude";
import { listBriefs } from "@/lib/data/briefs";
import { today as todayOf, dayOf } from "@/lib/data/shared";
import { addBrief } from "./actions";

export const metadata: Metadata = { title: "Briefs" };

export default async function BriefsPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  if (!isBrandStaff(v)) notFound();
  const t = todayOf(v);
  const briefs = await listBriefs(v);
  const b = `/b/${v.brandSlug}`;
  return (
    <>
      <PageHead title="Briefs" sub="Paste a brief. The goals, deliverables, constraints and open questions are pulled out, and each piece of work is suggested as a task for you to approve, change or turn down." />
      <div className="card" style={{ maxWidth: 820 }}>
        <ActionForm action={addBrief.bind(null, v.brandSlug)} submit="Read the brief" pending="Reading…">
          <input type="hidden" name="key" value={randomUUID()} />
          <Field label="Brief title" name="title"><input id="title" name="title" type="text" required maxLength={200} /></Field>
          <Field label="The brief" name="body" hint={claudeAvailable() ? "Paste the whole text." : "Paste the whole text. Headings such as Goals, Deliverables and Constraints help it be read accurately."}>
            <textarea id="body" name="body" required maxLength={40000} style={{ minHeight: 220 }} />
          </Field>
        </ActionForm>
      </div>
      <Section title="Imported briefs">
        {briefs.length === 0 ? <p className="muted small">None yet.</p> : (
          <div className="card">
            <ul className="list-plain">
              {briefs.map((x) => {
                const waiting = x.items.filter((i) => i.status === "proposed").length;
                return (
                  <li key={x.id}>
                    <Link href={`${b}/briefs/${x.id}`}>{x.title}</Link>{x.version > 1 && <span className="small muted"> · version {x.version}</span>}
                    <div className="meta-line"><Day d={dayOf(v, x.createdAt)} today={t} /> · {x.items.length} suggested task{x.items.length === 1 ? "" : "s"}{waiting > 0 && ` · ${waiting} waiting for a decision`}</div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Section>
    </>
  );
}
