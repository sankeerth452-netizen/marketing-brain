"use client";

import { useRouter } from "next/navigation";
import type { MyBrand } from "@/lib/data/memberships";

export function BrandSwitcher({ brands, current }: { brands: MyBrand[]; current: string }) {
  const router = useRouter();
  return (
    <label className="switcher">
      <span className="sr-only">Switch brand</span>
      <select value={current} onChange={(e) => router.push(`/b/${e.target.value}`)} aria-label="Switch brand">
        {brands.map((b) => (
          <option key={b.slug} value={b.slug}>{b.name}</option>
        ))}
      </select>
    </label>
  );
}
