// The demo world: two fictional brands, three agencies, and a mix of shared, private and finance
// updates. Used by `npm run db:seed` for local work and by the tests, so both see the same people.
// Dates are relative to today, so the demo always looks current.
import type { FinanceAccess, PrismaClient, Role, Scope, UpdateKind } from "@prisma/client";
import { todayIn } from "../src/lib/dates";

const DAY = 86_400_000;
const daysAgo = (n: number, today: Date) => new Date(today.getTime() - n * DAY);

type Person = { key: string; name: string; email: string };
type Access = { person: string; brand: string; role: Role; agency?: string; finance?: FinanceAccess };
type Post = {
  key: string;
  brand: string;
  channel: string;
  by: string;
  agency?: string;
  kind: UpdateKind;
  scope: Scope;
  daysAgo: number;
  title: string;
  body: string;
  sourceRef: string;
  sourceUrl?: string;
};

export const BRANDS = [
  { key: "tallowood", name: "Tallowood Home", channels: [["seo", "SEO"], ["paid_search", "Paid search"], ["social", "Social"], ["crm", "CRM"]] },
  { key: "kestrel", name: "Kestrel Cycles", channels: [["seo", "SEO"], ["paid_search", "Paid search"], ["social", "Social"]] },
] as const;

export const AGENCIES = [
  { key: "signal", name: "Signal Search" },
  { key: "brightline", name: "Brightline Media" },
  { key: "loop", name: "Loop Social" },
] as const;

/** [brand, agency, channel, started days ago, ended days ago] */
export const APPOINTMENTS: [string, string, string, number, number?][] = [
  ["tallowood", "signal", "seo", 200],
  ["tallowood", "brightline", "paid_search", 150],
  ["tallowood", "loop", "social", 90],
  ["kestrel", "signal", "seo", 60],
  ["kestrel", "brightline", "paid_search", 300],
  ["kestrel", "loop", "social", 300, 10], // ended: Loop Social can no longer open Kestrel
];

export const PEOPLE: Person[] = [
  { key: "maya", name: "Maya Chen", email: "maya@tallowood.test" },
  { key: "tom", name: "Tom Okafor", email: "tom@tallowood.test" },
  { key: "grace", name: "Grace Lim", email: "grace@tallowood.test" },
  { key: "jon", name: "Jon Avery", email: "jon@kestrel.test" },
  { key: "priya", name: "Priya Shah", email: "priya@signalsearch.test" },
  { key: "ben", name: "Ben Carter", email: "ben@brightline.test" },
  { key: "ava", name: "Ava Brooks", email: "ava@brightline.test" },
  { key: "leah", name: "Leah Novak", email: "leah@loopsocial.test" },
  { key: "sam", name: "Sam Reid", email: "sam@loopsocial.test" },
  { key: "nobody", name: "Nadia Ford", email: "nadia@elsewhere.test" }, // has an account, no brand
];

export const ACCESS: Access[] = [
  { person: "maya", brand: "tallowood", role: "brand_lead", finance: "edit" },
  { person: "tom", brand: "tallowood", role: "brand_member" },
  { person: "grace", brand: "tallowood", role: "brand_member", finance: "view" },
  { person: "priya", brand: "tallowood", role: "agency_lead", agency: "signal", finance: "view" },
  { person: "ben", brand: "tallowood", role: "agency_lead", agency: "brightline", finance: "view" },
  { person: "leah", brand: "tallowood", role: "agency_lead", agency: "loop" },
  { person: "sam", brand: "tallowood", role: "agency_member", agency: "loop" },
  { person: "jon", brand: "kestrel", role: "brand_lead", finance: "edit" },
  { person: "priya", brand: "kestrel", role: "agency_lead", agency: "signal", finance: "view" },
  { person: "ava", brand: "kestrel", role: "agency_lead", agency: "brightline", finance: "edit" },
  { person: "leah", brand: "kestrel", role: "agency_lead", agency: "loop" }, // appointment ended
];

