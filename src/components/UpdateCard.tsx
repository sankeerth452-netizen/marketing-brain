import Link from "next/link";
import type { Scope } from "@prisma/client";
import { ago, formatDay } from "@/lib/dates";
import { KIND_LABEL, type UpdateView } from "@/lib/data/updates";
import { Channel } from "./ui";
import { Tip } from "./Tip";

export function ScopeTag({ scope, agencyName }: { scope: Scope; agencyName: string | null }) {
  if (scope === "agency_private") return <Tip text={`A draft: only ${agencyName ?? "your agency"} can see it until they share it.`}><span className="tag private">Only {agencyName ?? "your agency"}</span></Tip>;
  if (scope === "finance_restricted") return <Tip text="Only people with finance access can see this."><span className="tag finance">Finance only</span></Tip>;
  return <Tip text="Everyone working on the brand can see this, agencies included."><span className="tag shared">Shared with the brand</span></Tip>;
}

export function scopeExplainer(scope: Scope, agencyName: string | null, brandName: string) {
  if (scope === "agency_private") return `A draft: only ${agencyName ?? "your agency"} can see it until they share it.`;
  if (scope === "finance_restricted") return "Only people with finance access can see this.";
  return `Everyone working on ${brandName} can see this.`;
}

export function UpdateCard({ u, brandSlug, today }: { u: UpdateView; brandSlug: string; today: Date }) {
  return (
    <Link href={`/b/${brandSlug}/updates/${u.id}`} className="card update">
      <div className="top">
        <Channel name={u.channel.name} slug={u.channel.slug} />
        <span aria-hidden>·</span>
        <span>{KIND_LABEL[u.kind]}</span>
        <span className="spacer" />
        <ScopeTag scope={u.scope} agencyName={u.agency?.name ?? null} />
      </div>
      <h3>{u.title}</h3>
      <p className="excerpt">{u.body}</p>
      <p className="by">
        {u.owner.name}
        {u.agency ? `, ${u.agency.name}` : ""} · seen {formatDay(u.observedOn, today)} ({ago(u.observedOn, today)})
      </p>
    </Link>
  );
}
