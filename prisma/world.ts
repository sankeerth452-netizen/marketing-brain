// The demo world, built from the brief's own demo: a fictional fashion retailer (Wrenfield) launching
// a summer linen range with three agencies (SEO, paid search, social) and an in-house CRM team, plus a
// second brand (Kestrel Cycles) that exists to prove nothing leaks between brands.
// Used by `npm run db:seed` for local work and by the tests, so both see the same people and records.
// Dates are relative to today, so the demo always looks current. All figures are illustrative.
import type {
  Cadence,
  Comparison,
  DecisionOutcome,
  EvidenceStrength,
  FeeKind,
  FinanceAccess,
  OutcomeResult,
  Payer,
  PlanStatus,
  PrismaClient,
  Role,
  Scope,
  StrategyKind,
  TaskStatus,
  UpdateKind,
} from "@prisma/client";
import { formatDay, todayIn } from "../src/lib/dates";

const DAY = 86_400_000;
/** A date relative to today: at(-3) is three days ago, at(7) is a week from now. */
const at = (n: number, today: Date) => new Date(today.getTime() + n * DAY);

type Person = { key: string; name: string; email: string };
type Access = { person: string; brand: string; role: Role; agency?: string; finance?: FinanceAccess; channel?: string };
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
  campaign?: string;
  audience?: string;
  /** For market insights: what the brand could do about it. */
  response?: string;
};

export const BRANDS = [
  { key: "wrenfield", name: "Wrenfield", channels: [["seo", "SEO"], ["paid_search", "Paid search"], ["social", "Social"], ["crm", "CRM"]] },
  { key: "kestrel", name: "Kestrel Cycles", channels: [["seo", "SEO"], ["paid_search", "Paid search"], ["social", "Social"]] },
] as const;

export const AGENCIES = [
  { key: "signal", name: "Signal Search" },
  { key: "brightline", name: "Brightline Media" },
  { key: "loop", name: "Loop Social" },
] as const;

/** [brand, agency, channel, started days ago, ended days ago] */
export const APPOINTMENTS: [string, string, string, number, number?][] = [
  ["wrenfield", "signal", "seo", 200],
  ["wrenfield", "brightline", "paid_search", 150],
  ["wrenfield", "loop", "social", 90],
  ["kestrel", "signal", "seo", 60],
  ["kestrel", "brightline", "paid_search", 300],
  ["kestrel", "loop", "social", 300, 10], // ended: Loop Social can no longer open Kestrel
];

export const PEOPLE: Person[] = [
  { key: "maya", name: "Maya Chen", email: "maya@wrenfield.test" },
  { key: "tom", name: "Tom Okafor", email: "tom@wrenfield.test" },
  { key: "grace", name: "Grace Lim", email: "grace@wrenfield.test" },
  { key: "jon", name: "Jon Avery", email: "jon@kestrel.test" },
  { key: "priya", name: "Priya Shah", email: "priya@signalsearch.test" },
  { key: "ben", name: "Ben Carter", email: "ben@brightline.test" },
  { key: "ava", name: "Ava Brooks", email: "ava@brightline.test" },
  { key: "leah", name: "Leah Novak", email: "leah@loopsocial.test" },
  { key: "sam", name: "Sam Reid", email: "sam@loopsocial.test" },
  { key: "nobody", name: "Nadia Ford", email: "nadia@elsewhere.test" }, // has an account, no brand
];

export const ACCESS: Access[] = [
  { person: "maya", brand: "wrenfield", role: "brand_lead", finance: "edit" },
  { person: "tom", brand: "wrenfield", role: "brand_member", channel: "crm" },
  { person: "grace", brand: "wrenfield", role: "brand_member", finance: "view" },
  { person: "priya", brand: "wrenfield", role: "agency_lead", agency: "signal", finance: "view", channel: "seo" },
  { person: "ben", brand: "wrenfield", role: "agency_lead", agency: "brightline", finance: "view", channel: "paid_search" },
  { person: "leah", brand: "wrenfield", role: "agency_lead", agency: "loop", channel: "social" },
  { person: "sam", brand: "wrenfield", role: "agency_member", agency: "loop", channel: "social" },
  { person: "jon", brand: "kestrel", role: "brand_lead", finance: "edit" },
  { person: "priya", brand: "kestrel", role: "agency_lead", agency: "signal", finance: "view", channel: "seo" },
  { person: "ava", brand: "kestrel", role: "agency_lead", agency: "brightline", finance: "edit", channel: "paid_search" },
  { person: "leah", brand: "kestrel", role: "agency_lead", agency: "loop" }, // appointment ended
];

const CORE_AUDIENCE = "Women 25-44 dressing for warm-weather work and weekends";
const SHOOT_IN_DAYS = 7;