export const POSTS: Post[] = [
  {
    key: "t-cushion-questions", brand: "tallowood", channel: "seo", by: "priya", agency: "signal", kind: "question", scope: "brand_shared", daysAgo: 3,
    title: "Shoppers keep asking if the outdoor cushions are waterproof",
    body: "\"Are outdoor cushions waterproof\" and \"waterproof outdoor cushion covers\" are now the top two questions landing on our cushion pages, up from outside the top ten last month. The pages answer it in one line near the bottom.\n\nWorth a clear answer in ads and social captions too.",
    sourceRef: "Search Console, top queries on the outdoor cushion pages",
  },
  {
    key: "t-headline-test", brand: "tallowood", channel: "paid_search", by: "ben", agency: "brightline", kind: "test", scope: "brand_shared", daysAgo: 5,
    title: "\"Weather-ready fabric\" headline beat \"New season colours\" in a small test",
    body: "Over 9 days the weather-ready headline got more clicks per impression on outdoor cushion searches. Small sample (about 4,000 impressions each), so treat it as a lead, not a result. We'll run it another week before changing the main ads.",
    sourceRef: "Google Ads, responsive search ad test, cushions ad group",
  },
  {
    key: "t-shoot-draft", brand: "tallowood", channel: "social", by: "leah", agency: "loop", kind: "planned", scope: "agency_private", daysAgo: 1,
    title: "Draft: shoot brief for the linen outdoor range",
    body: "Three short videos for the spring launch: a fabric close-up after a rain test, styling a small balcony, and a set-up-in-a-minute clip. Still deciding whether to lead with colour or with weather-readiness.",
    sourceRef: "Loop Social planning doc",
  },
  {
    key: "t-closeups", brand: "tallowood", channel: "social", by: "sam", agency: "loop", kind: "result", scope: "brand_shared", daysAgo: 8,
    title: "Fabric close-ups held attention longest",
    body: "Of last month's twelve posts, the three fabric close-ups had the longest average watch time and the most saves. Comments asked about washing and fading.",
    sourceRef: "Instagram insights, last 30 days",
  },
  {
    key: "t-preview-email", brand: "tallowood", channel: "crm", by: "tom", kind: "live", scope: "brand_shared", daysAgo: 2,
    title: "Spring preview email goes to loyalty members this week",
    body: "The preview email leads with the outdoor range. We're still testing two subject lines.",
    sourceRef: "Email calendar",
  },
  {
    key: "t-brightline-invoice", brand: "tallowood", channel: "paid_search", by: "ben", agency: "brightline", kind: "result", scope: "finance_restricted", daysAgo: 4,
    title: "Media spend: last month's invoice and next month's budget",
    body: "Spend came in 6% under budget. Next month's proposal keeps cushion search steady and adds a small test on outdoor rugs.",
    sourceRef: "Brightline Media billing",
  },
  {
    key: "t-signal-retainer", brand: "tallowood", channel: "seo", by: "priya", agency: "signal", kind: "result", scope: "finance_restricted", daysAgo: 6,
    title: "Signal Search retainer for this month",
    body: "Retainer invoice issued. No change to the monthly fee.",
    sourceRef: "Signal Search billing",
  },
  {
    key: "t-rugs-trend", brand: "tallowood", channel: "seo", by: "priya", agency: "signal", kind: "signal", scope: "brand_shared", daysAgo: 20,
    title: "Search interest in outdoor rugs is rising earlier than last year",
    body: "Searches for outdoor rugs started climbing about two weeks earlier than at the same point last year.",
    sourceRef: "Google Trends, Australia, past 12 months",
    sourceUrl: "https://trends.google.com/trends/explore?geo=AU&q=outdoor%20rugs",
  },
  {
    key: "t-faq-draft", brand: "tallowood", channel: "seo", by: "priya", agency: "signal", kind: "planned", scope: "agency_private", daysAgo: 0,
    title: "Draft: a care and weather FAQ for the cushion pages",
    body: "Answer waterproofing, washing and fading in one short section near the top of each cushion page.",
    sourceRef: "Signal Search content plan",
  },
  {
    key: "k-sizing-draft", brand: "kestrel", channel: "seo", by: "priya", agency: "signal", kind: "planned", scope: "agency_private", daysAgo: 2,
    title: "Draft: bike sizing guide brief",
    body: "A sizing guide page answering \"what size bike do I need\" by height, with a simple chart.",
    sourceRef: "Signal Search content plan",
  },
  {
    key: "k-ebike-searches", brand: "kestrel", channel: "paid_search", by: "ava", agency: "brightline", kind: "result", scope: "brand_shared", daysAgo: 4,
    title: "E-bike searches picked up after the price change",
    body: "Clicks on e-bike searches rose in the week after the new prices went live, mostly on commuter models.",
    sourceRef: "Google Ads, e-bike campaign",
  },
  {
    key: "k-brightline-invoice", brand: "kestrel", channel: "paid_search", by: "ava", agency: "brightline", kind: "result", scope: "finance_restricted", daysAgo: 7,
    title: "Media spend: last month's invoice",
    body: "Spend on budget. Invoice attached for approval.",
    sourceRef: "Brightline Media billing",
  },
];

