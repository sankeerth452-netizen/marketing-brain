import Link from "next/link";
import type { MyBrand } from "@/lib/data/memberships";
import { signOut } from "@/app/sign-in/actions";
import { BrandNav, BrandSwitcher } from "./BrandNav";

type Props = {
  userName: string;
  brands: MyBrand[];
  current?: { slug: string; name: string };
};

export function TopBar({ userName, brands, current }: Props) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="wordmark">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" />
          Marketing Brain
        </Link>
        {current && <span className="brandname">{current.name}</span>}
        {current && <BrandNav slug={current.slug} />}
        <span className="spacer" />
        <div className="who">
          {current && brands.length > 1 && <BrandSwitcher brands={brands} current={current.slug} />}
          <span>{userName}</span>
          <form action={signOut}>
            <button className="btn quiet" type="submit">Sign out</button>
          </form>
        </div>
      </div>
    </header>
  );
}
