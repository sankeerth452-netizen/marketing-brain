import Link from "next/link";
import { redirect } from "next/navigation";
import { TopBar } from "@/components/TopBar";
import { ROLE_LABEL } from "@/lib/access/viewer";
import { requireUser } from "@/lib/auth/current";
import { listMyBrands } from "@/lib/data/memberships";

export default async function Home() {
  const user = await requireUser();
  const brands = await listMyBrands(user.id);
  if (brands.length === 1) redirect(`/b/${brands[0].slug}`);

  return (
    <>
      <TopBar userName={user.name} brands={brands} />
      <main className="page">
        <div className="page-head">
          <div>
            <h1>Your brands</h1>
            <p className="sub">Pick the brand you want to work on.</p>
          </div>
        </div>
        {brands.length === 0 ? (
          <div className="card empty">
            <p>You don&apos;t have access to any brand right now.</p>
            <p className="small" style={{ marginTop: 6 }}>Ask the brand lead to invite you.</p>
          </div>
        ) : (
          <div className="grid">
            {brands.map((b) => (
              <Link key={b.slug} href={`/b/${b.slug}`} className="card update">
                <h3>{b.name}</h3>
                <p className="by">{b.agencyName ? `${ROLE_LABEL[b.role]}, ${b.agencyName}` : ROLE_LABEL[b.role]}</p>
              </Link>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