export const POSTS: Post[] = [
  {
    key: "w-fit-searches", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "signal", scope: "brand_shared", daysAgo: 3,
    campaign: "summer", audience: CORE_AUDIENCE,
    title: "Searches about how the linen dress fits are climbing",
    body: "Questions like \"linen dress true to size\" and \"does linen stretch\" now bring about three times as many visits to the linen collection pages as four weeks ago (illustrative figures). Most of these visits land on the collection page, which says nothing about fit.",
    sourceRef: "Search Console, linen collection queries, last 28 days vs the 28 days before",
    sourceUrl: "https://search.google.com/search-console",
    response: "Answer fit questions on the collection page before adding search budget, and ask social to film how the dress fits.",
  },
  {
    key: "w-promo-ad-test", brand: "wrenfield", channel: "paid_search", by: "ben", agency: "brightline", kind: "test", scope: "brand_shared", daysAgo: 6,
    campaign: "summer",
    title: "\"Breathable linen\" ad copy beat \"20% off linen\" during the promotion",
    body: "Over 14 days, ads leading with breathability got more clicks per impression than ads leading with the discount (illustrative).\n\nTest conditions: it ran during the mid-season 20% off promotion, on brand and linen searches only, with about 6,000 impressions per ad. Every ad showed the discount in its sitelinks, so this tells us about headline wording, not whether the discount mattered.",
    sourceRef: "Google Ads, responsive search ad test, linen ad group",
  },
  {
    key: "w-shoot-booked", brand: "wrenfield", channel: "social", by: "leah", agency: "loop", kind: "planned", scope: "brand_shared", daysAgo: 2,
    campaign: "summer",
    title: "Linen shoot booked for {shoot}",
    body: "Studio and location are booked for {shoot}. Current plan: the linen dress styled three ways, a daylight fabric close-up, and behind the scenes. The shot list closes two days before.",
    sourceRef: "Loop Social production calendar",
  },
  {
    key: "w-email-footage", brand: "wrenfield", channel: "crm", by: "tom", kind: "planned", scope: "brand_shared", daysAgo: 2,
    campaign: "summer",
    title: "Launch email to loyalty members needs footage from the shoot",
    body: "The launch-day email will carry two short clips from the social shoot. We need them three days before launch to build and test the email.",
    sourceRef: "Email calendar",
  },
  {
    key: "w-sheer-question", brand: "wrenfield", channel: "social", by: "sam", agency: "loop", kind: "question", scope: "brand_shared", daysAgo: 1,
    campaign: "summer", audience: CORE_AUDIENCE,
    title: "Shoppers keep asking whether the white linen is see-through",
    body: "Over the past two weeks, about forty comments and DMs asked whether the white and cream linen pieces are see-through, and whether they need a lining (illustrative). It comes up most on the dress and the wide-leg trousers.",
    sourceRef: "Instagram comments and DMs, last 14 days",
  },
  {
    key: "w-caption-draft", brand: "wrenfield", channel: "social", by: "leah", agency: "loop", kind: "planned", scope: "agency_private", daysAgo: 0,
    campaign: "summer",
    title: "Draft: launch-week caption ideas",
    body: "Working captions for the three launch videos. Still choosing between leading with breathability or with styling.",
    sourceRef: "Loop Social planning doc",
  },
  {
    key: "w-faq-draft", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "planned", scope: "agency_private", daysAgo: 1,
    campaign: "summer",
    title: "Draft: FAQ plan for the linen collection pages",
    body: "Fit, care and fabric weight questions for a short FAQ near the top of the collection page.",
    sourceRef: "Signal Search content plan",
  },
  {
    key: "w-brightline-invoice", brand: "wrenfield", channel: "paid_search", by: "ben", agency: "brightline", kind: "result", scope: "finance_restricted", daysAgo: 4,
    title: "Media spend: last month's invoice and next month's budget",
    body: "Spend came in 6% under budget. Next month's proposal raises linen search budget for launch week.",
    sourceRef: "Brightline Media billing",
  },
  {
    key: "w-signal-retainer", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "result", scope: "finance_restricted", daysAgo: 6,
    title: "Signal Search retainer for this month",
    body: "Retainer invoice issued. No change to the monthly fee.",
    sourceRef: "Signal Search billing",
  },
  {
    key: "w-linen-trend", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "signal", scope: "brand_shared", daysAgo: 20,
    title: "Search interest in linen is rising earlier than last year",
    body: "Searches for linen dresses and shirts started climbing about two weeks earlier than at the same point last year (illustrative).",
    sourceRef: "Google Trends, Australia, past 12 months",
    sourceUrl: "https://trends.google.com/trends/explore?geo=AU&q=linen%20dress",
    response: "Check stock depth with buying, then bring linen search ads forward by two weeks.",
  },
  {
    key: "w-closeups", brand: "wrenfield", channel: "social", by: "sam", agency: "loop", kind: "result", scope: "brand_shared", daysAgo: 30,
    title: "Daylight fabric close-ups held attention longest",
    body: "Of last month's twelve posts, the three fabric close-ups had the longest average watch time and the most saves (illustrative). Comments asked about washing and creasing.",
    sourceRef: "Instagram insights, last 30 days",
  },
  {
    key: "k-sizing-draft", brand: "kestrel", channel: "seo", by: "priya", agency: "signal", kind: "planned", scope: "agency_private", daysAgo: 2,
    title: "Draft: bike sizing guide brief",
    body: "A sizing guide page answering \"what size bike do I need\" by height, with a simple chart.",
    sourceRef: "Signal Search content plan",
  },
  {
    key: "k-ebike-searches", brand: "kestrel", channel: "paid_search", by: "ava", agency: "brightline", kind: "result", scope: "brand_shared", daysAgo: 4,
    campaign: "commuter",
    title: "E-bike searches picked up after the price change",
    body: "Clicks on e-bike searches rose in the week after the new prices went live, mostly on commuter models (illustrative).",
    sourceRef: "Google Ads, e-bike campaign",
  },
  {
    key: "k-brightline-invoice", brand: "kestrel", channel: "paid_search", by: "ava", agency: "brightline", kind: "result", scope: "finance_restricted", daysAgo: 7,
    title: "Media spend: last month's invoice",
    body: "Spend on budget. Invoice attached for approval.",
    sourceRef: "Brightline Media billing",
  },
];

/** Strategy items: each entry is one version. [from, to] are days relative to today (to = null: current). */
type StrategyVersion = {
  lineage: string;
  brand: string;
  kind: StrategyKind;
  version: number;
  title: string;
  body?: string;
  metric?: string;
  baseline?: string;
  target?: string;
  owner?: string;
  happens?: number;
  from: number;
  to: number | null;
  reason: string;
};

