import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, Empty, Field, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { listCampaigns } from "@/lib/data/campaigns";
import { listCaseStudies } from "@/lib/data/caseStudies";
import { today as todayOf, dayOf } from "@/lib/data/shared";
import { draftAction } from "./actions";

export const metadata: Metadata = { title: "Case studies" };

export default async function CaseStudiesPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const [studies, campaigns] = await Promise.all([listCaseStudies(v), listCampaigns(v)]);
  const writer = can(v, "write_case_study");
  const b = `/b/${v.brandSlug}`;

  return (
    <>
      <PageHead title="Case studies" sub="Turn launches and reviewed results into a first draft of a website article. Only approved results are used, and each keeps its caveats." />

      {writer && (
        <section className="card compose">
          <h2>Draft a case study</h2>
          <ActionForm action={draftAction.bind(null, v.brandSlug)} submit="Draft it" pending="Drafting…">
            <input type="hidden" name="key" value={randomUUID()} />
            <div className="row">
              <Field label="Built from" name="cs-campaign">
                <select id="cs-campaign" name="campaignId" defaultValue="">
                  <option value="">All reviewed work from the past year</option>
                  {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="How to name the client in public" name="cs-name" hint="For example the brand's name, or a description if it can't be named.">
                <input id="cs-name" name="publicName" type="text" required maxLength={120} defaultValue={v.brandName} />
              </Field>
            </div>
            {can(v, "see_finance") && (
              <label className="check">
                <input type="checkbox" name="includeFinance" />
                <span>
                  Include fees and spend
                  <small className="muted"> Restricted figures. Only people with billing access on the brand team will see this part.</small>
                </span>
              </label>
            )}
          </ActionForm>
        </section>
      )}

      <Section title="Drafts">
        {studies.length === 0 ? (
          <Empty>No case studies yet.{writer ? " Draft one above from a campaign or from all reviewed work." : ""}</Empty>
        ) : (
          <div className="grid wide">
            {studies.map((s) => (
              <Link key={s.id} href={`${b}/case-studies/${s.id}`} className="card story-card">
                <p className="eyebrow">{s.campaign?.name ?? "All reviewed work"}</p>
                <h3>{s.title}</h3>
                <p className="excerpt">{s.intro}</p>
                <p className="by">
                  Updated <Day d={dayOf(v, s.updatedAt)} today={t} />
                  {s.investment && <> · <Pill tone="info">Includes fees and spend</Pill></>}
                </p>
              </Link>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
