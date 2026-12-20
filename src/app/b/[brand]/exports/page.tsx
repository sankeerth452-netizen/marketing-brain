import type { Metadata } from "next";
import { PageHead } from "@/components/ui";
import { viewerFor } from "@/lib/access/page";
import { EXPORTS } from "@/lib/data/exports";

export const metadata: Metadata = { title: "Exports" };

export default async function ExportsPage({ params }: { params: Promise<{ brand: string }> }) {
  const v = await viewerFor((await params).brand);
  const finance = v.finance !== "none";
  const kinds = (Object.keys(EXPORTS) as (keyof typeof EXPORTS)[]).filter((k) => k !== "billing" || finance);
  return (
    <>
      <PageHead title="Exports" sub="Download what you can see as a spreadsheet (CSV). Each download is logged." />
      <div className="card" style={{ maxWidth: 720 }}>
        <ul className="list-plain">
          {kinds.map((k) => (
            <li key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <span>{EXPORTS[k]}</span>
              <span className="actions">
                {k !== "billing" && <a className="btn secondary" href={`/b/${v.brandSlug}/exports/${k}`} download>Download</a>}
                {finance && (k === "updates" || k === "billing") && <a className="btn secondary" href={`/b/${v.brandSlug}/exports/${k}?finance=1`} download>{k === "billing" ? "Download" : "Include finance updates"}</a>}
              </span>
            </li>
          ))}
        </ul>
        <p className="small muted" style={{ marginTop: 12 }}>Finance records are left out unless you have billing access and choose to include them.</p>
      </div>
    </>
  );
}
