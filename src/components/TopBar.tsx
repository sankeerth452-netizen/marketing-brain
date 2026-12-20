import Link from "next/link";
import type { MyBrand } from "@/lib/data/memberships";
import { signOut } from "@/app/sign-in/actions";
import { BrandSwitcher } from "./BrandNav";

type Props = {
  userName: string;
  brands: MyBrand[];
  current?: { slug: string; name: string };
  unread?: number;
};

export function TopBar({ userName, brands, current, unread }: Props) {
  return (
    <header className="topbar">
      <div className="topbar-inner" style={current ? { maxWidth: 1280 } : undefined}>
        <Link href="/" className="wordmark">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" />
          Marketing Brain
        </Link>
        {current && <span className="brandname">{current.name}</span>}
        <span className="spacer" />
        <div className="who">
          {current && brands.length > 1 && <BrandSwitcher brands={brands} current={current.slug} />}
          {current && (
            <Link href={`/b/${current.slug}/notifications`} className="bell" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
              Notifications{!!unread && <span className="count">{unread}</span>}
            </Link>
          )}
          <span>{userName}</span>
          <form action={signOut}>
            <button className="btn quiet" type="submit">Sign out</button>
          </form>
        </div>
      </div>
    </header>
  );
}
