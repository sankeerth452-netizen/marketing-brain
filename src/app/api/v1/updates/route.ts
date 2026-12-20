import { apiCreateUpdate, apiListUpdates } from "@/lib/data/partner";
import { json, withKey } from "@/lib/api/partner";

export const dynamic = "force-dynamic";

/** GET /api/v1/updates?since=YYYY-MM-DD&channel=seo&limit=100 */
export async function GET(req: Request) {
  return withKey(req, async (v) => {
    const u = new URL(req.url);
    const updates = await apiListUpdates(v, { since: u.searchParams.get("since") ?? undefined, channel: u.searchParams.get("channel") ?? undefined, limit: Number(u.searchParams.get("limit")) || undefined });
    return json({ brand: v.brandSlug, updates });
  });
}

/** POST /api/v1/updates: share a finding once. Repeating the same externalId returns the first record (200). */
export async function POST(req: Request) {
  return withKey(req, async (v) => {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ error: "Send a JSON body." }, 400);
    }
    const r = await apiCreateUpdate(v, body);
    if (!r.ok) return json({ error: "error" in r ? r.error : "Not found" }, 422);
    return json({ update: r.value.update, created: r.value.created }, r.value.created ? 201 : 200);
  });
}
