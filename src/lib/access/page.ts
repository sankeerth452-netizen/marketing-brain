import { notFound } from "next/navigation";
import { cache } from "react";
import { requireUser } from "../auth/current";
import { findViewer } from "../data/memberships";
import type { Viewer } from "./viewer";

/**
 * Every page and form action under /b/[brand] starts here. No live access to the brand gives
 * the same "not found" page as a brand that does not exist, so nothing is revealed.
 */
export const viewerFor = cache(async (brandSlug: string): Promise<Viewer> => {
  const user = await requireUser();
  const v = await findViewer(user.id, brandSlug);
  if (!v) notFound();
  return v;
});
