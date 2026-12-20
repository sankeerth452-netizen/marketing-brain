import { apiGetUpdate } from "@/lib/data/partner";
import { json, withKey } from "@/lib/api/partner";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withKey(req, async (v) => {
    const u = await apiGetUpdate(v, id);
    return u ? json({ update: u }) : json({ error: "Not found." }, 404);
  });
}
