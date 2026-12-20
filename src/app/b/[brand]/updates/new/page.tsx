import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { viewerFor } from "@/lib/access/page";
import { allowedScopes } from "@/lib/access/viewer";
import { toDay, todayIn } from "@/lib/dates";
import { listCampaigns } from "@/lib/data/campaigns";
import { postableChannels } from "@/lib/data/channels";
import { KINDS, KIND_LABEL } from "@/lib/data/updates";
import { postUpdate } from "../actions";
import { UpdateForm } from "./UpdateForm";

export const metadata: Metadata = { title: "Post an update" };

type Props = { params: Promise<{ brand: string }> };

export default async function NewUpdatePage({ params }: Props) {
  const v = await viewerFor((await params).brand);
  const [channels, campaigns] = await Promise.all([postableChannels(v), listCampaigns(v)]);
  const scopes = allowedScopes(v).map((s) => ({
    value: s,
    label: s === "agency_private" ? `Only ${v.agencyName}` : s === "brand_shared" ? `Everyone on ${v.brandName}` : "Finance only",
    hint:
      s === "agency_private"
        ? "A draft. You can share it with the brand later."
        : s === "brand_shared"
          ? "The brand team and every agency working on the brand."
          : "Only people with finance access.",
  }));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Post an update</h1>
          <p className="sub">A short, dated note of what your channel is seeing, with where it came from.</p>
        </div>
      </div>
      {channels.length === 0 ? (
        <div className="card empty">Your agency isn&apos;t covering a channel on {v.brandName} right now, so there is nowhere to post.</div>
      ) : (
        <div className="card" style={{ maxWidth: 720 }}>
          <UpdateForm
            action={postUpdate.bind(null, v.brandSlug)}
            idempotencyKey={randomUUID()}
            channels={channels}
            kinds={KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))}
            scopes={scopes}
            today={toDay(todayIn(v.brandTimezone))}
            campaigns={campaigns.filter((c) => c.status !== "reviewed").map((c) => ({ id: c.id, name: c.name }))}
          />
        </div>
      )}
    </>
  );
}