export const STRATEGY: StrategyVersion[] = [
  { lineage: "goal-linen", brand: "wrenfield", kind: "goal", version: 1, title: "Grow online sales of the summer linen range", metric: "Online sales of the linen range per quarter", baseline: "A$180,000", target: "A$210,000", owner: "maya", from: -120, to: -31, reason: "Set in the season plan." },
  { lineage: "goal-linen", brand: "wrenfield", kind: "goal", version: 2, title: "Grow online sales of the summer linen range", metric: "Online sales of the linen range per quarter", baseline: "A$180,000", target: "A$240,000", owner: "maya", from: -30, to: null, reason: "Raised after linen pre-orders ran about 30% ahead of forecast (illustrative)." },
  { lineage: "goal-clearance", brand: "wrenfield", kind: "goal", version: 1, title: "Clear spring knitwear before the linen launch", body: "Last quarter's priority: make room for summer stock.", metric: "Spring knitwear units left in stock", baseline: "4,200 units", target: "Under 500 units", owner: "maya", from: -150, to: -60, reason: "Warehouse space was needed for summer stock, so clearance came first." },
  { lineage: "aud-core", brand: "wrenfield", kind: "audience", version: 1, title: CORE_AUDIENCE, body: "Shop on mobile, compare fit and fabric before buying, and return less when product pages answer fit questions.", from: -120, to: null, reason: "From the season plan." },
  { lineage: "aud-loyalty", brand: "wrenfield", kind: "audience", version: 1, title: "Loyalty members first", body: "Priority audience for the spring clearance.", from: -150, to: -60, reason: "Loyalty members convert best on discounts, which the clearance needed." },
  { lineage: "pos-main", brand: "wrenfield", kind: "positioning", version: 1, title: "Natural fabrics that look good all day, without fuss", from: -120, to: null, reason: "Brand positioning for this year." },
  { lineage: "msg-breathable", brand: "wrenfield", kind: "message", version: 1, title: "Breathable linen that keeps its shape", body: "Approved for every launch channel. Lead with breathability. Say \"keeps its shape\" only next to fit guidance.", from: -60, to: null, reason: "Approved for the summer launch." },
  { lineage: "msg-move", brand: "wrenfield", kind: "message", version: 1, title: "Relaxed fits, made to move", body: "Approved for social and email.", from: -60, to: null, reason: "Approved for the summer launch." },
  { lineage: "msg-discount", brand: "wrenfield", kind: "message", version: 1, title: "20% off all linen", body: "Promotion message. Not for use after the promotion ends.", from: -40, to: -10, reason: "Mid-season promotion. Retired when the promotion ended." },
  { lineage: "moment-launch", brand: "wrenfield", kind: "moment", version: 1, title: "Summer linen launch", happens: 12, from: -60, to: null, reason: "Launch date agreed with buying." },
  { lineage: "moment-promo", brand: "wrenfield", kind: "moment", version: 1, title: "Mid-season promotion: 20% off linen", happens: -24, from: -60, to: -10, reason: "Agreed with buying; ended." },
  { lineage: "measure-conv", brand: "wrenfield", kind: "measure", version: 1, title: "Linen product page conversion rate", metric: "Orders per product page session", baseline: "2.1%", target: "2.6%", owner: "maya", from: -60, to: null, reason: "Main success measure for the launch." },
  { lineage: "k-goal", brand: "kestrel", kind: "goal", version: 1, title: "Grow commuter e-bike sales", metric: "E-bike orders per month", baseline: "120", target: "160", owner: "jon", from: -60, to: null, reason: "Annual plan." },
  { lineage: "k-msg", brand: "kestrel", kind: "message", version: 1, title: "Skip the traffic, not the workout", from: -60, to: null, reason: "Approved campaign line." },
];

export const DECISIONS: { brand: string; title: string; outcome: DecisionOutcome; reason: string; daysAgo: number; by: string }[] = [
  { brand: "wrenfield", title: "Prioritise loyalty members for the spring clearance", outcome: "approved", daysAgo: 150, by: "maya", reason: "Clearance had to be fast and loyalty members convert best on discounts. New-customer campaigns were held back for the linen launch." },
  { brand: "wrenfield", title: "Raise the linen sales target to A$240,000", outcome: "approved", daysAgo: 30, by: "maya", reason: "Pre-orders ran about 30% ahead of forecast (illustrative)." },
  { brand: "wrenfield", title: "Keep the discount out of launch headlines", outcome: "approved", daysAgo: 9, by: "maya", reason: "The promotion has ended, and the launch should lead with the product." },
];

type CampaignSeed = { key: string; brand: string; name: string; summary: string; starts: number; ends: number; launch?: number; status: "planning" | "live" | "reviewed"; owner: string };
export const CAMPAIGNS: CampaignSeed[] = [
  { key: "summer", brand: "wrenfield", name: "Summer linen launch", summary: "Launch the summer linen range across search, social and email. Lead message: breathable linen that keeps its shape.", starts: -20, ends: 60, launch: 12, status: "planning", owner: "maya" },
  { key: "clearance", brand: "wrenfield", name: "Spring knitwear clearance", summary: "Clear spring knitwear before summer stock arrives.", starts: -150, ends: -60, launch: -150, status: "reviewed", owner: "maya" },
  { key: "commuter", brand: "kestrel", name: "Commuter e-bike push", summary: "Grow commuter e-bike sales after the price change.", starts: -30, ends: 30, launch: -14, status: "live", owner: "jon" },
];

