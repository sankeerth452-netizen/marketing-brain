"use server";

import { revalidatePath } from "next/cache";
import { viewerFor } from "@/lib/access/page";
import { dismissNotification, markRead } from "@/lib/data/notifications";

export async function readAll(brand: string) {
  const v = await viewerFor(brand);
  await markRead(v);
  revalidatePath(`/b/${v.brandSlug}`, "layout");
}

export async function dismiss(brand: string, id: string) {
  const v = await viewerFor(brand);
  await dismissNotification(v, id);
  revalidatePath(`/b/${v.brandSlug}`, "layout");
}

