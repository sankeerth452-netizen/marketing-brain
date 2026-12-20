import { notFound } from "next/navigation";
import { viewerFor } from "@/lib/access/page";
import { caseStudyHtml, fileName, getCaseStudy } from "@/lib/data/caseStudies";

/** The case study as a web page file. The fees part is included only for people allowed to see it. */
export async function GET(_req: Request, { params }: { params: Promise<{ brand: string; id: string }> }) {
  const { brand, id } = await params;
  const v = await viewerFor(brand);
  const cs = await getCaseStudy(v, id);
  if (!cs) notFound();
  return new Response(caseStudyHtml(cs), {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-disposition": `attachment; filename="${fileName(cs.title)}"`,
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
