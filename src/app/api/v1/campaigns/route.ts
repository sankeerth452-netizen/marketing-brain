import { apiListCampaigns } from "@/lib/data/partner";
import { json, withKey } from "@/lib/api/partner";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return withKey(req, async (v) => json({ brand: v.brandSlug, campaigns: await apiListCampaigns(v) }));
}
