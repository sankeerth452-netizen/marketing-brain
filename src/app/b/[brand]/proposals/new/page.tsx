import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { DraftButton } from "@/components/DraftButton";
import { PageHead } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { formatDay } from "@/lib/dates";
import { postableChannels } from "@/lib/data/channels";
import { decisionOwners, proposablePlans } from "@/lib/data/proposals";
import { brandChannels, today as todayOf } from "@/lib/data/shared";
import { approvedMessages } from "@/lib/data/strategy";
import { listUpdates } from "@/lib/data/updates";
import { draftProposalAction } from "../../assist-actions";
import { draftProposal } from "../actions";
import { ProposalFields } from "../ProposalFields";

export const metadata: Metadata = { title: "Propose a change" };

type Q = { plan?: string; sources?: string; title?: string; change?: string; brief?: string; rationale?: string; opportunity?: string; receiving?: string; launch?: string; dependency?: string };

export default async function NewProposalPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<Q> }) {
  const v = await viewerFor((await params).brand);
  const q = await searchParams;
  const t = todayOf(v);
  const [plans, channels, mine, owners, messages, updates] = await Promise.all([proposablePlans(v), brandChannels(v), postableChannels(v), decisionOwners(v), approvedMessages(v), listUpdates(v, { limit: 80 })]);
  const shared = updates.filter((u) => u.scope === "brand_shared");
  const clip = (s: string | undefined, n: number) => (s ? s.slice(0, n) : undefined);
  return (
    <>
      <PageHead title="Propose a change" sub="Suggest a change to a plan. It stays a draft for your team until you send it for a decision." back={{ href: `/b/${v.brandSlug}/proposals`, label: "Proposals" }} />
      <div className="card" style={{ maxWidth: 780 }}>
        <ActionForm action={draftProposal.bind(null, v.brandSlug)} submit="Save">
          <input type="hidden" name="key" value={randomUUID()} />
          {mine[0] && <input type="hidden" name="fromChannelId" value={mine[0].id} />}
          {q.opportunity && <input type="hidden" name="opportunityKey" value={q.opportunity.slice(0, 300)} />}
          {q.dependency && <input type="hidden" name="targetDependencyId" value={q.dependency.slice(0, 40)} />}
          <DraftButton action={draftProposalAction.bind(null, v.brandSlug)} hint="Tick the findings it's based on (and the plan, if you know it), then ask for a first draft of the wording." />
          <ProposalFields
            plans={plans.map((p) => ({ id: p.id, label: `${p.campaign.name} · ${p.channel.name}: ${p.versions[0]?.title ?? ""}`, brief: p.versions[0]?.brief ?? "" }))}
            channels={channels}
            owners={owners}
            messages={messages}
            sources={shared.map((u) => ({ id: u.id, title: u.title, channel: u.channel.name, date: formatDay(u.observedOn, t) }))}
            values={{ title: clip(q.title, 160), change: clip(q.change, 5000), newBrief: clip(q.brief, 5000), rationale: clip(q.rationale, 3000), targetPlanId: plans.some((p) => p.id === q.plan) ? q.plan : undefined, sourceIds: (q.sources ?? "").split(",").filter(Boolean), receivingChannelIds: (q.receiving ?? "").split(",").filter(Boolean), newLaunchOn: /^\d{4}-\d{2}-\d{2}$/.test(q.launch ?? "") ? q.launch : undefined }}
          />
          <fieldset className="field">
            <legend>When saved</legend>
            <label className="choice"><input type="radio" name="send" value="yes" defaultChecked /><span>Send it for a decision now<small>The decision owner is told straight away.</small></span></label>
            <label className="choice"><input type="radio" name="send" value="no" /><span>Keep it as a draft<small>Only {v.agencyName ?? "you and the brand team"} can see it until it&apos;s sent.</small></span></label>
          </fieldset>
        </ActionForm>
      </div>
    </>
  );
}