type PlanSeed = {
  key: string; brand: string; campaign: string; channel: string; agency?: string; scope?: Scope; by: string;
  title: string; objective: string; audience: string; message: string; messageLineage?: string; brief: string; assets: string;
  starts: number; ends: number; launch?: number; status: PlanStatus;
};
export const PLANS: PlanSeed[] = [
  {
    key: "p-seo", brand: "wrenfield", campaign: "summer", channel: "seo", agency: "signal", by: "priya",
    title: "Linen collection pages", objective: "Rank the linen collection pages for fit and fabric questions", audience: CORE_AUDIENCE,
    message: "Breathable linen that keeps its shape", messageLineage: "msg-breathable",
    brief: "Refresh the linen collection page copy and add a short FAQ that answers fit and fabric questions.", assets: "Collection page copy, FAQ block",
    starts: -10, ends: 40, launch: 12, status: "planned",
  },
  {
    key: "p-paid", brand: "wrenfield", campaign: "summer", channel: "paid_search", agency: "brightline", by: "ben",
    title: "Launch-week search ads", objective: "Win launch-week searches for linen dresses and shirts", audience: CORE_AUDIENCE,
    message: "Breathable linen that keeps its shape", messageLineage: "msg-breathable",
    brief: "New responsive search ads for linen dresses and shirts, sending traffic to the new linen landing page.", assets: "Responsive search ads, sitelinks",
    starts: 5, ends: 45, launch: 10, status: "planned", // launches two days before everyone else: a conflict to resolve
  },
  {
    key: "p-social", brand: "wrenfield", campaign: "summer", channel: "social", agency: "loop", by: "leah",
    title: "Shoot brief: summer linen", objective: "Show the range in motion before launch", audience: CORE_AUDIENCE,
    message: "Relaxed fits, made to move", messageLineage: "msg-move",
    brief: "Three short videos: the linen dress styled three ways, a daylight fabric close-up, and behind the scenes. Shoot booked for {shoot}.", assets: "3 short videos, 12 stills",
    starts: -5, ends: 30, launch: 12, status: "planned",
  },
  {
    key: "p-crm", brand: "wrenfield", campaign: "summer", channel: "crm", by: "tom",
    title: "Launch email to loyalty members", objective: "Early-access sales from loyalty members", audience: "Loyalty members",
    message: "Breathable linen that keeps its shape", messageLineage: "msg-breathable",
    brief: "Launch-day email with two short clips from the social shoot.", assets: "Email, 2 clips from the social shoot",
    starts: 8, ends: 14, launch: 12, status: "planned",
  },
  {
    key: "p-social-draft", brand: "wrenfield", campaign: "summer", channel: "social", agency: "loop", by: "leah", scope: "agency_private",
    title: "Draft: short-video trial for linen", objective: "Try a short-video channel for the launch", audience: CORE_AUDIENCE,
    message: "Relaxed fits, made to move", messageLineage: "msg-move", brief: "Two trial posts in launch week.", assets: "2 short videos",
    starts: 10, ends: 20, launch: 12, status: "planned",
  },
  {
    key: "p-clearance-crm", brand: "wrenfield", campaign: "clearance", channel: "crm", by: "tom",
    title: "Clearance emails", objective: "Sell through spring knitwear", audience: "Loyalty members",
    message: "20% off all linen", brief: "Three clearance emails to loyalty members.", assets: "3 emails",
    starts: -150, ends: -70, launch: -150, status: "reviewed",
  },
  {
    key: "k-paid", brand: "kestrel", campaign: "commuter", channel: "paid_search", agency: "brightline", by: "ava",
    title: "Commuter e-bike search ads", objective: "Grow e-bike orders from search", audience: "City commuters",
    message: "Skip the traffic, not the workout", messageLineage: "k-msg", brief: "Search ads for commuter e-bikes.", assets: "Search ads",
    starts: -30, ends: 30, launch: -14, status: "live",
  },
];

export const DEPENDENCIES: { key: string; brand: string; campaign: string; plan?: string; title: string; needed?: number; ownerChannel?: string; by: string }[] = [
  { key: "d-landing", brand: "wrenfield", campaign: "summer", plan: "p-paid", title: "Landing page for the linen collection", needed: 9, by: "ben" }, // nobody owns it yet
  { key: "d-clips", brand: "wrenfield", campaign: "summer", plan: "p-crm", title: "Two short clips from the shoot for the launch email", needed: 9, ownerChannel: "social", by: "tom" },
];

type LaunchSeed = { key: string; brand: string; campaign?: string; title: string; targets: string[]; kpi: string; metric: string; comparison: Comparison; released?: number; review?: number; by: string; implementer?: string };
export const LAUNCHES: LaunchSeed[] = [
  { key: "l-fit-notes", brand: "wrenfield", title: "Size and fit notes on dress pages", targets: ["/dresses"], kpi: "Product page conversion rate", metric: "conversions", comparison: "before_after", released: -175, review: -147, by: "maya", implementer: "priya" },
  { key: "l-fit-video", brand: "wrenfield", title: "\"How it fits\" video in ads", targets: ["Paid search campaign 1042"], kpi: "Click-through rate", metric: "clicks", comparison: "before_after", released: -215, review: -190, by: "ben", implementer: "ben" },
  { key: "l-size-guide", brand: "wrenfield", title: "Linen size guide page", targets: ["/size-guide"], kpi: "Organic landing-page sessions", metric: "sessions", comparison: "new_page", released: -7, review: 21, by: "priya", implementer: "priya" },
  { key: "l-care-page", brand: "wrenfield", title: "Linen care guide page", targets: ["/linen-care"], kpi: "Organic landing-page sessions", metric: "sessions", comparison: "new_page", released: -30, review: -2, by: "maya", implementer: "priya" },
  { key: "l-collection", brand: "wrenfield", campaign: "summer", title: "Linen collection page refresh", targets: ["/collections/linen"], kpi: "Organic landing-page sessions", metric: "sessions", comparison: "before_after", by: "priya", implementer: "priya" },
];

export const OUTCOMES: { key: string; brand: string; launch: string; title: string; result: OutcomeResult; strength: EvidenceStrength; summary: string; caveat: string; baseline?: string; current?: string; reviewed: number; by: string }[] = [
  {
    key: "o-fit-notes", brand: "wrenfield", launch: "l-fit-notes", title: "Size and fit notes on dress pages", result: "gain", strength: "moderate",
    summary: "Conversion on dress pages rose from 1.9% to 2.2% in the four weeks after release (illustrative).",
    caveat: "Overlapped with the start of the spring season, which may explain part of the rise.", baseline: "1.9%", current: "2.2%", reviewed: -145, by: "maya",
  },
  {
    key: "o-fit-video", brand: "wrenfield", launch: "l-fit-video", title: "Fit demonstration video in ads", result: "inconclusive", strength: "weak",
    summary: "Click-through rose slightly, but the test ran on too few impressions to tell (illustrative).",
    caveat: "Ran during the end-of-season sale, with under 3,000 impressions.", reviewed: -188, by: "ben",
  },
];

