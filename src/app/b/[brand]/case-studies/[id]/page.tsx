import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { Day, Field, PageHead, Pill } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { isBrandStaff } from "@/lib/access/viewer";
import { getCaseStudy, SECTIONS } from "@/lib/data/caseStudies";
import { today as todayOf, dayOf } from "@/lib/data/shared";
import { editAction } from "../actions";

export const metadata: Metadata = { title: "Case study" };

const Paras = ({ text }: { text: string }) => (
  <>
    {text.trim().split(/\n+/).filter(Boolean).map((line, i) => <p key={i}>{line}</p>)}
  </>
);

export default async function CaseStudyPage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const cs = await getCaseStudy(v, id);
  if (!cs) notFound();
  const t = todayOf(v);
  const editor = isBrandStaff(v) || cs.createdById === v.userId;
  const b = `/b/${v.brandSlug}`;

  return (
    <>
      <PageHead title="Case study" back={{ href: `${b}/case-studies`, label: "Case studies" }} sub={<>From {cs.campaign?.name ?? "all reviewed work"} · updated <Day d={dayOf(v, cs.updatedAt)} today={t} /></>}>
        <a className="btn" href={`${b}/case-studies/${cs.id}/download`} download>
          <Download aria-hidden />
          Download the article
        </a>
      </PageHead>

      <p className="callout">A first draft. Check every claim with the teams involved before it is published.{cs.investment ? " This copy includes restricted fees and spend." : ""}</p>

      <article className="story">
        <h2>{cs.title}</h2>
        <div className="lede"><Paras text={cs.intro} /></div>
        {SECTIONS.map(([k, label]) =>
          cs[k].trim() ? (
            <section key={k}>
              <h3>{label}</h3>
              <Paras text={cs[k]} />
            </section>
          ) : k === "results" ? (
            <section key={k}>
              <h3>{label}</h3>
              <p className="muted">No approved results yet. Results appear here once a launch has been reviewed and approved.</p>
            </section>
          ) : null,
        )}
        {cs.investment && (
          <section>
            <h3>Investment <Pill tone="info">Restricted</Pill></h3>
            <Paras text={cs.investment} />
          </section>
        )}
      </article>

      {editor && (
        <details className="card more" style={{ marginTop: 24 }}>
          <summary>Edit the copy</summary>
          <ActionForm action={editAction.bind(null, v.brandSlug, cs.id)} submit="Save">
            <Field label="Headline" name="title"><input id="title" name="title" type="text" required maxLength={200} defaultValue={cs.title} /></Field>
            <Field label="Introduction" name="intro"><textarea id="intro" name="intro" maxLength={2000} defaultValue={cs.intro} /></Field>
            {SECTIONS.map(([k, label]) => (
              <Field key={k} label={label} name={k}><textarea id={k} name={k} maxLength={6000} defaultValue={cs[k]} style={{ minHeight: 120 }} /></Field>
            ))}
          </ActionForm>
        </details>
      )}
    </>
  );
}
