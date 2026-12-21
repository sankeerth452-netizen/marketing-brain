"use server";

import { viewerFor } from "@/lib/access/page";
import { searchRecords, type SearchHit } from "@/lib/data/search";

/** The command palette's search. */
export async function searchBrand(brand: string, q: string): Promise<SearchHit[]> {
  const v = await viewerFor(brand);
  return searchRecords(v, String(q ?? ""));
}