type TaskSeed = { key: string; brand: string; title: string; detail?: string; status: TaskStatus; campaign?: string; plan?: string; launch?: string; channel?: string; by: string; assignee?: string; implementer?: string; created: number; due?: number; completed?: number; review?: number; needs?: string[] };
export const TASKS: TaskSeed[] = [
  { key: "t-fit-notes", brand: "wrenfield", title: "Add size and fit notes to the dress product pages", status: "done", launch: "l-fit-notes", channel: "seo", by: "maya", assignee: "priya", implementer: "priya", created: -190, completed: -176 },
  { key: "t-faq-refresh", brand: "wrenfield", title: "Refresh the FAQ on the collection pages", status: "done", channel: "seo", by: "priya", assignee: "priya", implementer: "priya", created: -130, completed: -120 },
  { key: "t-fit-video", brand: "wrenfield", title: "Test a \"how it fits\" video in search ads", status: "done", launch: "l-fit-video", channel: "paid_search", by: "ben", assignee: "ben", implementer: "ben", created: -225, completed: -215 },
  { key: "t-size-copy", brand: "wrenfield", title: "Write the size guide copy", status: "done", launch: "l-size-guide", channel: "seo", by: "priya", assignee: "priya", implementer: "priya", created: -25, completed: -12 },
  { key: "t-size-build", brand: "wrenfield", title: "Build the size guide page", status: "done", launch: "l-size-guide", channel: "seo", by: "priya", assignee: "maya", implementer: "grace", created: -25, completed: -8, needs: ["t-size-copy"] },
  { key: "t-faq-section", brand: "wrenfield", title: "Add a fit and fabric FAQ to the linen collection page", status: "doing", campaign: "summer", plan: "p-seo", launch: "l-collection", channel: "seo", by: "priya", assignee: "priya", created: -6, due: 9 },
  { key: "t-clips", brand: "wrenfield", title: "Cut two 10-second clips from the shoot for the email", status: "todo", campaign: "summer", plan: "p-social", channel: "social", by: "tom", assignee: "sam", created: -2, due: 9 },
  { key: "t-email-build", brand: "wrenfield", title: "Build the launch email", status: "todo", campaign: "summer", plan: "p-crm", channel: "crm", by: "tom", assignee: "tom", created: -2, due: 10, needs: ["t-clips"] },
  { key: "k-faq-refresh", brand: "kestrel", title: "Refresh the FAQ on the collection pages", status: "todo", channel: "seo", by: "jon", assignee: "priya", created: -5, due: 20 },
];

export const INSIGHT_USES: { brand: string; post: string; channel: string; plan?: string; action: string; daysAgo: number; by: string }[] = [
  { brand: "wrenfield", post: "w-linen-trend", channel: "paid_search", plan: "p-paid", action: "Started planning linen search ads two weeks earlier than last year.", daysAgo: 15, by: "ben" },
];

type FeeSeed = { key: string; brand: string; agency?: string; channel?: string; label: string; kind: FeeKind; payer: Payer; amount: number; cadence: Cadence; starts: number; next?: number; terms?: number; planned?: number; actual?: number; by: string };
export const FEES: FeeSeed[] = [
  { key: "f-signal", brand: "wrenfield", agency: "signal", channel: "seo", label: "SEO retainer", kind: "agency_fee", payer: "agency_billable", amount: 12_000_00, cadence: "annual", starts: -200, next: 20, by: "maya" },
  { key: "f-brightline", brand: "wrenfield", agency: "brightline", channel: "paid_search", label: "Search management fee", kind: "agency_fee", payer: "agency_billable", amount: 3_500_00, cadence: "monthly", starts: -150, next: 11, by: "maya" },
  { key: "f-google-media", brand: "wrenfield", agency: "brightline", channel: "paid_search", label: "Google Ads media", kind: "media_spend", payer: "client_paid", amount: 20_000_00, cadence: "monthly", starts: -150, planned: 20_000_00, actual: 18_800_00, by: "maya" },
  { key: "f-loop-shoot", brand: "wrenfield", agency: "loop", channel: "social", label: "Linen shoot production", kind: "agency_fee", payer: "agency_billable", amount: 6_500_00, cadence: "one_off", starts: -5, next: 8, by: "maya" },
  { key: "f-k-brightline", brand: "kestrel", agency: "brightline", channel: "paid_search", label: "Search management fee", kind: "agency_fee", payer: "agency_billable", amount: 2_800_00, cadence: "monthly", starts: -300, next: 6, by: "jon" },
];

export type World = {
  brands: Record<string, { id: string; slug: string }>;
  agencies: Record<string, string>;
  people: Record<string, string>;
  channels: Record<string, string>;
  updates: Record<string, string>;
  strategy: Record<string, string>;
  campaigns: Record<string, string>;
  plans: Record<string, string>;
  dependencies: Record<string, string>;
  launches: Record<string, string>;
  outcomes: Record<string, string>;
  tasks: Record<string, string>;
  fees: Record<string, string>;
  /** Sample analytics sources (no figures until synced: the seed syncs them, tests do when needed). */
  sources: Record<string, string>;
};

const fill = (text: string, today: Date) => text.replaceAll("{shoot}", formatDay(at(SHOOT_IN_DAYS, today), today));

