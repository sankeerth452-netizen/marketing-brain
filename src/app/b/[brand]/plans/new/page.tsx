import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Field, PageHead } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { toDay } from "@/lib/dates";
import { getCampaign } from "@/lib/data/campaigns";
import { postableChannels } from "@/lib/data/channels";
import { brandPeople } from "@/lib/data/shared";
import { approvedMessages } from "@/lib/data/strategy";
import { newPlan } from "../../campaigns/actions";
import { PlanFields } from "../PlanFields";

export const metadata: Metadata = { title: "Add a channel plan" };

type Props = { params: Promise<{ brand: string }>; searchParams: Promise<{ campaign?: string }> };

export default async function NewPlanPage({ params, searchParams }: Props) {
  const v = await viewerFor((await params).brand);
  const c = await getCampaign(v, (await searchParams).campaign ?? "");
  if (!c) notFound();
  const [channels, messages, people] = await Promise.all([postableChannels(v), approvedMessages(v), brandPeople(v)]);
  return (
    <>
      <PageHead title="Add a channel plan" sub={`For ${c.name}.`} back={{ href: `/b/${v.brandSlug}/campaigns/${c.id}`, label: c.name }} />
      <div className="card" style={{ maxWidth: 760 }}>
        <ActionForm action={newPlan.bind(null, v.brandSlug)} submit="Add plan">
          <input type="hidden" name="key" value={randomUUID()} />
          <input type="hidden" name="campaignId" value={c.id} />
          <Field label="Channel" name="channelId">
            <select id="channelId" name="channelId" required defaultValue={channels.length === 1 ? channels[0].id : ""}>
              {channels.length > 1 && <option value="" disabled>Choose…</option>}
              {channels.map((ch) => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
            </select>
          </Field>
          <PlanFields messages={messages} people={people} defaults={{ startsOn: toDay(c.startsOn), endsOn: toDay(c.endsOn), launchOn: c.launchOn ? toDay(c.launchOn) : "" }} />
          {v.agencyId && (
            <fieldset className="field">
              <legend>Who can see it</legend>
              <label className="choice"><input type="radio" name="share" value="yes" defaultChecked /><span>Everyone on {v.brandName}<small>Other teams can plan around it.</small></span></label>
              <label className="choice"><input type="radio" name="share" value="no" /><span>Only {v.agencyName} for now<small>A draft. Share it when it&apos;s ready.</small></span></label>
            </fieldset>
          )}
        </ActionForm>
      </div>
    </>
  );
}
