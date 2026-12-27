import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, Field, PageHead, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { listCampaigns } from "@/lib/data/campaigns";
import { getConversation, perspectiveOptions } from "@/lib/data/chat";
import { today as todayOf } from "@/lib/data/shared";
import { followUp, rate, startChat } from "../actions";
import { AskFields } from "../AskFields";
import { Answer } from "./Answer";

export const metadata: Metadata = { title: "Brand chat" };

export default async function ConversationPage({ params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const c = await getConversation(v, id);
  if (!c) notFound();
  const t = todayOf(v);
  const [perspectives, campaigns] = await Promise.all([perspectiveOptions(v), listCampaigns(v)]);
  const campaign = c.campaignId ? campaigns.find((x) => x.id === c.campaignId) : null;
  const lastQuestion = [...c.messages].reverse().find((m) => m.role === "user")?.text;
  const followUps = c.messages.at(-1)?.stored?.followUps?.filter((q) => q !== "What should I do next?") ?? [];
  const others = perspectives.filter((p) => p.id !== c.channelId);
  const b = `/b/${v.brandSlug}`;

  return (
    <>
      <PageHead
        title={c.title}
        sub={<>Answering for {c.channel?.name ?? "the whole brand"}{campaign && <> · {campaign.name}</>}{(c.fromDay || c.toDay) && <> · updates {c.fromDay ? <Day d={c.fromDay} today={t} /> : "from the start"} to {c.toDay ? <Day d={c.toDay} today={t} /> : "today"}</>}</>}
        back={{ href: `${b}/chat`, label: "Brand chat" }}
      />
      <div className="stack">
        {c.messages.map((m, i) =>
          m.role === "user" ? (
            <div key={m.id} className="bubble-q">{m.text}</div>
          ) : (
            <div key={m.id} className="card" id={i === c.messages.length - 1 ? "latest" : undefined}>
              {m.stored ? <Answer stored={m.stored} visible={c.visible} today={t} hidden={m.hidden} brandSlug={v.brandSlug} /> : <p className="muted">{m.text}</p>}
              {m.stored?.answer && (
                <div className="rate">
                  <span className="small muted">{m.helpful === null ? "Did this help?" : "Thanks, noted."}</span>
                  <ActionForm action={rate.bind(null, v.brandSlug, m.id, true)} submit="Yes" pending="…" className="actions" buttonClass={`btn small ${m.helpful === true ? "" : "secondary"}`} />
                  <ActionForm action={rate.bind(null, v.brandSlug, m.id, false)} submit="No" pending="…" className="actions" buttonClass={`btn small ${m.helpful === false ? "" : "secondary"}`} />
                </div>
              )}
            </div>
          ),
        )}
      </div>

      <Section title="Ask a follow-up">
        <div className="card">
          <ActionForm action={followUp.bind(null, v.brandSlug, c.id)} submit="Ask" pending="Thinking…">
            <input type="hidden" name="key" value={randomUUID()} />
            <Field label="Your question" name="question"><textarea id="question" name="question" required maxLength={1000} style={{ minHeight: 70 }} /></Field>
          </ActionForm>
          <div className="quick-asks">
            <span className="small muted">Or ask:</span>
            {followUps.map((q) => (
              <ActionForm key={q} action={followUp.bind(null, v.brandSlug, c.id)} submit={q} pending="Looking…" className="actions" buttonClass="btn secondary">
                <input type="hidden" name="key" value={randomUUID()} />
                <input type="hidden" name="question" value={q} />
              </ActionForm>
            ))}
            <ActionForm action={followUp.bind(null, v.brandSlug, c.id)} submit="Show supporting evidence" pending="Finding the records…" className="actions" buttonClass="btn secondary">
              <input type="hidden" name="key" value={randomUUID()} />
              <input type="hidden" name="question" value="Show the supporting evidence for that." />
            </ActionForm>
            <ActionForm action={followUp.bind(null, v.brandSlug, c.id)} submit="What should I do next?" pending="Thinking…" className="actions" buttonClass="btn secondary">
              <input type="hidden" name="key" value={randomUUID()} />
              <input type="hidden" name="question" value="Given all that, what should I do next for my channel?" />
            </ActionForm>
          </div>
        </div>
      </Section>

      {others.length > 0 && lastQuestion && (
        <Section title="See it from another channel">
          <details className="card more">
            <summary>Ask the same question for a different channel</summary>
            <ActionForm action={startChat.bind(null, v.brandSlug)} submit="Ask" pending="Thinking…">
              <input type="hidden" name="key" value={randomUUID()} />
              <AskFields perspectives={others} defaultPerspective={others[0].id} campaigns={campaigns.map((x) => ({ id: x.id, name: x.name }))} question={lastQuestion} />
            </ActionForm>
          </details>
        </Section>
      )}
      <p className="small muted" style={{ marginTop: 20 }}>Only you can see this conversation. If your access changes, anything that relied on records you can no longer see is hidden. <Link href={`${b}/chat`}>Start a new conversation</Link></p>
    </>
  );
}