/** Create the demo world in an EMPTY database. */
export async function seedWorld(db: PrismaClient, today = todayIn("Australia/Sydney")): Promise<World> {
  const w: World = { brands: {}, agencies: {}, people: {}, channels: {}, updates: {}, strategy: {}, campaigns: {}, plans: {}, dependencies: {}, launches: {}, outcomes: {}, tasks: {}, fees: {}, sources: {} };
  const d = (n: number) => at(n, today);
  const brandId = (key: string) => w.brands[key].id;
  const channelId = (brand: string, slug: string) => w.channels[`${brand}/${slug}`];

  for (const b of BRANDS) {
    const brand = await db.brand.create({ data: { slug: b.key, name: b.name } });
    w.brands[b.key] = { id: brand.id, slug: brand.slug };
    for (const [i, [slug, name]] of b.channels.entries()) {
      const c = await db.channel.create({ data: { brandId: brand.id, slug, name, sortOrder: i } });
      w.channels[`${b.key}/${slug}`] = c.id;
    }
  }
  for (const a of AGENCIES) w.agencies[a.key] = (await db.agency.create({ data: { name: a.name } })).id;
  for (const [brand, agency, channel, started, ended] of APPOINTMENTS) {
    await db.appointment.create({
      data: {
        brandId: brandId(brand),
        agencyId: w.agencies[agency],
        channelId: channelId(brand, channel),
        startsOn: d(-started),
        endsOn: ended === undefined ? null : d(-ended),
      },
    });
  }
  for (const p of PEOPLE) w.people[p.key] = (await db.user.create({ data: { name: p.name, email: p.email } })).id;
  for (const a of ACCESS) {
    await db.membership.create({
      data: {
        userId: w.people[a.person],
        brandId: brandId(a.brand),
        role: a.role,
        agencyId: a.agency ? w.agencies[a.agency] : null,
        financeAccess: a.finance ?? "none",
        defaultChannelId: a.channel ? channelId(a.brand, a.channel) : null,
      },
    });
  }

  for (const s of STRATEGY) {
    const row = await db.strategyItem.create({
      data: {
        brandId: brandId(s.brand),
        lineageId: `${s.brand}-${s.lineage}`,
        version: s.version,
        kind: s.kind,
        title: s.title,
        body: s.body ?? "",
        metric: s.metric ?? null,
        baseline: s.baseline ?? null,
        target: s.target ?? null,
        ownerId: s.owner ? w.people[s.owner] : null,
        happensOn: s.happens === undefined ? null : d(s.happens),
        effectiveFrom: d(s.from),
        effectiveTo: s.to === null ? null : d(s.to),
        reason: s.reason,
        createdById: w.people[s.owner ?? (s.brand === "kestrel" ? "jon" : "maya")],
        createdAt: d(s.from),
      },
    });
    w.strategy[`${s.lineage}@${s.version}`] = row.id;
  }
  for (const x of DECISIONS) {
    await db.decision.create({ data: { brandId: brandId(x.brand), title: x.title, outcome: x.outcome, reason: x.reason, decidedOn: d(-x.daysAgo), decidedById: w.people[x.by] } });
  }

  for (const c of CAMPAIGNS) {
    const row = await db.campaign.create({
      data: { brandId: brandId(c.brand), name: c.name, summary: c.summary, startsOn: d(c.starts), endsOn: d(c.ends), launchOn: c.launch === undefined ? null : d(c.launch), status: c.status, ownerId: w.people[c.owner] },
    });
    w.campaigns[c.key] = row.id;
  }
  for (const p of PLANS) {
    const plan = await db.channelPlan.create({
      data: {
        brandId: brandId(p.brand),
        campaignId: w.campaigns[p.campaign],
        channelId: channelId(p.brand, p.channel),
        agencyId: p.agency ? w.agencies[p.agency] : null,
        scope: p.scope ?? "brand_shared",
        createdById: w.people[p.by],
        versions: {
          create: {
            version: 1,
            title: p.title,
            objective: p.objective,
            audience: p.audience,
            message: p.message,
            messageLineageId: p.messageLineage ? `${p.brand}-${p.messageLineage}` : null,
            brief: fill(p.brief, today),
            assets: p.assets,
            startsOn: d(p.starts),
            endsOn: d(p.ends),
            launchOn: p.launch === undefined ? null : d(p.launch),
            status: p.status,
            ownerId: w.people[p.by],
            changeNote: "First version",
            createdById: w.people[p.by],
          },
        },
      },
    });
    w.plans[p.key] = plan.id;
  }
  for (const x of DEPENDENCIES) {
    const row = await db.dependency.create({
      data: {
        brandId: brandId(x.brand),
        campaignId: w.campaigns[x.campaign],
        neededByPlanId: x.plan ? w.plans[x.plan] : null,
        title: x.title,
        neededOn: x.needed === undefined ? null : d(x.needed),
        ownerChannelId: x.ownerChannel ? channelId(x.brand, x.ownerChannel) : null,
        createdById: w.people[x.by],
      },
    });
    w.dependencies[x.key] = row.id;
  }

  for (const p of POSTS) {
    const u = await db.update.create({
      data: {
        brandId: brandId(p.brand),
        agencyId: p.agency ? w.agencies[p.agency] : null,
        channelId: channelId(p.brand, p.channel),
        kind: p.kind,
        scope: p.scope,
        title: fill(p.title, today),
        body: fill(p.body, today),
        observedOn: d(-p.daysAgo),
        sourceRef: p.sourceRef,
        sourceUrl: p.sourceUrl ?? null,
        campaignId: p.campaign ? w.campaigns[p.campaign] : null,
        audience: p.audience ?? null,
        response: p.response ?? null,
        ownerId: w.people[p.by],
        origin: "seed",
        externalId: p.key,
      },
    });
    w.updates[p.key] = u.id;
  }

  for (const l of LAUNCHES) {
    const row = await db.launch.create({
      data: {
        brandId: brandId(l.brand),
        campaignId: l.campaign ? w.campaigns[l.campaign] : null,
        title: l.title,
        targets: l.targets,
        kpi: l.kpi,
        metric: l.metric,
        comparison: l.comparison,
        releasedOn: l.released === undefined ? null : d(l.released),
        reviewOn: l.review === undefined ? null : d(l.review),
        createdById: w.people[l.by],
        implementerId: l.implementer ? w.people[l.implementer] : null,
      },
    });
    w.launches[l.key] = row.id;
  }
  for (const o of OUTCOMES) {
    const row = await db.outcome.create({
      data: {
        brandId: brandId(o.brand),
        launchId: w.launches[o.launch],
        title: o.title,
        result: o.result,
        strength: o.strength,
        summary: o.summary,
        caveat: o.caveat,
        baseline: o.baseline ?? null,
        current: o.current ?? null,
        reviewedOn: d(o.reviewed),
        reviewedById: w.people[o.by],
        approved: true,
        approvedById: w.people.maya,
      },
    });
    w.outcomes[o.key] = row.id;
  }
  for (const t of TASKS) {
    const row = await db.task.create({
      data: {
        brandId: brandId(t.brand),
        title: t.title,
        detail: t.detail ?? "",
        status: t.status,
        campaignId: t.campaign ? w.campaigns[t.campaign] : null,
        planId: t.plan ? w.plans[t.plan] : null,
        launchId: t.launch ? w.launches[t.launch] : null,
        ownerChannelId: t.channel ? channelId(t.brand, t.channel) : null,
        creatorId: w.people[t.by],
        assigneeId: t.assignee ? w.people[t.assignee] : null,
        implementerId: t.implementer ? w.people[t.implementer] : null,
        dueOn: t.due === undefined ? null : d(t.due),
        completedOn: t.completed === undefined ? null : d(t.completed),
        createdAt: d(t.created),
      },
    });
    w.tasks[t.key] = row.id;
  }
  for (const t of TASKS) {
    for (const n of t.needs ?? []) await db.taskDependency.create({ data: { taskId: w.tasks[t.key], dependsOnId: w.tasks[n] } });
  }
  for (const u of INSIGHT_USES) {
    await db.insightUse.create({
      data: {
        brandId: brandId(u.brand),
        updateId: w.updates[u.post],
        channelId: channelId(u.brand, u.channel),
        planId: u.plan ? w.plans[u.plan] : null,
        action: u.action,
        usedOn: d(-u.daysAgo),
        recordedById: w.people[u.by],
      },
    });
  }

  for (const f of FEES) {
    const row = await db.feeSchedule.create({
      data: {
        brandId: brandId(f.brand),
        agencyId: f.agency ? w.agencies[f.agency] : null,
        channelId: f.channel ? channelId(f.brand, f.channel) : null,
        label: f.label,
        kind: f.kind,
        payer: f.payer,
        amountCents: f.amount,
        cadence: f.cadence,
        startsOn: d(f.starts),
        nextInvoiceOn: f.next === undefined ? null : d(f.next),
        paymentTermsDays: f.terms ?? 14,
        plannedCents: f.planned ?? null,
        actualCents: f.actual ?? null,
        createdById: w.people[f.by],
      },
    });
    w.fees[f.key] = row.id;
  }
  // Last month's management fee: already invoiced and paid.
  await db.invoice.create({
    data: { brandId: brandId("wrenfield"), scheduleId: w.fees["f-brightline"], occurrenceOn: d(-19), amountCents: 3_500_00, currency: "AUD", status: "paid", dueOn: d(-5), issuedOn: d(-19), paidOn: d(-8) },
  });

  // Illustrative site figures, clearly labelled as samples, so launch monitoring has something to show.
  for (const b of ["wrenfield", "kestrel"]) {
    const s = await db.analyticsSource.create({ data: { brandId: brandId(b), kind: "sample", property: "sample" } });
    w.sources[b] = s.id;
  }
  await db.trackingNote.create({ data: { sourceId: w.sources.wrenfield, day: d(-40), note: "New cookie consent banner went live; some visits stopped being counted." } });

  await seedAccountReview(db, today);
  return w;
}

