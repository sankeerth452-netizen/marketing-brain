import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { randomUUID } from "node:crypto";
import { ActionForm } from "@/components/ActionForm";
import { Day, PageHead, Pill, Section } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { can } from "@/lib/access/viewer";
import { listKeys } from "@/lib/data/apiKeys";
import { namesFor, today as todayOf, dayOf } from "@/lib/data/shared";
import { dropKey, makeKey } from "./actions";
import { KeyForm } from "./KeyForm";

export const metadata: Metadata = { title: "Partner access" };

export default async function AccessPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  if (!can(v, "manage_keys")) notFound();
  const t = todayOf(v);
  const keys = await listKeys(v);
  const names = await namesFor(v, keys.map((k) => k.createdById));
  const base = process.env.APP_URL ?? "";
  return (
    <>
      <PageHead title="Partner access" sub={`Keys let ${v.agencyName ?? "a partner"}'s own tools read and post updates without signing in. A key acts as the person who made it, sees only what they can see, and never sees billing.`} />
      <div className="card" style={{ maxWidth: 640 }}>
        <KeyForm action={makeKey.bind(null, v.brandSlug)} formKey={randomUUID()} />
      </div>

      <Section title="Keys">
        <table className="list">
          <thead><tr><th>Name</th><th>Starts with</th><th>Made by</th><th>Last used</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id}>
                <td>{k.name}<div className="small muted">{k.agency?.name ?? "Brand team"}</div></td>
                <td><code>{k.prefix}</code></td>
                <td>{names.get(k.createdById)}<div className="small muted"><Day d={dayOf(v, k.createdAt)} today={t} /></div></td>
                <td><Day d={k.lastUsedAt} today={t} /></td>
                <td>{k.revokedAt ? <Pill>Revoked</Pill> : <Pill tone="good">Active</Pill>}</td>
                <td>{!k.revokedAt && <ActionForm action={dropKey.bind(null, v.brandSlug, k.id)} submit="Revoke" className="actions" buttonClass="btn quiet" />}</td>
              </tr>
            ))}
            {keys.length === 0 && <tr><td colSpan={6} className="muted">No keys yet.</td></tr>}
          </tbody>
        </table>
      </Section>

      <Section title="How to use it">
        <div className="card small">
          <p>Send the key in every request: <code>Authorization: Bearer mb_…</code>. Up to 120 requests a minute.</p>
          <dl className="kv" style={{ marginTop: 10 }}>
            <dt><code>GET {base}/api/v1/updates</code></dt><dd>Updates you can see, newest first. Optional: <code>?channel=seo&amp;since=2026-01-01&amp;limit=50</code>.</dd>
            <dt><code>GET {base}/api/v1/updates/ID</code></dt><dd>One update.</dd>
            <dt><code>POST {base}/api/v1/updates</code></dt><dd>Post an update as JSON: <code>externalId</code> (your own ID, so a retry never makes a copy), <code>channel</code>, <code>kind</code> (insight, plan or result), <code>title</code>, <code>body</code>, <code>observedOn</code>, <code>sourceRef</code>, optional <code>sourceUrl</code>, <code>campaignId</code>, <code>audience</code>, and <code>share</code> (false keeps it inside your agency). Answers 201 when new, 200 when it already existed.</dd>
            <dt><code>GET {base}/api/v1/campaigns</code></dt><dd>The brand&apos;s campaigns, for linking updates.</dd>
          </dl>
        </div>
      </Section>
    </>
  );
}
