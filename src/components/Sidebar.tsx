"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bell, BookOpenText, Calculator, CalendarCheck, CalendarDays, Compass, Database, Download, FileChartColumn, FileText, Gauge, GitPullRequestArrow,
  House, KeyRound, Layers, Lightbulb, ListChecks, LogOut, Menu, MessagesSquare, Newspaper, Plug, Radar, Receipt, Rocket, Search, Users, Waypoints, X, type LucideIcon,
} from "lucide-react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { signOut } from "@/app/sign-in/actions";
import type { MyBrand } from "@/lib/data/memberships";
import type { SearchHit } from "@/lib/data/search";
import { BrandSwitcher } from "./BrandNav";
import { CommandPalette, openPalette, type PaletteLink } from "./CommandPalette";
import { Avatar } from "./ui";

const ICONS = {
  overview: House, week: CalendarCheck, strategy: Compass, campaigns: Layers, calendar: CalendarDays, updates: Newspaper, chat: MessagesSquare,
  opportunities: Lightbulb, proposals: GitPullRequestArrow, tasks: ListChecks, launches: Rocket, learning: Waypoints, briefs: FileText,
  billing: Receipt, data: Database, exports: Download, access: KeyRound, team: Users, insights: Radar, review: Gauge, report: FileChartColumn,
  stories: BookOpenText, budget: Calculator, connections: Plug,
} satisfies Record<string, LucideIcon>;

export type NavIcon = keyof typeof ICONS;
export type NavGroup = { title: string; items: { href: string; label: string; icon: NavIcon; count?: number; exact?: boolean }[] };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

type Props = {
  groups: NavGroup[];
  brand: { slug: string; name: string };
  brands: MyBrand[];
  user: { name: string; role: string };
  unread: number;
  links: PaletteLink[];
  search: (q: string) => Promise<SearchHit[]>;
  children: React.ReactNode;
};

/** The frame around every brand page: sidebar on wide screens, a slide-out menu on phones. */
export function AppShell({ groups, brand, brands, user, unread, links, search, children }: Props) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const notes = `/b/${brand.slug}/notifications`;

  const [mac, setMac] = useState(true);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)), []);

  return (
    <Tooltip.Provider delayDuration={250}>
    <div className="app" data-open={open}>
      <header className="mobilebar">
        <button type="button" className="menu" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu aria-hidden /></button>
        <span className="where">{brand.name}</span>
        <button type="button" className="bell" aria-label="Search" onClick={openPalette}><Search aria-hidden /></button>
        <Link href={notes} className="bell" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
          <Bell aria-hidden />
          {!!unread && <span className="count">{unread}</span>}
        </Link>
      </header>
      <div className="scrim" onClick={() => setOpen(false)} aria-hidden />

      <aside className="side" aria-label="Brand sections">
        <div className="side-head">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Link href="/" className="wordmark">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="" />
              Marketing Brain
            </Link>
            {open && <button type="button" className="btn quiet" aria-label="Close menu" onClick={() => setOpen(false)}><X aria-hidden /></button>}
          </div>
          <div className="brand-block">
            <span className="brand-mark" aria-hidden>{initials(brand.name)}</span>
            <div className="brand-text">
              <div className="brand-name">{brand.name}</div>
              <div className="brand-role">{user.role}</div>
            </div>
          </div>
          {brands.length > 1 && <BrandSwitcher brands={brands} current={brand.slug} />}
          <button type="button" className="search-trigger" onClick={openPalette}>
            <Search aria-hidden />
            <span>Search or jump to…</span>
            <kbd aria-label={mac ? "Command K" : "Control K"}>{mac ? "⌘" : "Ctrl"} K</kbd>
          </button>
        </div>

        <nav className="side-nav">
          {groups.map((g) => (
            <div key={g.title} className="group">
              <div className="group-title">{g.title}</div>
              {g.items.map((i) => {
                const active = i.exact ? path === i.href : path === i.href || path.startsWith(`${i.href}/`);
                const Icon = ICONS[i.icon];
                return (
                  <Link key={i.href} href={i.href} className="navlink" aria-current={active ? "page" : undefined}>
                    <Icon aria-hidden />
                    <span className="label">{i.label}</span>
                    {!!i.count && <span className="count">{i.count}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="side-foot">
          <Link href={notes} className="navlink" aria-current={path === notes ? "page" : undefined} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
            <Bell aria-hidden />
            <span className="label">Notifications</span>
            {!!unread && <span className="count">{unread}</span>}
          </Link>
          <div className="user-row">
            <Avatar name={user.name} size={28} />
            <div style={{ minWidth: 0 }}>
              <div className="name">{user.name}</div>
            </div>
          </div>
          <form action={signOut}>
            <button className="navlink" type="submit"><LogOut aria-hidden /><span className="label">Sign out</span></button>
          </form>
        </div>
      </aside>

      <div className="main">
        <main className="page">{children}</main>
      </div>
      <CommandPalette links={links} search={search} />
    </div>
    </Tooltip.Provider>
  );
}
