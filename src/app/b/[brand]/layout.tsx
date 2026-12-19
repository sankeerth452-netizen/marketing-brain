import { TopBar } from "@/components/TopBar";
import { viewerFor } from "@/lib/access/page";
import { listMyBrands } from "@/lib/data/memberships";

type Props = { children: React.ReactNode; params: Promise<{ brand: string }> };

export default async function BrandLayout({ children, params }: Props) {
  const v = await viewerFor((await params).brand);
  const brands = await listMyBrands(v.userId);
  return (
    <>
      <TopBar userName={v.userName} brands={brands} current={{ slug: v.brandSlug, name: v.brandName }} />
      <main className="page">{children}</main>
    </>
  );
}