export type World = {
  brands: Record<string, { id: string; slug: string }>;
  agencies: Record<string, string>;
  people: Record<string, string>;
  updates: Record<string, string>;
};

/** Create the demo world in an EMPTY database. */
export async function seedWorld(db: PrismaClient, today = todayIn("Australia/Sydney")): Promise<World> {
  const w: World = { brands: {}, agencies: {}, people: {}, updates: {} };
  const channels: Record<string, string> = {};

  for (const b of BRANDS) {
    const brand = await db.brand.create({ data: { slug: b.key, name: b.name } });
    w.brands[b.key] = { id: brand.id, slug: brand.slug };
    for (const [i, [slug, name]] of b.channels.entries()) {
      const c = await db.channel.create({ data: { brandId: brand.id, slug, name, sortOrder: i } });
      channels[`${b.key}/${slug}`] = c.id;
    }
  }
  for (const a of AGENCIES) w.agencies[a.key] = (await db.agency.create({ data: { name: a.name } })).id;
  for (const [brand, agency, channel, started, ended] of APPOINTMENTS) {
    await db.appointment.create({
      data: {
        brandId: w.brands[brand].id,
        agencyId: w.agencies[agency],
        channelId: channels[`${brand}/${channel}`],
        startsOn: daysAgo(started, today),
        endsOn: ended === undefined ? null : daysAgo(ended, today),
      },
    });
  }
  for (const p of PEOPLE) w.people[p.key] = (await db.user.create({ data: { name: p.name, email: p.email } })).id;
  for (const a of ACCESS) {
    await db.membership.create({
      data: {
        userId: w.people[a.person],
        brandId: w.brands[a.brand].id,
        role: a.role,
        agencyId: a.agency ? w.agencies[a.agency] : null,
        financeAccess: a.finance ?? "none",
      },
    });
  }
  for (const p of POSTS) {
    const u = await db.update.create({
      data: {
        brandId: w.brands[p.brand].id,
        agencyId: p.agency ? w.agencies[p.agency] : null,
        channelId: channels[`${p.brand}/${p.channel}`],
        kind: p.kind,
        scope: p.scope,
        title: p.title,
        body: p.body,
        observedOn: daysAgo(p.daysAgo, today),
        sourceRef: p.sourceRef,
        sourceUrl: p.sourceUrl ?? null,
        ownerId: w.people[p.by],
        origin: "seed",
        externalId: p.key,
      },
    });
    w.updates[p.key] = u.id;
  }
  return w;
}