// ---------------------------------------------------------------------------------------------
// The monthly account review. Written so it can also top up a demo database that already holds the
// rest of the world (the live demo site): it looks everything up by name and adds only what is missing.
// ---------------------------------------------------------------------------------------------

const firstOfMonth = (d: Date, shift = 0) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + shift, 1));
const lastOfMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));

export const PROFILES = [
  { brand: "wrenfield", businessModel: "Online retail", outcomeMetric: "Net online sales", outcomeUnit: "money", outcomeSource: "Shopify order export, net of returns", reportingOwner: "Grace Lim, brand team" },
  { brand: "kestrel", businessModel: "Online and in-store retail", outcomeMetric: "E-bike orders", outcomeUnit: "count", outcomeSource: "Order system export", reportingOwner: "Jon Avery" },
] as const;

/** month: 0 is this month, -1 last month. observed undefined means the figure isn't in yet. */
export const SCORES: { brand: string; month: number; metric: string; unit: "money" | "count" | "percent"; target: number; observed?: number; coverage: "missing" | "partial" | "reconciled"; source: string; owner: string }[] = [
  { brand: "wrenfield", month: -1, metric: "Net online sales", unit: "money", target: 210_000, observed: 198_000, coverage: "reconciled", source: "Shopify order export (illustrative)", owner: "Grace Lim" },
  { brand: "wrenfield", month: -1, metric: "Linen product page conversion rate", unit: "percent", target: 2.6, observed: 2.3, coverage: "reconciled", source: "GA4, linen product pages (illustrative)", owner: "Grace Lim" },
  { brand: "wrenfield", month: 0, metric: "Net online sales", unit: "money", target: 240_000, observed: 96_500, coverage: "partial", source: "Shopify order export (illustrative)", owner: "Grace Lim" },
  { brand: "wrenfield", month: 0, metric: "Linen product page conversion rate", unit: "percent", target: 2.6, coverage: "missing", source: "GA4, linen product pages", owner: "Grace Lim" },
  { brand: "kestrel", month: -1, metric: "E-bike orders", unit: "count", target: 160, coverage: "missing", source: "Order system export", owner: "Jon Avery" },
];

