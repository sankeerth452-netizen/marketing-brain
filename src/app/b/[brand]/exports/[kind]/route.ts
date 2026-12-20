import { notFound } from "next/navigation";
import { viewerFor } from "@/lib/access/page";
import { EXPORTS, exportCsv, type ExportKind } from "@/lib/data/exports";

export async function GET(req: Request, { params }: { params: Promise<{ brand: string; kind: string }> }) {
  const { brand, kind } = await params;
  if (!(kind in EXPORTS)) notFound();
  const v = await viewerFor(brand);
  const finance = new URL(req.url).searchParams.get("finance") === "1";
  const file = await exportCsv(v, kind as ExportKind, finance);
  if (!file) notFound();
  return new Response(file.body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${file.filename.replace(/[^\w.-]/g, "_")}"`,
      "cache-control": "no-store",
    },
  });
}
