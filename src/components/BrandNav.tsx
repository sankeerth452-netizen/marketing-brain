"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { MyBrand } from "@/lib/data/memberships";

export function BrandNav({ slug }: { slug: string }) {
  const path = usePathname();
  const base = `/b/${slug}`;
  const items = [
    { href: base, label: "Overview", active: path === base },
    { href: `${base}/updates`, label: "Updates", active: path.startsWith(`${base}/updates`) },
    { href: `${base}/team`, label: "Team", active: path.startsWith(`${base}/team`) },
  ];
  return (
    <nav className="nav" aria-label="Brand">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={i.active ? "page" : undefined}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export function BrandSwitcher({ brands, current }: { brands: MyBrand[]; current: string }) {
  const router = useRouter();
  return (
    <label className="switcher">
      <span className="sr-only" hidden>Switch brand</span>
      <select value={current} onChange={(e) => router.push(`/b/${e.target.value}`)} aria-label="Switch brand">
        {brands.map((b) => (
          <option key={b.slug} value={b.slug}>{b.name}</option>
        ))}
      </select>
    </label>
  );
}
