// Shared plumbing for the partner API routes: key check, rate limit and plain JSON errors.
import type { Viewer } from "../access/viewer";
import { viewerForKey } from "../data/apiKeys";
import { rateLimit } from "../rateLimit";

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function withKey(req: Request, run: (v: Viewer) => Promise<Response>): Promise<Response> {
  const found = await viewerForKey(req.headers.get("authorization"));
  if (!found) return json({ error: "Send a valid access key as: Authorization: Bearer <key>" }, 401);
  if (!rateLimit(`api:${found.keyId}`, 120, 60_000)) return json({ error: "Too many requests. Try again in a minute." }, 429);
  return run(found.viewer);
}
