import { AppShell, type NavGroup } from "@/components/Sidebar";
import { viewerFor } from "@/lib/access/page";
import { can, isBrandStaff, ROLE_LABEL } from "@/lib/access/viewer";
import { listMyBrands } from "@/lib/data/memberships";
import { unreadCount } from "@/lib/data/notifications";
import { myOpenDecisions } from "@/lib/data/proposals";

type Props = { children: React.ReactNode; params: Promise<{ brand: string }> };

export default async function BrandLayout({ children, params }: Props) {
  const v = await viewerFor((await params).brand);
  const [brands, unread, decisions] = await Promise.all([listMyBrands(v.userId), unreadCount(v), myOpenDecisions(v)]);
  const b = `/b/${v.brandSlug}`;
  const mine = decisions.length;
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
        ...(isBrandStaff(v) ? [{ href: `${b}/data`, label: "Data sources", icon: "data" as const }] : []),
        { href: `${b}/exports`, label: "Exports", icon: "exports" },
        ...(can(v, "manage_keys") ? [{ href: `${b}/access`, label: "Partner access", icon: "access" as const }] : []),
        { href: `${b}/team`, label: "Team", icon: "team" },
      ],
    },
  ];
  return (
    <AppShell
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
