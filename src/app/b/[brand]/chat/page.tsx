import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, PageHead, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { claudeAvailable } from "@/lib/ai/claude";
import { listCampaigns } from "@/lib/data/campaigns";
import { defaultPerspective, listConversations, perspectiveOptions } from "@/lib/data/chat";
import { today as todayOf, dayOf } from "@/lib/data/shared";
import { startChat } from "./actions";
import { AskFields } from "./AskFields";

export const metadata: Metadata = { title: "Brand chat" };

const STARTERS = ["What are the other teams seeing that should change my plan?", "What are we aiming for now?", "What changed across channels this week?", "What worked best this year?", "What are shoppers asking about?"];

export default async function ChatPage({ params, searchParams }: { params: Promise<{ brand: string }>; searchParams: Promise<{ q?: string }> }) {
  const v = await viewerFor((await params).brand);
  const t = todayOf(v);
  const [perspectives, def, campaigns, saved] = await Promise.all([perspectiveOptions(v), defaultPerspective(v), listCampaigns(v), listConversations(v)]);
  const q = (await searchParams).q?.slice(0, 1000);
  const b = `/b/${v.brandSlug}`;
  return (
    <>
      <PageHead title="Brand chat" sub="Ask about what every team is doing. Answers use only records you're allowed to see, cite each one with its date, and keep what was seen apart from ideas to test. Finance records are never used." />
      {!claudeAvailable() && <p className="callout" style={{ marginBottom: 16 }}>Answers are found and written inside this app, so questions never leave it and cost nothing. Connecting Claude adds fuller written advice.</p>}
      <section className="card quick-card">
        <div>
          <h2>Catch up in one click</h2>
          <p className="muted small">A dated summary of what every other channel has shared, from the point of view of {def.id ? def.name : "the whole brand"}.</p>
        </div>
        <ActionForm action={startChat.bind(null, v.brandSlug)} submit="Summarise other channels" pending="Reading the updates…" className="actions" buttonClass="btn">
          <input type="hidden" name="key" value={randomUUID()} />
          <input type="hidden" name="question" value="Summarise what the other channels are seeing and doing right now." />
          <input type="hidden" name="channelId" value={def.id ?? ""} />
        </ActionForm>
      </section>
      <div className="card" style={{ maxWidth: 780 }}>
        <ActionForm action={startChat.bind(null, v.brandSlug)} submit="Ask" pending="Thinking…">
          <input type="hidden" name="key" value={randomUUID()} />
          <AskFields perspectives={perspectives} defaultPerspective={def.id} campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))} question={q} />
        </ActionForm>
        <div className="actions" style={{ marginTop: 14 }}>
          <span className="small muted">Try:</span>
          {STARTERS.map((s) => <Link key={s} className="chip small" href={`${b}/chat?q=${encodeURIComponent(s)}`}>{s}</Link>)}
        </div>
      </div>
      <Section title="Your conversations">
        {saved.length === 0 ? <p className="muted small">None yet. Only you can see your conversations.</p> : (
          <div className="card">
            <ul className="list-plain">
              {saved.map((c) => <li key={c.id}><Link href={`${b}/chat/${c.id}`}>{c.title}</Link><div className="meta-line"><Day d={dayOf(v, c.updatedAt)} today={t} /></div></li>)}
            </ul>
          </div>
        )}
      </Section>
    </>
  );
}
