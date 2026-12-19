import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { ScopeTag, scopeExplainer } from "@/components/UpdateCard";
import { viewerFor } from "@/lib/access/page";
import { ago, formatDay, todayIn } from "@/lib/dates";
import { KIND_LABEL, getUpdate } from "@/lib/data/updates";
import { shareWithBrand } from "../actions";

export const metadata: Metadata = { title: "Update" };

type Props = { params: Promise<{ brand: string; id: string }> };

const safeHref = (url: string) => /^https?:\/\//i.test(url);

export default async function UpdatePage({ params }: Props) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const u = await getUpdate(v, id);
  if (!u) notFound();
  const today = todayIn(v.brandTimezone);
  const canShare = u.scope === "agency_private" && u.agencyId !== null && u.agencyId === v.agencyId;

  return (
    <article className="record">
      <Link href={`/b/${v.brandSlug}/updates`} className="small">All updates</Link>
      <div className="card" style={{ marginTop: 12 }}>
        <div className="update">
          <div className="top">
            <span>{u.channel.name}</span>
            <span aria-hidden>·</span>
            <span>{KIND_LABEL[u.kind]}</span>
            <span className="spacer" />
            <ScopeTag scope={u.scope} agencyName={u.agency?.name ?? null} />
          </div>
        </div>
        <h1>{u.title}</h1>
        <p className="muted small">{scopeExplainer(u.scope, u.agency?.name ?? null, v.brandName)}</p>
        <p className="body">{u.body}</p>
        <dl>
          <dt>Posted by</dt>
          <dd>{u.owner.name}{u.agency ? `, ${u.agency.name}` : ", brand team"}</dd>
          <dt>Seen on</dt>
          <dd>{formatDay(u.observedOn, today)} ({ago(u.observedOn, today)})</dd>
          <dt>Source</dt>
          <dd>
            {u.sourceRef}
            {u.sourceUrl && safeHref(u.sourceUrl) && (
              <>
                {" · "}
                <a href={u.sourceUrl} target="_blank" rel="noopener noreferrer nofollow">Open source</a>
              </>
            )}
          </dd>
        </dl>
        {canShare && (
          <form action={shareWithBrand.bind(null, v.brandSlug, u.id)} style={{ marginTop: 22 }}>
            <SubmitButton className="btn secondary" pendingText="Sharing…">Share with everyone on {v.brandName}</SubmitButton>
          </form>
        )}
      </div>
    </article>
  );
}