export const FOLLOW_UPS: { brand: string; title: string; owner: string; raised: number; review: number; done?: number; note?: string; by: string }[] = [
  { brand: "wrenfield", title: "Confirm linen stock depth before raising search spend", owner: "Merchandising lead", raised: -6, review: 3, by: "maya" },
  { brand: "wrenfield", title: "Link the size guide from every dress page", owner: "Priya Shah, Signal Search", raised: -20, review: -10, done: -11, note: "Linked from all 46 dress pages; first visits are coming in (illustrative).", by: "maya" },
];

/** [brand, channel, month, fee, planned media, actual media] in dollars. */
export const CHANNEL_MONTHS: [string, string, number, number, number, number][] = [
  ["wrenfield", "seo", -1, 1_000, 0, 0],
  ["wrenfield", "paid_search", -1, 3_500, 20_000, 18_800],
  ["wrenfield", "social", -1, 0, 8_000, 8_600],
  ["wrenfield", "crm", -1, 0, 1_200, 1_150],
  ["wrenfield", "seo", 0, 1_000, 0, 0],
  ["wrenfield", "paid_search", 0, 3_500, 20_000, 9_400],
  ["wrenfield", "social", 0, 6_500, 8_000, 3_900],
  ["wrenfield", "crm", 0, 0, 1_200, 400],
  ["kestrel", "paid_search", -1, 2_800, 15_000, 15_400],
];

export const REPORT_NOTES = [
  {
    brand: "wrenfield",
    month: -1,
    body: "Net online sales finished at A$198,000, 6% under target, with linen pre-orders ahead of forecast (illustrative).\n\nSearch found growing questions about how the linen dress fits, and size and fit notes on dress pages showed a moderate gain. The fit video in ads was inconclusive, so it will be retested at full price.\n\nNext: confirm stock depth before raising search spend, and add a fit demonstration to the shoot.",
  },
];

export async function seedAccountReview(db: PrismaClient, today = todayIn("Australia/Sydney")) {
  const brands = new Map((await db.brand.findMany({ select: { id: true, slug: true } })).map((b) => [b.slug, b.id]));
  const users = new Map((await db.user.findMany({ select: { id: true, email: true } })).map((u) => [u.email, u.id]));
  const by = (key: string) => users.get(PEOPLE.find((p) => p.key === key)!.email)!;
  const lead = (brand: string) => by(brand === "kestrel" ? "jon" : "maya");
  let added = 0;

  for (const p of PROFILES) {
    const id = brands.get(p.brand);
    if (!id) continue;
    const r = await db.brand.updateMany({ where: { id, outcomeMetric: null }, data: { businessModel: p.businessModel, outcomeMetric: p.outcomeMetric, outcomeUnit: p.outcomeUnit, outcomeSource: p.outcomeSource, reportingOwner: p.reportingOwner } });
    added += r.count;
  }
  for (const s of SCORES) {
    const brandId = brands.get(s.brand);
    if (!brandId) continue;
    const month = firstOfMonth(today, s.month);
    const through = s.observed === undefined ? null : s.month === 0 ? new Date(Math.max(month.getTime(), at(-1, today).getTime())) : lastOfMonth(month);
    const exists = await db.outcomeScore.count({ where: { brandId, month, metricKey: s.metric.toLowerCase() } });
    if (exists) continue;
    await db.outcomeScore.create({
      data: { brandId, month, metric: s.metric, metricKey: s.metric.toLowerCase(), unit: s.unit, target: s.target, observed: s.observed ?? null, coverage: s.coverage, dataThrough: through, source: s.source, dataOwner: s.owner, createdById: lead(s.brand), updatedById: lead(s.brand) },
    });
    added++;
  }
  for (const f of FOLLOW_UPS) {
    const brandId = brands.get(f.brand);
    if (!brandId || (await db.decision.count({ where: { brandId, title: f.title } }))) continue;
    await db.decision.create({
      data: { brandId, title: f.title, outcome: "approved", reason: "", decidedOn: at(f.raised, today), decidedById: by(f.by), owner: f.owner, reviewBy: at(f.review, today), doneOn: f.done === undefined ? null : at(f.done, today), doneNote: f.note ?? "" },
    });
    added++;
  }
  for (const [brand, slug, m, fee, planned, actual] of CHANNEL_MONTHS) {
    const brandId = brands.get(brand);
    if (!brandId) continue;
    const channel = await db.channel.findFirst({ where: { brandId, slug }, select: { id: true } });
    if (!channel) continue;
    const month = firstOfMonth(today, m);
    if (await db.channelMonth.count({ where: { brandId, channelId: channel.id, month } })) continue;
    const appointed = await db.appointment.findFirst({ where: { brandId, channelId: channel.id, startsOn: { lte: lastOfMonth(month) }, OR: [{ endsOn: null }, { endsOn: { gte: month } }] }, orderBy: { startsOn: "desc" }, select: { agencyId: true } });
    await db.channelMonth.create({
      data: { brandId, channelId: channel.id, agencyId: appointed?.agencyId ?? null, month, feeCents: fee * 100, plannedCents: planned * 100, actualCents: actual * 100, createdById: lead(brand), updatedById: lead(brand) },
    });
    added++;
  }
  for (const n of REPORT_NOTES) {
    const brandId = brands.get(n.brand);
    if (!brandId) continue;
    const month = firstOfMonth(today, n.month);
    if (await db.reportNote.count({ where: { brandId, month } })) continue;
    await db.reportNote.create({ data: { brandId, month, body: n.body, updatedById: lead(n.brand) } });
    added++;
  }
  // Suggested responses on the demo market insights.
  for (const p of POSTS.filter((x) => x.response)) {
    const brandId = brands.get(p.brand);
    if (!brandId) continue;
    added += (await db.update.updateMany({ where: { brandId, origin: "seed", externalId: p.key, response: null }, data: { response: p.response } })).count;
  }
  return added;
}
