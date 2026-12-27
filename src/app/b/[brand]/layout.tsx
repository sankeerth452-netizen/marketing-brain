import { after } from "next/server";
import type { PaletteLink } from "@/components/CommandPalette";
import { AppShell, type NavGroup } from "@/components/Sidebar";
import { viewerFor } from "@/lib/access/page";
import { can, isBrandStaff, ROLE_LABEL } from "@/lib/access/viewer";
import { runDueWork } from "@/lib/data/jobs";
import { listMyBrands } from "@/lib/data/memberships";
import { unreadCount } from "@/lib/data/notifications";
import { myOpenDecisions } from "@/lib/data/proposals";
import { searchBrand } from "./search-actions";

type Props = { children: React.ReactNode; params: Promise<{ brand: string }> };

export default async function BrandLayout({ children, params }: Props) {
  const v = await viewerFor((await params).brand);
  const [brands, unread, decisions] = await Promise.all([listMyBrands(v.userId), unreadCount(v), myOpenDecisions(v)]);
  const b = `/b/${v.brandSlug}`;
  // Free hosting has no scheduler, so the first visit each day starts the day's work, after the page is sent.
  after(() => runDueWork(v.brandId).catch((e) => console.error("Daily work failed", e)));
  const mine = decisions.filter((d) => d.status === "pending").length;
  const groups: NavGroup[] = [
    { title: "Home", items: [{ href: b, label: "Overview", icon: "overview", exact: true }, { href: `${b}/week`, label: "This week", icon: "week" }] },
    {
      title: "Plan",
      items: [
        { href: `${b}/strategy`, label: "Strategy and memory", icon: "strategy" },
        { href: `${b}/campaigns`, label: "Campaigns", icon: "campaigns" },
        { href: `${b}/calendar`, label: "Calendar", icon: "calendar" },
        { href: `${b}/budget`, label: "Budget scenarios", icon: "budget" },
      ],
    },
    {
      title: "Share",
      items: [
        { href: `${b}/updates`, label: "Updates", icon: "updates" },
        { href: `${b}/insights`, label: "Market insights", icon: "insights" },
        { href: `${b}/chat`, label: "Brand chat", icon: "chat" },
      ],
    },
    {
      title: "Decide and do",
      items: [
        { href: `${b}/opportunities`, label: "Opportunities", icon: "opportunities" },
        { href: `${b}/proposals`, label: "Proposals", icon: "proposals", count: mine },
        { href: `${b}/tasks`, label: "Tasks", icon: "tasks" },
        { href: `${b}/launches`, label: "Launches and results", icon: "launches" },
        { href: `${b}/learning`, label: "Who learned from whom", icon: "learning" },
      ],
    },
    {
      title: "Review",
      items: [
        { href: `${b}/review`, label: "Account review", icon: "review" },
        { href: `${b}/report`, label: "Monthly report", icon: "report" },
        { href: `${b}/case-studies`, label: "Case studies", icon: "stories" },
      ],
    },
    {
      title: "Admin",
      items: [
        ...(isBrandStaff(v) ? [{ href: `${b}/briefs`, label: "Briefs", icon: "briefs" as const }] : []),
        ...(v.finance !== "none" ? [{ href: `${b}/billing`, label: "Billing", icon: "billing" as const }] : []),
        ...(can(v, "manage_data") ? [{ href: `${b}/connections`, label: "Connections", icon: "connections" as const }] : []),
        ...(isBrandStaff(v) ? [{ href: `${b}/data`, label: "Data sources", icon: "data" as const }] : []),
        { href: `${b}/exports`, label: "Exports", icon: "exports" },
        ...(can(v, "manage_keys") ? [{ href: `${b}/access`, label: "Partner access", icon: "access" as const }] : []),
        { href: `${b}/team`, label: "Team", icon: "team" },
      ],
    },
  ];
  const links: PaletteLink[] = [
    { group: "Start something", label: "Post an update", href: `${b}/updates/new`, hint: "Share a finding, test or result" },
    { group: "Start something", label: "Ask the brand", href: `${b}/chat`, hint: "Brand chat" },
    { group: "Start something", label: "New task", href: `${b}/tasks/new` },
    { group: "Start something", label: "Propose a change", href: `${b}/proposals/new` },
    { group: "Start something", label: "Record a launch", href: `${b}/launches/new` },
    ...groups.flatMap((g) => g.items.map((i) => ({ group: "Go to", label: i.label, href: i.href, hint: g.title }))),
    { group: "Go to", label: "Notifications", href: `${b}/notifications` },
  ];
  return (
    <AppShell
      links={links}
      search={searchBrand.bind(null, v.brandSlug)}
      groups={groups}
      brand={{ slug: v.brandSlug, name: v.brandName }}
      brands={brands}
      user={{ name: v.userName, role: v.agencyName ? `${ROLE_LABEL[v.role]}, ${v.agencyName}` : ROLE_LABEL[v.role] }}
      unread={unread}
    >
      {children}
    </AppShell>
  );
}
