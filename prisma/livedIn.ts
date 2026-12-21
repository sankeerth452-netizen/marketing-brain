// Six months of history on top of the demo world, so the demo site looks like a workspace that has
// been in daily use: earlier campaigns with their plans, findings, tasks, launches and reviewed
// results; proposals in every state; monthly business figures and channel costs; saved Brand chat
// conversations, a drafted case study, an imported brief and a partner key.
//
// Used by `npm run db:seed` only (the tests use the plain world, so their counts stay fixed).
// Safe to run on a demo database that already has it: it checks for its own first record and stops.
// Recent activity (proposals, chats, the case study, the brief, the key) goes through the app's own
// data functions, as the people involved, so notices, history and links are exactly what the app
// would make. Older history is written with its real dates. All figures are illustrative.
import { randomUUID } from "node:crypto";
import type { Comparison, DecisionOutcome, EvidenceStrength, OutcomeResult, PlanStatus, PrismaClient, ProposalStatus, Role, Scope, StrategyKind, TaskStatus, UpdateKind } from "@prisma/client";
import { monthEnd as lastOfMonth, shiftMonth as firstOfMonth, toDay, todayIn } from "../src/lib/dates";
import { createKey } from "../src/lib/data/apiKeys";
import { decideBriefItem, getBrief, importBrief } from "../src/lib/data/briefs";
import { draftCaseStudy } from "../src/lib/data/caseStudies";
import { ask } from "../src/lib/data/chat";
import { reviewNotifications, staleNotifications } from "../src/lib/data/jobs";
import { findViewer } from "../src/lib/data/memberships";
import { createProposal, routeProposal } from "../src/lib/data/proposals";

const MARKER = "h-bf-plan";
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Extra people, so each team has more than one person in it. */
export const MORE_PEOPLE = [
  { key: "olivia", name: "Olivia Park", email: "olivia@wrenfield.test", brand: "wrenfield", role: "brand_member" as Role, agency: null, channel: null },
  { key: "marcus", name: "Marcus Webb", email: "marcus@signalsearch.test", brand: "wrenfield", role: "agency_member" as Role, agency: "Signal Search", channel: "seo" },
  { key: "hana", name: "Hana Sato", email: "hana@brightline.test", brand: "wrenfield", role: "agency_member" as Role, agency: "Brightline Media", channel: "paid_search" },
  { key: "ruby", name: "Ruby Tan", email: "ruby@kestrel.test", brand: "kestrel", role: "brand_member" as Role, agency: null, channel: null },
];

const EMAIL: Record<string, string> = {
  maya: "maya@wrenfield.test", tom: "tom@wrenfield.test", grace: "grace@wrenfield.test", jon: "jon@kestrel.test",
  priya: "priya@signalsearch.test", ben: "ben@brightline.test", ava: "ava@brightline.test", leah: "leah@loopsocial.test", sam: "sam@loopsocial.test",
  ...Object.fromEntries(MORE_PEOPLE.map((p) => [p.key, p.email])),
};
const AGENCY: Record<string, string> = { signal: "Signal Search", brightline: "Brightline Media", loop: "Loop Social" };

type StrategySeed = { brand: string; lineage: string; kind: StrategyKind; title: string; body?: string; happens?: number; from: number; to?: number; reason: string; by: string };
const STRATEGY: StrategySeed[] = [
  { brand: "wrenfield", lineage: "msg-gifts", kind: "message", title: "Gifts made from natural fabrics", body: "Approved for the Christmas gift guide across every channel.", from: -40, reason: "Approved for the gift guide.", by: "maya" },
  { brand: "wrenfield", lineage: "msg-bf", kind: "message", title: "Our best prices of the year on knitwear", body: "Black Friday and Cyber Week only.", from: -50, to: -22, reason: "Black Friday has ended.", by: "maya" },
  { brand: "wrenfield", lineage: "msg-wool", kind: "message", title: "Autumn wool, made to last", body: "Approved for the autumn wool preview. Lead with warmth and care, not price.", from: -3, reason: "Approved with buying for the autumn preview.", by: "maya" },
  { brand: "wrenfield", lineage: "moment-bf", kind: "moment", title: "Black Friday", happens: -29, from: -80, reason: "Agreed with buying.", by: "maya" },
  { brand: "wrenfield", lineage: "moment-xmas-cutoff", kind: "moment", title: "Last order date for Christmas delivery", happens: -4, from: -40, reason: "Set with the warehouse.", by: "maya" },
  { brand: "wrenfield", lineage: "moment-wool", kind: "moment", title: "Autumn wool preview opens to loyalty members", happens: 85, from: -3, reason: "Agreed with buying.", by: "maya" },
  { brand: "kestrel", lineage: "k-msg-kids", kind: "message", title: "Their first real bike", body: "Approved for the Christmas kids' bikes campaign.", from: -45, reason: "Approved for Christmas.", by: "jon" },
  { brand: "kestrel", lineage: "k-moment-xmas", kind: "moment", title: "Christmas delivery cut-off", happens: -5, from: -45, reason: "Set with the courier.", by: "jon" },
];

type CampaignSeed = { key: string; brand: string; name: string; summary: string; starts: number; ends: number; launch: number; status: "planning" | "live" | "reviewed"; owner: string };
const CAMPAIGNS: CampaignSeed[] = [
  { key: "bf", brand: "wrenfield", name: "Black Friday and Cyber Week", summary: "Four days of offers on knitwear and basics, led by early access for loyalty members and search.", starts: -45, ends: -24, launch: -29, status: "reviewed", owner: "maya" },
  { key: "gift", brand: "wrenfield", name: "Christmas gift guide", summary: "A gift guide for linen sleepwear, scarves and accessories, with the last order dates for Christmas delivery.", starts: -38, ends: 3, launch: -24, status: "live", owner: "maya" },
  { key: "wool", brand: "wrenfield", name: "Autumn wool preview", summary: "Preview the autumn wool range to loyalty members a week before it goes on general sale.", starts: 70, ends: 130, launch: 85, status: "planning", owner: "maya" },
  { key: "k-xmas", brand: "kestrel", name: "Christmas kids' bikes", summary: "Kids' bikes for Christmas, with a size guide and the delivery cut-off front and centre.", starts: -40, ends: 2, launch: -26, status: "live", owner: "jon" },
  { key: "k-service", brand: "kestrel", name: "Spring service week", summary: "Fill the workshop in the quiet weeks with a spring service offer.", starts: -110, ends: -90, launch: -104, status: "reviewed", owner: "jon" },
];

type PlanSeed = { key: string; campaign: string; channel: string; agency?: string; by: string; title: string; objective: string; audience: string; message: string; lineage: string; brief: string; assets: string; starts: number; ends: number; launch: number; status: PlanStatus };
const PLANS: PlanSeed[] = [
  { key: "bf-seo", campaign: "bf", channel: "seo", agency: "signal", by: "priya", title: "Black Friday landing page", objective: "Rank a Black Friday page for knitwear sale searches before the peak", audience: "Knitwear buyers", message: "Our best prices of the year on knitwear", lineage: "msg-bf", brief: "A Black Friday page live three weeks early, so it can rank before searches peak.", assets: "Landing page, FAQ", starts: -50, ends: -24, launch: -29, status: "reviewed" },
  { key: "bf-paid", campaign: "bf", channel: "paid_search", agency: "brightline", by: "ben", title: "Black Friday search ads", objective: "Win knitwear sale searches over the four days", audience: "Knitwear buyers", message: "Our best prices of the year on knitwear", lineage: "msg-bf", brief: "Search ads for knitwear, basics and gift cards, budget front-loaded to Friday and Monday.", assets: "Search ads, sitelinks", starts: -36, ends: -24, launch: -29, status: "reviewed" },
  { key: "bf-social", campaign: "bf", channel: "social", agency: "loop", by: "leah", title: "Cyber Week countdown posts", objective: "Build interest in the week before", audience: "Followers and lookalikes", message: "Our best prices of the year on knitwear", lineage: "msg-bf", brief: "Countdown stories for seven days, then three product posts over the weekend.", assets: "7 stories, 3 posts", starts: -40, ends: -24, launch: -29, status: "reviewed" },
  { key: "bf-crm", campaign: "bf", channel: "crm", by: "tom", title: "Black Friday early access emails", objective: "Sales from loyalty members before the public sale", audience: "Loyalty members", message: "Our best prices of the year on knitwear", lineage: "msg-bf", brief: "Three emails: early access, public launch, last chance.", assets: "3 emails", starts: -40, ends: -24, launch: -29, status: "reviewed" },
  { key: "gift-seo", campaign: "gift", channel: "seo", agency: "signal", by: "priya", title: "Gift guide collection page", objective: "Rank for gift searches in December", audience: "Gift buyers", message: "Gifts made from natural fabrics", lineage: "msg-gifts", brief: "Gift ideas under A$50, A$100 and A$200, with the last order dates at the top.", assets: "Collection page", starts: -36, ends: 3, launch: -24, status: "live" },
  { key: "gift-paid", campaign: "gift", channel: "paid_search", agency: "brightline", by: "ben", title: "Gift guide shopping ads", objective: "Sell linen sleepwear and accessories as gifts", audience: "Gift buyers", message: "Gifts made from natural fabrics", lineage: "msg-gifts", brief: "Shopping ads for sleepwear, scarves and accessories, with last order date labels.", assets: "Shopping ads", starts: -30, ends: 3, launch: -24, status: "live" },
  { key: "gift-social", campaign: "gift", channel: "social", agency: "loop", by: "leah", title: "Gift ideas reels", objective: "Show gift ideas in use", audience: "Followers and gift buyers", message: "Gifts made from natural fabrics", lineage: "msg-gifts", brief: "Eight short gift reels, two a week, price on screen.", assets: "8 reels", starts: -32, ends: 3, launch: -24, status: "live" },
  { key: "gift-crm", campaign: "gift", channel: "crm", by: "tom", title: "Last order date email series", objective: "Gift sales before the Christmas cut-off", audience: "All subscribers", message: "Gifts made from natural fabrics", lineage: "msg-gifts", brief: "Gift guide launch email, then two reminders before the last order date.", assets: "3 emails", starts: -30, ends: -4, launch: -24, status: "live" },
  { key: "wool-crm", campaign: "wool", channel: "crm", by: "tom", title: "Loyalty preview email", objective: "Early wool sales from loyalty members", audience: "Loyalty members", message: "Autumn wool, made to last", lineage: "msg-wool", brief: "One preview email with a week of early access, then a reminder.", assets: "2 emails", starts: 75, ends: 95, launch: 85, status: "planned" },
  { key: "wool-social", campaign: "wool", channel: "social", agency: "loop", by: "leah", title: "Wool preview teaser", objective: "Build interest before the preview", audience: "Followers", message: "Autumn wool, made to last", lineage: "msg-wool", brief: "Three teaser posts of the wool range in the week before the preview.", assets: "3 posts", starts: 78, ends: 95, launch: 85, status: "planned" },
  { key: "k-xmas-paid", campaign: "k-xmas", channel: "paid_search", agency: "brightline", by: "ava", title: "Kids' bike search ads", objective: "Kids' bike orders before the cut-off", audience: "Parents and grandparents", message: "Their first real bike", lineage: "k-msg-kids", brief: "Search ads for kids' bikes by age, sending traffic to the size guide.", assets: "Search ads", starts: -35, ends: 2, launch: -26, status: "live" },
  { key: "k-xmas-seo", campaign: "k-xmas", channel: "seo", agency: "signal", by: "priya", title: "Kids' bike size guide", objective: "Answer 'what size bike' searches", audience: "Parents and grandparents", message: "Their first real bike", lineage: "k-msg-kids", brief: "A size guide by age and height, linked from every kids' bike page.", assets: "Size guide page", starts: -38, ends: 2, launch: -26, status: "live" },
  { key: "k-service-seo", campaign: "k-service", channel: "seo", agency: "signal", by: "priya", title: "Service booking page", objective: "Rank for bike service searches", audience: "Local riders", message: "Skip the traffic, not the workout", lineage: "k-msg", brief: "A service booking page with prices and the next free slots.", assets: "Booking page", starts: -115, ends: -90, launch: -104, status: "reviewed" },
];

type PostSeed = { key: string; brand: string; channel: string; by: string; agency?: string; kind: UpdateKind; scope: Scope; daysAgo: number; title: string; body: string; source: string; url?: string; campaign?: string; audience?: string; response?: string };
const TRENDS = (q: string) => `https://trends.google.com/trends/explore?geo=AU&q=${encodeURIComponent(q)}`;
const POSTS: PostSeed[] = [
  { key: MARKER, brand: "wrenfield", channel: "crm", by: "tom", kind: "planned", scope: "brand_shared", daysAgo: 52, campaign: "bf", audience: "Loyalty members", title: "Black Friday early access goes to loyalty members first", body: "Loyalty members get early access from Wednesday evening, two days before the public sale. Three emails: early access, public launch and last chance.", source: "Email calendar" },
  { key: "h-bf-keywords", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "signal", scope: "brand_shared", daysAgo: 48, campaign: "bf", title: "Searches for \"knitwear sale\" start climbing three weeks before Black Friday", body: "Last year, searches for knitwear sale and wool jumper sale rose from early November and peaked on the Friday (illustrative). Our knitwear sale page was on page two of Google for most of that time.", source: "Search Console and Google Trends, last November", url: TRENDS("knitwear sale"), response: "Put the Black Friday page live by early November so it can climb before the peak, and start search ads a week earlier." },
  { key: "h-bf-creative", brand: "wrenfield", channel: "social", by: "leah", agency: "loop", kind: "test", scope: "brand_shared", daysAgo: 41, campaign: "bf", title: "Countdown posts beat product grids in the Black Friday teaser test", body: "Over 7 days, countdown-style stories got about twice the link clicks of product-grid posts (illustrative).\n\nTest conditions: same audience, same budget, 4 posts each, no discount shown in either.", source: "Meta Ads Manager, teaser test" },
  { key: "h-email-subject", brand: "wrenfield", channel: "crm", by: "tom", kind: "test", scope: "brand_shared", daysAgo: 44, title: "Subject lines naming the fabric beat subject lines naming the discount", body: "Across two sends, subject lines naming the fabric (merino, linen) opened about 9% better than ones leading with the discount (illustrative).\n\nTest conditions: 50/50 split, about 18,000 recipients per send.", source: "Klaviyo A/B test" },
  { key: "h-bf-live", brand: "wrenfield", channel: "paid_search", by: "ben", agency: "brightline", kind: "live", scope: "brand_shared", daysAgo: 29, campaign: "bf", title: "Black Friday search ads are live", body: "Ads for knitwear, basics and gift cards went live at 6am. Budget is front-loaded to Friday and Monday.", source: "Google Ads" },
  { key: "h-bf-stockout", brand: "wrenfield", channel: "social", by: "sam", agency: "loop", kind: "question", scope: "brand_shared", daysAgo: 27, campaign: "bf", audience: "Knitwear buyers", title: "Shoppers asking when the grey merino jumper will be back", body: "About 25 comments and DMs asked when the grey merino crew will be restocked (illustrative). Several asked to be told when it's back.", source: "Instagram comments and DMs" },
  { key: "h-bf-email-result", brand: "wrenfield", channel: "crm", by: "tom", kind: "result", scope: "brand_shared", daysAgo: 26, campaign: "bf", title: "Early access email drove the biggest sales day of the year", body: "The early access email opened at 48% and brought about A$31,000 in sales on the Wednesday (illustrative). Loyalty members made up 62% of Black Friday orders.", source: "Klaviyo and Shopify" },
  { key: "h-bf-paid-result", brand: "wrenfield", channel: "paid_search", by: "ben", agency: "brightline", kind: "result", scope: "brand_shared", daysAgo: 23, campaign: "bf", title: "Black Friday search returned about A$6 for every A$1 spent", body: "Search ads spent A$9,400 over the four days and brought about A$57,000 in sales (illustrative). Return was highest on brand searches and lowest on generic \"jumper\" searches.", source: "Google Ads and GA4" },
  { key: "h-bf-caveat", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "caveat", scope: "brand_shared", daysAgo: 22, campaign: "bf", title: "Part of the Black Friday lift came from a press mention", body: "A national news site listed Wrenfield in a Black Friday roundup on the Friday. Brand searches doubled that day, so not all of the lift can be credited to the ads or the landing page.", source: "Search Console, brand searches" },
  { key: "h-gift-plan", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "planned", scope: "brand_shared", daysAgo: 36, campaign: "gift", title: "Gift guide page goes live on the 28th", body: "A new collection page with gift ideas under A$50, A$100 and A$200, and the last order dates for Christmas delivery at the top.", source: "Signal Search content plan" },
  { key: "h-gift-signal", brand: "wrenfield", channel: "seo", by: "marcus", agency: "signal", kind: "signal", scope: "brand_shared", daysAgo: 33, campaign: "gift", audience: "Gift buyers", title: "\"Linen pyjamas gift\" searches are well up on last year", body: "Searches for linen pyjamas and linen sleepwear gifts are running about 40% ahead of the same weeks last year (illustrative).", source: "Google Trends, Australia", url: TRENDS("linen pyjamas"), response: "Put linen sleepwear at the top of the gift guide and in the first gift email." },
  { key: "h-gift-reels", brand: "wrenfield", channel: "social", by: "leah", agency: "loop", kind: "result", scope: "brand_shared", daysAgo: 20, campaign: "gift", title: "Gift reels with the price on screen got more saves", body: "Of eight gift reels, the four showing the price on screen got about 60% more saves (illustrative). Comments asked about gift wrapping.", source: "Instagram insights" },
  { key: "h-gift-wrap-q", brand: "wrenfield", channel: "social", by: "sam", agency: "loop", kind: "question", scope: "brand_shared", daysAgo: 15, campaign: "gift", audience: "Gift buyers", title: "Shoppers keep asking whether we gift wrap", body: "About 30 comments and DMs in two weeks asked about gift wrapping and gift notes (illustrative).", source: "Instagram comments and DMs" },
  { key: "h-gift-shopping", brand: "wrenfield", channel: "paid_search", by: "hana", agency: "brightline", kind: "test", scope: "brand_shared", daysAgo: 12, campaign: "gift", title: "Shopping ads with a last order date label got more clicks", body: "Over 10 days, shopping ads showing \"Order by the 18th for Christmas\" got about 18% more clicks (illustrative).\n\nTest conditions: linen sleepwear only, 50/50 split, about 9,000 impressions per version.", source: "Google Ads experiment" },
  { key: "h-gift-cutoff", brand: "wrenfield", channel: "crm", by: "tom", kind: "planned", scope: "brand_shared", daysAgo: 9, campaign: "gift", title: "Last order date email goes out on the 15th", body: "Final reminder for Christmas delivery to all subscribers, with gift wrapping mentioned for the first time.", source: "Email calendar" },
  { key: "h-gift-result", brand: "wrenfield", channel: "crm", by: "olivia", kind: "result", scope: "brand_shared", daysAgo: 5, campaign: "gift", title: "The gift guide is the top landing page from email", body: "Since it went live, the gift guide has been the most visited page from email, ahead of the home page (illustrative).", source: "GA4, email traffic" },
  { key: "h-returns", brand: "wrenfield", channel: "paid_search", by: "ben", agency: "brightline", kind: "test", scope: "brand_shared", daysAgo: 70, title: "Mentioning free returns in ads made no clear difference", body: "Over 21 days, ads mentioning free returns got about the same click rate as ads without it (illustrative).\n\nTest conditions: knitwear only, about 12,000 impressions per version.", source: "Google Ads experiment" },
  { key: "h-titles", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "result", scope: "brand_shared", daysAgo: 78, title: "Shorter knitwear product titles lost some search traffic", body: "After shortening knitwear product titles, visits from search fell about 9% over four weeks (illustrative). The longer titles carried fabric words people search for, like merino and lambswool.", source: "Search Console, knitwear pages" },
  { key: "h-ugc", brand: "wrenfield", channel: "social", by: "leah", agency: "loop", kind: "signal", scope: "brand_shared", daysAgo: 62, audience: "Women 25-44 dressing for warm-weather work and weekends", title: "Customer try-on videos are outperforming studio content", body: "Over the last month, reposted customer try-on videos reached about 2.5 times more people than studio posts (illustrative).", source: "Instagram insights", response: "Ask loyalty members for try-on videos of the linen range, with permission to repost." },
  { key: "h-sms", brand: "wrenfield", channel: "crm", by: "tom", kind: "test", scope: "brand_shared", daysAgo: 90, title: "SMS reminders recovered more abandoned carts than a second email", body: "Over 4 weeks, an SMS one hour after an abandoned cart recovered more orders than a second email (illustrative).\n\nTest conditions: loyalty members who opted in to SMS only, about 2,100 carts.", source: "Klaviyo flow test" },
  { key: "h-loyalty", brand: "wrenfield", channel: "crm", by: "olivia", kind: "signal", scope: "brand_shared", daysAgo: 21, title: "Loyalty sign-ups doubled in November", body: "About 1,900 people joined the loyalty program in November, roughly double October (illustrative), mostly through the Black Friday early access offer.", source: "Shopify customer export", response: "Welcome new members with the linen launch preview instead of a discount." },
  { key: "h-competitor", brand: "wrenfield", channel: "seo", by: "marcus", agency: "signal", kind: "signal", scope: "brand_shared", daysAgo: 17, title: "A competitor launched a linen dress at a much lower price", body: "A large fast-fashion retailer launched a linen dress at A$59, about 40% below ours (illustrative). Their page ranks above ours for \"linen dress\" this week.", source: "Google search results and the competitor's site", response: "Lead with fabric quality and fit guidance, not price, and keep the size guide prominent." },
  { key: "h-live-size", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "live", scope: "brand_shared", daysAgo: 11, title: "The size guide is now linked from every dress page", body: "All 46 dress pages now link to the size guide, under the size picker.", source: "Site change log" },
  { key: "h-heat", brand: "wrenfield", channel: "social", by: "sam", agency: "loop", kind: "signal", scope: "brand_shared", daysAgo: 8, title: "Heatwave posts lifted interest in breathable fabrics", body: "During last week's heatwave, posts about breathable fabrics got about twice the usual engagement (illustrative).", source: "Instagram insights", response: "Keep a breathable-linen post ready to go whenever a heatwave is forecast." },
  { key: "h-weekend", brand: "wrenfield", channel: "paid_search", by: "hana", agency: "brightline", kind: "signal", scope: "brand_shared", daysAgo: 4, title: "Weekend search costs are rising for linen", body: "Cost per click on linen dress searches is up about 20% on weekends this month (illustrative), as competitors bid more.", source: "Google Ads auction insights", response: "Move some weekend linen budget to weekday mornings, when clicks cost less." },
  { key: "h-paid-draft", brand: "wrenfield", channel: "paid_search", by: "hana", agency: "brightline", kind: "planned", scope: "agency_private", daysAgo: 1, campaign: "summer", title: "Draft: launch-week bid plan", body: "Bids up 30% on linen dress searches for launch week, held back on generic \"dress\" searches.", source: "Brightline Media planning sheet" },
  { key: "h-seo-draft", brand: "wrenfield", channel: "seo", by: "marcus", agency: "signal", kind: "planned", scope: "agency_private", daysAgo: 3, title: "Draft: linen care guide refresh", body: "Add washing and creasing answers to the care guide, based on the questions social keeps getting.", source: "Signal Search content plan" },
  { key: "h-brightline-nov", brand: "wrenfield", channel: "paid_search", by: "ben", agency: "brightline", kind: "result", scope: "finance_restricted", daysAgo: 21, title: "November media spend came in 4% over plan", body: "Black Friday demand pushed spend about A$800 over the monthly plan, agreed with Maya on the Thursday.", source: "Brightline Media billing" },
  { key: "h-loop-invoice", brand: "wrenfield", channel: "social", by: "leah", agency: "loop", kind: "result", scope: "finance_restricted", daysAgo: 12, title: "Gift reels production invoice", body: "Invoice for the eight gift reels, as quoted.", source: "Loop Social billing" },
  { key: "h-spring-plan", brand: "wrenfield", channel: "crm", by: "tom", kind: "planned", scope: "brand_shared", daysAgo: 104, title: "Spring knitwear last-chance email goes out Thursday", body: "Final reminder for the spring knitwear clearance, to everyone who viewed knitwear in the last 60 days.", source: "Email calendar" },
  { key: "h-paid-brand", brand: "wrenfield", channel: "paid_search", by: "hana", agency: "brightline", kind: "signal", scope: "brand_shared", daysAgo: 98, title: "Brand searches are up after the spring clearance", body: "Searches for \"Wrenfield\" are running about 12% above the same weeks last year (illustrative).", source: "Google Ads, brand campaign" },
  { key: "h-social-poll", brand: "wrenfield", channel: "social", by: "sam", agency: "loop", kind: "question", scope: "brand_shared", daysAgo: 95, audience: "Followers", title: "Followers asked for more colours in the linen range", body: "In a story poll of about 1,400 followers, sage and navy were the most-asked-for linen colours (illustrative).", source: "Instagram story poll" },
  { key: "h-seo-audit", brand: "wrenfield", channel: "seo", by: "marcus", agency: "signal", kind: "result", scope: "brand_shared", daysAgo: 88, title: "Site speed fixes cut product page load time by a third", body: "Compressing product images and removing two old scripts brought product page load time from about 3.1 to 2.0 seconds (illustrative).", source: "PageSpeed Insights" },
  { key: "h-crm-welcome", brand: "wrenfield", channel: "crm", by: "olivia", kind: "result", scope: "brand_shared", daysAgo: 84, title: "The new welcome series is converting better", body: "New subscribers who got the three-part welcome series bought within 30 days about 20% more often than those who got the old single email (illustrative).", source: "Klaviyo flow report" },
  { key: "h-paid-pmax", brand: "wrenfield", channel: "paid_search", by: "ben", agency: "brightline", kind: "caveat", scope: "brand_shared", daysAgo: 81, title: "Shopping figures this week include a tracking gap", body: "The checkout tag stopped firing for about 30 hours after a site update. Orders in that window are missing from Google Ads.", source: "Google Ads and Shopify" },
  { key: "h-social-creator", brand: "wrenfield", channel: "social", by: "leah", agency: "loop", kind: "test", scope: "brand_shared", daysAgo: 76, title: "Creator posts drove cheaper clicks than brand posts", body: "Over 14 days, posts from two small creators got link clicks at about 40% lower cost than our own posts (illustrative).\n\nTest conditions: same products, same budget, followers excluded.", source: "Meta Ads Manager" },
  { key: "h-seo-faq", brand: "wrenfield", channel: "seo", by: "priya", agency: "signal", kind: "signal", scope: "brand_shared", daysAgo: 66, audience: "Knitwear buyers", title: "\"How to wash merino\" searches are climbing", body: "Searches for washing and caring for merino have risen steadily for six weeks (illustrative).", source: "Search Console and Google Trends", url: TRENDS("how to wash merino"), response: "Add a merino care section to the knitwear pages and link it from post-purchase emails." },
  { key: "h-crm-bf-plan", brand: "wrenfield", channel: "crm", by: "tom", kind: "planned", scope: "brand_shared", daysAgo: 58, campaign: "bf", title: "Black Friday email plan drafted", body: "Three sends planned: early access for loyalty members, public launch, last chance. Subject lines will lead with the fabric, following the October test.", source: "Email calendar" },
  { key: "h-k-commute", brand: "kestrel", channel: "paid_search", by: "ava", agency: "brightline", kind: "result", scope: "brand_shared", daysAgo: 64, title: "Commuter e-bike ads are bringing more test rides", body: "Test-ride bookings from search ads rose about 25% after adding the store finder to the ads (illustrative).", source: "Google Ads and booking system" },
  { key: "h-k-xmas-plan", brand: "kestrel", channel: "paid_search", by: "ava", agency: "brightline", kind: "planned", scope: "brand_shared", daysAgo: 38, campaign: "k-xmas", title: "Kids' bike ads start on the 26th", body: "Search ads for kids' bikes by age group, sending people to the new size guide.", source: "Google Ads" },
  { key: "h-k-size", brand: "kestrel", channel: "seo", by: "priya", agency: "signal", kind: "signal", scope: "brand_shared", daysAgo: 30, campaign: "k-xmas", audience: "Parents and grandparents", title: "\"What size bike for a 6 year old\" searches peak in December", body: "Searches asking what size bike to buy for a child rise about fourfold in December (illustrative).", source: "Google Trends, Australia", url: TRENDS("what size bike"), response: "Publish the kids' size guide before the ads start and link it from every kids' bike." },
  { key: "h-k-evening", brand: "kestrel", channel: "paid_search", by: "ava", agency: "brightline", kind: "result", scope: "brand_shared", daysAgo: 10, campaign: "k-xmas", title: "Kids' bike searches convert best on weekday evenings", body: "Orders from kids' bike ads are about 30% higher between 7pm and 10pm on weekdays (illustrative).", source: "Google Ads and GA4" },
  { key: "h-k-delivery", brand: "kestrel", channel: "social", by: "ruby", kind: "question", scope: "brand_shared", daysAgo: 6, title: "Customers asking whether bikes arrive assembled", body: "About 15 messages this week asked if kids' bikes arrive ready to ride, and whether they'll arrive before Christmas (illustrative).", source: "Instagram and Facebook messages" },
  { key: "h-k-service", brand: "kestrel", channel: "seo", by: "priya", agency: "signal", kind: "result", scope: "brand_shared", daysAgo: 92, campaign: "k-service", title: "The service booking page now ranks for \"bike service near me\"", body: "The new booking page reached the first page of Google for local service searches within three weeks (illustrative).", source: "Search Console" },
  { key: "h-k-invoice", brand: "kestrel", channel: "paid_search", by: "ava", agency: "brightline", kind: "result", scope: "finance_restricted", daysAgo: 15, title: "November media invoice", body: "Spend on plan. Invoice attached for approval.", source: "Brightline Media billing" },
];

type LaunchSeed = { key: string; brand: string; campaign?: string; title: string; targets: string[]; kpi: string; metric: string; comparison: Comparison; released: number; review: number; by: string; implementer: string };
const LAUNCHES: LaunchSeed[] = [
  { key: "bf-landing", brand: "wrenfield", campaign: "bf", title: "Black Friday landing page", targets: ["/black-friday"], kpi: "Organic landing-page sessions", metric: "sessions", comparison: "new_page", released: -31, review: -3, by: "priya", implementer: "olivia" },
  { key: "bf-email", brand: "wrenfield", campaign: "bf", title: "Black Friday early access emails", targets: ["/knitwear"], kpi: "Orders from email", metric: "conversions", comparison: "before_after", released: -30, review: -2, by: "tom", implementer: "tom" },
  { key: "gift-page", brand: "wrenfield", campaign: "gift", title: "Gift guide collection page", targets: ["/gift-guide"], kpi: "Organic landing-page sessions", metric: "sessions", comparison: "new_page", released: -24, review: 4, by: "priya", implementer: "olivia" },
  { key: "returns", brand: "wrenfield", title: "Free returns line in search ads", targets: ["Paid search campaign 1107"], kpi: "Click-through rate", metric: "clicks", comparison: "before_after", released: -72, review: -44, by: "ben", implementer: "hana" },
  { key: "titles", brand: "wrenfield", title: "Shorter knitwear product titles", targets: ["/collections/knitwear"], kpi: "Organic landing-page sessions", metric: "sessions", comparison: "before_after", released: -106, review: -78, by: "maya", implementer: "marcus" },
  { key: "sms", brand: "wrenfield", title: "SMS abandoned-cart reminder", targets: ["/checkout"], kpi: "Recovered orders", metric: "conversions", comparison: "before_after", released: -88, review: -60, by: "tom", implementer: "tom" },
  { key: "size-link", brand: "wrenfield", campaign: "summer", title: "Size guide link on every dress page", targets: ["/dresses/all"], kpi: "Product page conversion rate", metric: "conversions", comparison: "before_after", released: -11, review: 17, by: "maya", implementer: "olivia" },
  { key: "k-size", brand: "kestrel", campaign: "k-xmas", title: "Kids' bike size guide", targets: ["/kids-size-guide"], kpi: "Organic landing-page sessions", metric: "sessions", comparison: "new_page", released: -28, review: 0, by: "priya", implementer: "priya" },
  { key: "k-service", brand: "kestrel", campaign: "k-service", title: "Service booking page", targets: ["/service"], kpi: "Organic landing-page sessions", metric: "sessions", comparison: "new_page", released: -104, review: -76, by: "priya", implementer: "priya" },
];

type OutcomeSeed = { launch: string; result: OutcomeResult; strength: EvidenceStrength; summary: string; caveat: string; baseline?: string; current?: string; reviewed: number; by: string; approved: boolean };
const OUTCOMES: OutcomeSeed[] = [
  { launch: "bf-landing", result: "gain", strength: "strong", summary: "The new page brought about 1,500 search visits in its first four weeks and reached page one for \"knitwear sale\" (illustrative).", caveat: "A press mention on the Friday doubled brand searches, so part of the traffic came from that.", reviewed: -2, by: "priya", approved: true },
  { launch: "bf-email", result: "gain", strength: "moderate", summary: "Orders from the knitwear pages were about 14% higher in the four weeks after the early access emails, mostly from loyalty members (illustrative).", caveat: "Black Friday lifts every channel, so not all of this is the emails. Next year, hold back a small group to compare.", baseline: "about 3.8 orders a day", current: "about 4.3 orders a day", reviewed: -1, by: "tom", approved: false },
  { launch: "returns", result: "flat", strength: "moderate", summary: "Click-through stayed at about 4.1% with or without the free returns line (illustrative).", caveat: "Knitwear only; other ranges may respond differently.", baseline: "4.1%", current: "4.1%", reviewed: -43, by: "ben", approved: true },
  { launch: "titles", result: "decline", strength: "moderate", summary: "Search visits to knitwear pages fell about 9% in the four weeks after the titles were shortened (illustrative).", caveat: "The season was turning from winter to spring at the same time. The fabric words were put back afterwards.", baseline: "about 190 visits a day", current: "about 175 visits a day", reviewed: -76, by: "priya", approved: true },
  { launch: "sms", result: "gain", strength: "moderate", summary: "Orders through checkout rose about 14% once the SMS reminder was added (illustrative).", caveat: "Only customers who opted in to SMS got it, and they may buy more anyway.", baseline: "about 3.8 a day", current: "about 4.3 a day", reviewed: -59, by: "tom", approved: true },
  { launch: "k-service", result: "gain", strength: "moderate", summary: "The booking page brought about 1,500 search visits in its first four weeks and filled the workshop for the quiet weeks (illustrative).", caveat: "The spring service offer ran at the same time.", reviewed: -75, by: "priya", approved: true },
];

type TaskSeed = { title: string; brand: string; status: TaskStatus; by: string; assignee?: string; implementer?: string; channel?: string; campaign?: string; plan?: string; launch?: string; created: number; due?: number; completed?: number; followUpOf?: string };
const TASKS: TaskSeed[] = [
  { title: "Write the Black Friday landing page copy", brand: "wrenfield", status: "done", by: "priya", assignee: "marcus", implementer: "marcus", channel: "seo", campaign: "bf", plan: "bf-seo", launch: "bf-landing", created: -50, due: -38, completed: -37 },
  { title: "Build the Black Friday landing page", brand: "wrenfield", status: "done", by: "priya", assignee: "olivia", implementer: "olivia", channel: "seo", campaign: "bf", plan: "bf-seo", launch: "bf-landing", created: -45, due: -33, completed: -32 },
  { title: "Set up the Black Friday search ads", brand: "wrenfield", status: "done", by: "ben", assignee: "hana", implementer: "hana", channel: "paid_search", campaign: "bf", plan: "bf-paid", created: -40, due: -30, completed: -31 },
  { title: "Write the early access email series", brand: "wrenfield", status: "done", by: "tom", assignee: "tom", implementer: "tom", channel: "crm", campaign: "bf", plan: "bf-crm", launch: "bf-email", created: -48, due: -32, completed: -33 },
  { title: "Film the countdown teaser stories", brand: "wrenfield", status: "done", by: "leah", assignee: "sam", implementer: "sam", channel: "social", campaign: "bf", plan: "bf-social", created: -46, due: -36, completed: -35 },
  { title: "Report Black Friday results by channel", brand: "wrenfield", status: "done", by: "maya", assignee: "ben", implementer: "ben", channel: "paid_search", campaign: "bf", created: -24, due: -19, completed: -20 },
  { title: "Write the gift guide copy and last order dates", brand: "wrenfield", status: "done", by: "priya", assignee: "marcus", implementer: "marcus", channel: "seo", campaign: "gift", plan: "gift-seo", launch: "gift-page", created: -36, due: -28, completed: -27 },
  { title: "Build the gift guide collection page", brand: "wrenfield", status: "done", by: "priya", assignee: "olivia", implementer: "olivia", channel: "seo", campaign: "gift", plan: "gift-seo", launch: "gift-page", created: -34, due: -25, completed: -25 },
  { title: "Set up the gift shopping ads", brand: "wrenfield", status: "done", by: "ben", assignee: "hana", implementer: "hana", channel: "paid_search", campaign: "gift", plan: "gift-paid", created: -30, due: -24, completed: -23 },
  { title: "Shoot eight gift reels", brand: "wrenfield", status: "done", by: "leah", assignee: "sam", implementer: "sam", channel: "social", campaign: "gift", plan: "gift-social", created: -32, due: -22, completed: -22 },
  { title: "Shorten the knitwear product titles", brand: "wrenfield", status: "done", by: "maya", assignee: "priya", implementer: "marcus", channel: "seo", launch: "titles", created: -115, due: -106, completed: -106 },
  { title: "Put the fabric words back in knitwear titles", brand: "wrenfield", status: "done", by: "maya", assignee: "priya", implementer: "marcus", channel: "seo", created: -74, due: -66, completed: -66, followUpOf: "Shorten the knitwear product titles" },
  { title: "Set up the SMS abandoned-cart flow", brand: "wrenfield", status: "done", by: "tom", assignee: "tom", implementer: "tom", channel: "crm", launch: "sms", created: -95, due: -88, completed: -89 },
  { title: "Add a free returns line to knitwear ads", brand: "wrenfield", status: "done", by: "ben", assignee: "hana", implementer: "hana", channel: "paid_search", launch: "returns", created: -78, due: -72, completed: -73 },
  { title: "Link the size guide from every dress page", brand: "wrenfield", status: "done", by: "maya", assignee: "priya", implementer: "olivia", channel: "seo", campaign: "summer", launch: "size-link", created: -20, due: -10, completed: -11 },
  { title: "Send the November results pack to the brand", brand: "wrenfield", status: "done", by: "maya", assignee: "grace", implementer: "grace", created: -12, due: -8, completed: -9 },
  { title: "Draft the December report summary", brand: "wrenfield", status: "done", by: "maya", assignee: "grace", implementer: "grace", created: -6, due: -2, completed: -3 },
  { title: "Plan launch-week bids for linen", brand: "wrenfield", status: "doing", by: "ben", assignee: "hana", channel: "paid_search", campaign: "summer", created: -4, due: 8 },
  { title: "Collect customer try-on videos of the linen range", brand: "wrenfield", status: "doing", by: "leah", assignee: "sam", channel: "social", campaign: "summer", created: -10, due: -1 },
  { title: "Confirm linen stock depth with buying", brand: "wrenfield", status: "todo", by: "maya", assignee: "olivia", created: -6, due: 3 },
  { title: "Write the linen care guide refresh", brand: "wrenfield", status: "todo", by: "priya", assignee: "marcus", channel: "seo", created: -3, due: 14 },
  { title: "Save a standard reply for gift wrapping questions", brand: "wrenfield", status: "todo", by: "leah", assignee: "sam", channel: "social", campaign: "gift", created: -14, due: -4 },
  { title: "Draft the loyalty preview email for wool", brand: "wrenfield", status: "todo", by: "maya", assignee: "tom", channel: "crm", campaign: "wool", plan: "wool-crm", created: -3, due: 40 },
  { title: "Book the autumn wool shoot", brand: "wrenfield", status: "todo", by: "maya", assignee: "leah", channel: "social", campaign: "wool", plan: "wool-social", created: -2, due: 30 },
  { title: "Test a free gift with purchase banner", brand: "wrenfield", status: "cancelled", by: "tom", assignee: "tom", channel: "crm", created: -40 },
  { title: "Write the kids' bike size guide", brand: "kestrel", status: "done", by: "jon", assignee: "priya", implementer: "priya", channel: "seo", campaign: "k-xmas", plan: "k-xmas-seo", launch: "k-size", created: -40, due: -29, completed: -29 },
  { title: "Set up the kids' bike search ads", brand: "kestrel", status: "done", by: "jon", assignee: "ava", implementer: "ava", channel: "paid_search", campaign: "k-xmas", plan: "k-xmas-paid", created: -42, due: -27, completed: -27 },
  { title: "Build the service booking page", brand: "kestrel", status: "done", by: "jon", assignee: "priya", implementer: "priya", channel: "seo", campaign: "k-service", launch: "k-service", created: -120, due: -105, completed: -105 },
  { title: "Add a delivery cut-off banner to kids' bikes", brand: "kestrel", status: "doing", by: "jon", assignee: "ruby", created: -8, due: 2 },
  { title: "Answer the 'arrives assembled?' question on product pages", brand: "kestrel", status: "todo", by: "ruby", assignee: "ruby", created: -5, due: 6 },
];

type HistoricProposal = { title: string; by: string; agency?: string; from: string; to: string; sources: string[]; campaign?: string; plan?: string; status: ProposalStatus; rationale: string; change: string; created: number; decided: number; note: string; due?: number; review?: number; task?: string };
const PROPOSALS: HistoricProposal[] = [
  { title: "Start the Black Friday knitwear ads a week earlier", by: "ben", agency: "brightline", from: "seo", to: "paid_search", sources: ["h-bf-keywords"], campaign: "bf", plan: "bf-paid", status: "accepted", created: -47, decided: -46, review: -18, note: "Agreed. Keep the total budget the same and spread it over the extra week.", rationale: "Signal Search found knitwear sale searches start climbing three weeks before Black Friday.", change: "Start the knitwear ads a week before the sale, with a small daily budget, then raise it for the four days." },
  { title: "Add a countdown block to the last-chance email", by: "tom", from: "social", to: "crm", sources: ["h-bf-creative"], campaign: "bf", plan: "bf-crm", status: "amended", created: -38, decided: -37, review: -10, note: "Yes, but only in the last-chance email, not all three.", rationale: "Loop Social's teaser test found countdown stories got about twice the clicks of product grids.", change: "Add a live countdown block to the Black Friday emails." },
  { title: "Lead the gift ads with 20% off", by: "hana", agency: "brightline", from: "crm", to: "paid_search", sources: ["h-email-subject"], campaign: "gift", plan: "gift-paid", status: "dismissed", created: -31, decided: -30, note: "The promotion has ended, and the email test found fabric-led lines did better. Keep the discount out of gift ads.", rationale: "Discount headlines usually lift clicks in December.", change: "Lead the gift shopping ads with 20% off sleepwear." },
  { title: "Try SMS reminders for gift buyers", by: "tom", from: "crm", to: "crm", sources: ["h-sms"], campaign: "gift", status: "deferred", created: -18, decided: -17, due: 20, note: "Good idea, but not in the busiest week. Look at it again after the linen launch.", rationale: "SMS recovered more abandoned carts than a second email.", change: "Add an SMS one hour after an abandoned gift-guide cart." },
  { title: "Mention gift wrapping in the last order date email", by: "leah", agency: "loop", from: "social", to: "crm", sources: ["h-gift-wrap-q"], campaign: "gift", plan: "gift-crm", status: "accepted", created: -11, decided: -10, review: 18, note: "Yes. Tom to add a line and a link to the gift wrapping page.", rationale: "Shoppers keep asking on Instagram whether we gift wrap.", change: "Add a gift wrapping line to the last order date email.", task: "Add gift wrapping to the last order date email" },
];

type UseSeed = { post: string; channel: string; plan?: string; action: string; daysAgo: number; by: string; outcome?: string };
const USES: UseSeed[] = [
  { post: "h-bf-keywords", channel: "paid_search", plan: "bf-paid", action: "Started the Black Friday knitwear ads a week earlier, with a small daily budget.", daysAgo: 45, by: "ben", outcome: "bf-landing" },
  { post: "h-bf-creative", channel: "crm", plan: "bf-crm", action: "Added a countdown block to the last-chance email.", daysAgo: 36, by: "tom", outcome: "bf-email" },
  { post: "h-email-subject", channel: "paid_search", action: "Tested fabric-first headlines in knitwear ads.", daysAgo: 40, by: "hana" },
  { post: "h-ugc", channel: "seo", action: "Embedded two customer try-on videos on the linen collection page.", daysAgo: 50, by: "priya" },
  { post: "h-gift-signal", channel: "crm", plan: "gift-crm", action: "Put linen sleepwear first in the gift guide email.", daysAgo: 30, by: "tom" },
  { post: "h-gift-signal", channel: "paid_search", plan: "gift-paid", action: "Raised bids on linen pyjama gift searches.", daysAgo: 31, by: "hana" },
  { post: "h-gift-shopping", channel: "seo", plan: "gift-seo", action: "Added the last order date to the top of the gift guide page.", daysAgo: 10, by: "priya" },
  { post: "h-gift-wrap-q", channel: "crm", plan: "gift-crm", action: "Mentioned gift wrapping in the last order date email.", daysAgo: 9, by: "tom" },
  { post: "h-loyalty", channel: "social", action: "Planned a welcome post for new loyalty members with the linen preview.", daysAgo: 6, by: "leah" },
  { post: "h-k-size", channel: "paid_search", plan: "k-xmas-paid", action: "Pointed the kids' bike ads at the new size guide.", daysAgo: 27, by: "ava" },
];

/** Monthly figures, oldest first: [months back, net sales target, net sales, conversion target, conversion]. */
const WREN_MONTHS: [number, number, number, number, number][] = [
  [-6, 165_000, 158_400, 2.4, 2.0],
  [-5, 165_000, 171_200, 2.4, 2.1],
  [-4, 170_000, 166_900, 2.5, 2.1],
  [-3, 175_000, 182_300, 2.5, 2.2],
  [-2, 185_000, 189_600, 2.6, 2.3],
];
const KEST_MONTHS: [number, number, number][] = [[-4, 120, 118], [-3, 130, 124], [-2, 140, 131]];
/** [brand, channel, months back, fee, planned media, actual media] in dollars. */
const COSTS: [string, string, number, number, number, number][] = [
  ...[-6, -5, -4, -3, -2].flatMap((m, i): [string, string, number, number, number, number][] => [
    ["wrenfield", "seo", m, 1_000, 0, 0],
    ["wrenfield", "paid_search", m, 3_500, [16_000, 16_000, 17_000, 18_000, 19_000][i], [15_400, 16_600, 16_200, 18_900, 18_700][i]],
    ["wrenfield", "social", m, [0, 0, 2_500, 0, 0][i], [6_000, 6_000, 6_500, 7_000, 7_500][i], [5_800, 6_300, 6_400, 7_200, 7_350][i]],
    ["wrenfield", "crm", m, 0, 1_000, [960, 1_040, 990, 1_100, 1_180][i]],
  ]),
  ...[-5, -4, -3, -2].map((m, i): [string, string, number, number, number, number] => ["kestrel", "paid_search", m, 2_800, 14_000, [13_600, 14_300, 14_900, 15_200][i]]),
];
const REPORTS: { month: number; body: string }[] = [
  { month: -2, body: "Net online sales reached A$189,600, 2% over target (illustrative).\n\nKnitwear titles got their fabric words back and search visits recovered. The SMS cart reminder kept recovering more orders than email alone.\n\nNext: Black Friday plan signed off, with the landing page going live three weeks early." },
  { month: -3, body: "Net online sales reached A$182,300, 4% over target (illustrative).\n\nThe free returns line in ads made no clear difference, so it was dropped. Customer try-on videos reached far more people than studio posts.\n\nNext: ask loyalty members for try-on videos of the linen range." },
];
const FOLLOW_UPS: { brand: string; title: string; owner: string; raised: number; review: number; done?: number; note?: string; by: string }[] = [
  { brand: "wrenfield", title: "Restock the grey merino crew before winter", owner: "Buying team", raised: -25, review: -5, by: "maya" },
  { brand: "wrenfield", title: "Brief Loop Social on the autumn wool shoot", owner: "Leah Novak, Loop Social", raised: -3, review: 14, by: "maya" },
  { brand: "wrenfield", title: "Report Black Friday results by channel", owner: "Ben Carter, Brightline Media", raised: -24, review: -18, done: -20, note: "Shared on the Friday: search returned about A$6 per A$1, and email had its biggest day of the year (illustrative).", by: "maya" },
  { brand: "kestrel", title: "Decide whether to keep the service offer all year", owner: "Jon Avery", raised: -70, review: -40, done: -45, note: "Kept for the quiet months only (illustrative).", by: "jon" },
];


/** Add the lived-in history to a demo database. Returns how many records it added (0 if already there). */
export async function seedLivedIn(db: PrismaClient, today = todayIn("Australia/Sydney")): Promise<number> {
  // Never call Claude from the seed: the demo history must cost nothing and read the same every time.
  const claudeKey = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    return await addHistory(db, today);
  } finally {
    if (claudeKey !== undefined) process.env.ANTHROPIC_API_KEY = claudeKey;
  }
}

async function addHistory(db: PrismaClient, today: Date): Promise<number> {
  if (await db.update.count({ where: { origin: "seed", externalId: MARKER } })) return 0;
  const brands = new Map((await db.brand.findMany({ select: { id: true, slug: true } })).map((b) => [b.slug, b.id]));
  if (!brands.has("wrenfield") || !brands.has("kestrel")) return 0;
  const brandId = (slug: string) => brands.get(slug)!;
  const d = (n: number) => addDays(today, n);
  let added = 0;

  // People.
  const agencies = new Map((await db.agency.findMany()).map((a) => [a.name, a.id]));
  const channels = new Map((await db.channel.findMany({ include: { brand: { select: { slug: true } } } })).map((c) => [`${c.brand.slug}/${c.slug}`, c.id]));
  const ch = (brand: string, slug: string) => channels.get(`${brand}/${slug}`)!;
  for (const p of MORE_PEOPLE) {
    const user = await db.user.upsert({ where: { email: p.email }, create: { email: p.email, name: p.name }, update: {} });
    if (!(await db.membership.count({ where: { userId: user.id, brandId: brandId(p.brand) } }))) {
      await db.membership.create({ data: { userId: user.id, brandId: brandId(p.brand), role: p.role, agencyId: p.agency ? agencies.get(p.agency)! : null, financeAccess: "none", defaultChannelId: p.channel ? ch(p.brand, p.channel) : null } });
      added++;
    }
  }
  const users = new Map((await db.user.findMany({ select: { id: true, email: true } })).map((u) => [u.email, u.id]));
  const who = (key: string) => users.get(EMAIL[key])!;
  const lead = (brand: string) => who(brand === "kestrel" ? "jon" : "maya");

  // Strategy: messages and moments for the earlier campaigns.
  for (const s of STRATEGY) {
    const lineageId = `${s.brand}-${s.lineage}`;
    if (await db.strategyItem.count({ where: { lineageId } })) continue;
    await db.strategyItem.create({
      data: { brandId: brandId(s.brand), lineageId, version: 1, kind: s.kind, title: s.title, body: s.body ?? "", happensOn: s.happens === undefined ? null : d(s.happens), effectiveFrom: d(s.from), effectiveTo: s.to === undefined ? null : d(s.to), reason: s.reason, createdById: who(s.by), createdAt: d(s.from) },
    });
    added++;
  }
  await db.decision.create({ data: { brandId: brandId("wrenfield"), title: "Front-load the Black Friday budget to Friday and Monday", outcome: "approved" as DecisionOutcome, reason: "Last year most Black Friday sales came on those two days.", decidedOn: d(-33), decidedById: who("maya") } });

  // Campaigns, plans and needs.
  const campaigns = new Map((await db.campaign.findMany({ select: { id: true, name: true, brandId: true } })).map((c) => [`${c.brandId}/${c.name}`, c.id]));
  const camp: Record<string, string> = { summer: campaigns.get(`${brandId("wrenfield")}/Summer linen launch`)! };
  for (const c of CAMPAIGNS) {
    camp[c.key] = campaigns.get(`${brandId(c.brand)}/${c.name}`) ?? (await db.campaign.create({ data: { brandId: brandId(c.brand), name: c.name, summary: c.summary, startsOn: d(c.starts), endsOn: d(c.ends), launchOn: d(c.launch), status: c.status, ownerId: who(c.owner), createdAt: d(c.starts - 10) } })).id;
    added++;
  }
  const brandOfCampaign = (key: string) => CAMPAIGNS.find((c) => c.key === key)?.brand ?? "wrenfield";
  const plans: Record<string, string> = {};
  for (const p of PLANS) {
    const brand = brandOfCampaign(p.campaign);
    const row = await db.channelPlan.create({
      data: {
        brandId: brandId(brand), campaignId: camp[p.campaign], channelId: ch(brand, p.channel), agencyId: p.agency ? agencies.get(AGENCY[p.agency])! : null, scope: "brand_shared", createdById: who(p.by), createdAt: d(p.starts - 5),
        versions: { create: { version: 1, title: p.title, objective: p.objective, audience: p.audience, message: p.message, messageLineageId: `${brand}-${p.lineage}`, brief: p.brief, assets: p.assets, startsOn: d(p.starts), endsOn: d(p.ends), launchOn: d(p.launch), status: p.status, ownerId: who(p.by), changeNote: "First version", createdById: who(p.by), createdAt: d(p.starts - 5) } },
      },
    });
    plans[p.key] = row.id;
    added++;
  }
  // The live summer plans, for links.
  for (const [key, slug] of [["p-seo", "seo"], ["p-paid", "paid_search"], ["p-social", "social"], ["p-crm", "crm"]] as const) {
    const p = await db.channelPlan.findFirst({ where: { campaignId: camp.summer, channelId: ch("wrenfield", slug), scope: "brand_shared" }, select: { id: true } });
    if (p) plans[key] = p.id;
  }
  await db.dependency.createMany({
    data: [
      { brandId: brandId("wrenfield"), campaignId: camp.gift, neededByPlanId: plans["gift-crm"], title: "Gift wrapping page for the email link", neededOn: d(-12), ownerChannelId: ch("wrenfield", "seo"), status: "done", createdById: who("tom"), createdAt: d(-14) },
      { brandId: brandId("wrenfield"), campaignId: camp.wool, neededByPlanId: plans["wool-crm"], title: "Photos of the wool range from the shoot", neededOn: d(72), ownerChannelId: ch("wrenfield", "social"), createdById: who("tom"), createdAt: d(-2) },
      { brandId: brandId("kestrel"), campaignId: camp["k-xmas"], neededByPlanId: plans["k-xmas-paid"], title: "Size guide page for the ads to link to", neededOn: d(-28), ownerChannelId: ch("kestrel", "seo"), status: "done", createdById: who("ava"), createdAt: d(-38) },
    ],
  });
  added += 3;

  // Findings.
  const updates: Record<string, string> = {};
  for (const u of await db.update.findMany({ where: { origin: "seed" }, select: { id: true, externalId: true } })) if (u.externalId) updates[u.externalId] = u.id;
  for (const p of POSTS) {
    if (updates[p.key]) continue;
    const row = await db.update.create({
      data: {
        brandId: brandId(p.brand), agencyId: p.agency ? agencies.get(AGENCY[p.agency])! : null, channelId: ch(p.brand, p.channel), kind: p.kind, scope: p.scope, title: p.title, body: p.body,
        observedOn: d(-p.daysAgo), sourceRef: p.source, sourceUrl: p.url ?? null, campaignId: p.campaign ? camp[p.campaign] : null, audience: p.audience ?? null, response: p.response ?? null,
        ownerId: who(p.by), origin: "seed", externalId: p.key, createdAt: d(-p.daysAgo), updatedAt: d(-p.daysAgo),
      },
    });
    updates[p.key] = row.id;
    added++;
  }

  // Launches and their reviewed results.
  const launches: Record<string, string> = {};
  const outcomes: Record<string, string> = {};
  for (const l of LAUNCHES) {
    const row = await db.launch.create({
      data: { brandId: brandId(l.brand), campaignId: l.campaign ? camp[l.campaign] : null, title: l.title, targets: l.targets, kpi: l.kpi, metric: l.metric, comparison: l.comparison, releasedOn: d(l.released), reviewOn: d(l.review), createdById: who(l.by), implementerId: who(l.implementer), createdAt: d(l.released - 14) },
    });
    launches[l.key] = row.id;
    added++;
  }
  for (const o of OUTCOMES) {
    const l = LAUNCHES.find((x) => x.key === o.launch)!;
    const row = await db.outcome.create({
      data: {
        brandId: brandId(l.brand), launchId: launches[o.launch], title: l.title, result: o.result, strength: o.strength, summary: o.summary, caveat: o.caveat, baseline: o.baseline ?? null, current: o.current ?? null,
        reviewedOn: d(o.reviewed), reviewedById: who(o.by), approved: o.approved, approvedById: o.approved ? lead(l.brand) : null,
      },
    });
    outcomes[o.launch] = row.id;
    added++;
  }

  // Tasks.
  const tasks = new Map<string, string>();
  for (const t of TASKS) {
    const row = await db.task.create({
      data: {
        brandId: brandId(t.brand), title: t.title, status: t.status, campaignId: t.campaign ? camp[t.campaign] : null, planId: t.plan ? plans[t.plan] ?? null : null, launchId: t.launch ? launches[t.launch] : null,
        ownerChannelId: t.channel ? ch(t.brand, t.channel) : null, creatorId: who(t.by), assigneeId: t.assignee ? who(t.assignee) : null, implementerId: t.implementer ? who(t.implementer) : null,
        dueOn: t.due === undefined ? null : d(t.due), completedOn: t.completed === undefined ? null : d(t.completed), followUpOfId: t.followUpOf ? tasks.get(t.followUpOf) ?? null : null, createdAt: d(t.created), updatedAt: d(t.completed ?? t.created),
      },
    });
    tasks.set(t.title, row.id);
    added++;
  }
  const needs = (a: string, b: string) => db.taskDependency.create({ data: { taskId: tasks.get(a)!, dependsOnId: tasks.get(b)! } });
  await needs("Build the Black Friday landing page", "Write the Black Friday landing page copy");
  await needs("Build the gift guide collection page", "Write the gift guide copy and last order dates");

  // Decided proposals from the earlier campaigns, each with its decision and follow-up task.
  for (const p of PROPOSALS) {
    const brand = "wrenfield";
    const decided = p.status !== "deferred";
    const row = await db.proposal.create({
      data: {
        brandId: brandId(brand), campaignId: p.campaign ? camp[p.campaign] : null, title: p.title, rationale: p.rationale, change: p.change, targetPlanId: p.plan ? plans[p.plan] : null, fromChannelId: ch(brand, p.from),
        agencyId: p.agency ? agencies.get(AGENCY[p.agency])! : null, createdById: who(p.by), decisionOwnerId: who("maya"), status: p.status, routedAt: d(p.created), dueOn: p.due === undefined ? null : d(p.due),
        decidedById: decided ? who("maya") : null, decidedAt: decided ? d(p.decided) : null, decisionNote: p.note, reviewOn: p.review === undefined ? null : d(p.review), createdAt: d(p.created),
        sources: { create: p.sources.map((s) => ({ updateId: updates[s] })) }, receiving: { create: [{ channelId: ch(brand, p.to) }] },
      },
    });
    added++;
    if (!decided) continue;
    await db.decision.create({ data: { brandId: brandId(brand), title: p.title, outcome: p.status === "dismissed" ? "rejected" : "approved", reason: p.note, decidedOn: d(p.decided), decidedById: who("maya"), proposalId: row.id } });
    if (p.status === "dismissed") continue;
    const assignee = p.to === "paid_search" ? "hana" : p.to === "crm" ? "tom" : "sam";
    await db.task.create({
      data: {
        brandId: brandId(brand), title: p.task ?? p.title, detail: p.change, status: "done", campaignId: p.campaign ? camp[p.campaign] : null, planId: p.plan ? plans[p.plan] : null, ownerChannelId: ch(brand, p.to), creatorId: who("maya"),
        assigneeId: who(assignee), implementerId: who(assignee), proposalId: row.id, reviewOn: p.review === undefined ? null : d(p.review), dueOn: d(p.decided + 5), completedOn: d(p.decided + 4), createdAt: d(p.decided), updatedAt: d(p.decided + 4),
      },
    });
  }

  // Who used which finding.
  for (const u of USES) {
    const brand = POSTS.find((p) => p.key === u.post)?.brand ?? "wrenfield";
    await db.insightUse.create({ data: { brandId: brandId(brand), updateId: updates[u.post], channelId: ch(brand, u.channel), planId: u.plan ? plans[u.plan] : null, outcomeId: u.outcome ? outcomes[u.outcome] ?? null : null, action: u.action, usedOn: d(-u.daysAgo), recordedById: who(u.by), createdAt: d(-u.daysAgo) } });
    added++;
  }

  // Monthly business figures, costs and report summaries.
  const score = async (brand: string, m: number, metric: string, unit: "money" | "count" | "percent", target: number, observed: number, source: string, owner: string) => {
    const month = firstOfMonth(today, m);
    if (await db.outcomeScore.count({ where: { brandId: brandId(brand), month, metricKey: metric.toLowerCase() } })) return;
    await db.outcomeScore.create({ data: { brandId: brandId(brand), month, metric, metricKey: metric.toLowerCase(), unit, target, observed, coverage: "reconciled", dataThrough: lastOfMonth(month), source, dataOwner: owner, createdById: lead(brand), updatedById: lead(brand) } });
    added++;
  };
  for (const [m, salesTarget, sales, convTarget, conv] of WREN_MONTHS) {
    await score("wrenfield", m, "Net online sales", "money", salesTarget, sales, "Shopify order export (illustrative)", "Grace Lim");
    await score("wrenfield", m, "Linen product page conversion rate", "percent", convTarget, conv, "GA4, linen product pages (illustrative)", "Grace Lim");
  }
  for (const [m, target, orders] of KEST_MONTHS) await score("kestrel", m, "E-bike orders", "count", target, orders, "Order system export (illustrative)", "Jon Avery");
  for (const [brand, slug, m, fee, planned, actual] of COSTS) {
    const month = firstOfMonth(today, m);
    const channelId = ch(brand, slug);
    if (await db.channelMonth.count({ where: { brandId: brandId(brand), channelId, month } })) continue;
    const appointed = await db.appointment.findFirst({ where: { brandId: brandId(brand), channelId, startsOn: { lte: lastOfMonth(month) }, OR: [{ endsOn: null }, { endsOn: { gte: month } }] }, orderBy: { startsOn: "desc" }, select: { agencyId: true } });
    await db.channelMonth.create({ data: { brandId: brandId(brand), channelId, agencyId: appointed?.agencyId ?? null, month, feeCents: fee * 100, plannedCents: planned * 100, actualCents: actual * 100, createdById: lead(brand), updatedById: lead(brand) } });
    added++;
  }
  for (const r of REPORTS) {
    const month = firstOfMonth(today, r.month);
    if (await db.reportNote.count({ where: { brandId: brandId("wrenfield"), month } })) continue;
    await db.reportNote.create({ data: { brandId: brandId("wrenfield"), month, body: r.body, updatedById: who("grace") } });
    added++;
  }
  for (const f of FOLLOW_UPS) {
    await db.decision.create({ data: { brandId: brandId(f.brand), title: f.title, outcome: "approved", reason: "", decidedOn: d(f.raised), decidedById: who(f.by), owner: f.owner, reviewBy: d(f.review), doneOn: f.done === undefined ? null : d(f.done), doneNote: f.note ?? "" } });
    added++;
  }

  // Billing history: paid invoices for past months and a production fee awaiting payment.
  const fee = async (brand: string, label: string) => db.feeSchedule.findFirst({ where: { brandId: brandId(brand), label }, select: { id: true, amountCents: true } });
  const mgmt = await fee("wrenfield", "Search management fee");
  if (mgmt) {
    for (const n of [-80, -50]) {
      await db.invoice.create({ data: { brandId: brandId("wrenfield"), scheduleId: mgmt.id, occurrenceOn: d(n), amountCents: mgmt.amountCents, currency: "AUD", status: "paid", dueOn: d(n + 14), issuedOn: d(n), paidOn: d(n + 10) } });
      added++;
    }
  }
  const kMgmt = await fee("kestrel", "Search management fee");
  if (kMgmt) {
    await db.invoice.create({ data: { brandId: brandId("kestrel"), scheduleId: kMgmt.id, occurrenceOn: d(-24), amountCents: kMgmt.amountCents, currency: "AUD", status: "paid", dueOn: d(-10), issuedOn: d(-24), paidOn: d(-12) } });
    added++;
  }
  const reels = await db.feeSchedule.create({
    data: { brandId: brandId("wrenfield"), agencyId: agencies.get("Loop Social")!, channelId: ch("wrenfield", "social"), label: "Gift reels production", kind: "agency_fee", payer: "agency_billable", amountCents: 4_800_00, cadence: "one_off", startsOn: d(-30), nextInvoiceOn: null, paymentTermsDays: 14, createdById: who("maya"), createdAt: d(-30) },
  });
  await db.invoice.create({ data: { brandId: brandId("wrenfield"), scheduleId: reels.id, occurrenceOn: d(-12), amountCents: 4_800_00, currency: "AUD", status: "issued", dueOn: d(2), issuedOn: d(-12) } });
  added += 2;

  // Recent activity, done through the app as the people involved.
  const as = async (key: string, brand: string) => (await findViewer(who(key), brand))!;
  const maya = await as("maya", "wrenfield");
  const priya = await as("priya", "wrenfield");
  const ben = await as("ben", "wrenfield");
  const hana = await as("hana", "wrenfield");
  const iso = (n: number) => toDay(d(n));
  const sheer = await db.update.findFirst({ where: { origin: "seed", externalId: "w-sheer-question" }, select: { id: true } });
  const seoProposal = await createProposal(priya, {
      title: "Answer \"is the white linen see-through?\" on the collection page", rationale: "Loop Social has had about forty comments and DMs asking whether the white and cream linen is see-through. People searching for fit questions land on the collection page, which doesn't answer it.",
      change: "Add a short answer, with a daylight photo, to the fit and fabric FAQ on the linen collection page.", campaignId: camp.summer, targetPlanId: plans["p-seo"], fromChannelId: ch("wrenfield", "social"), dueOn: iso(3),
      newBrief: "Refresh the linen collection page copy and add a short FAQ that answers fit and fabric questions, including whether the white and cream linen is see-through.",
      receivingChannelIds: [ch("wrenfield", "seo")], sourceIds: sheer ? [sheer.id] : [], decisionOwnerId: who("maya"),
  }, randomUUID());
  if (seoProposal.ok) await routeProposal(priya, seoProposal.value.id);
  const paidProposal = await createProposal(ben, {
      title: "Launch the linen search ads on launch day, not two days early", rationale: "Our ads are set to start two days before the campaign and every other channel. Starting together means people who click land on a page that's ready, and we don't pay for clicks before the email and social posts go out.",
      change: "Move the launch-week search ads to the campaign launch date.", campaignId: camp.summer, targetPlanId: plans["p-paid"], fromChannelId: ch("wrenfield", "paid_search"), dueOn: iso(5), newLaunchOn: iso(12),
      receivingChannelIds: [ch("wrenfield", "paid_search")], sourceIds: [], decisionOwnerId: who("maya"),
  }, randomUUID());
  if (paidProposal.ok) await routeProposal(ben, paidProposal.value.id);
  await createProposal(hana, {
    title: "Move some weekend linen budget to weekday mornings", rationale: "Weekend clicks on linen searches cost about 20% more this month.", change: "Shift about a quarter of the weekend linen budget to weekday mornings during launch week.",
    campaignId: camp.summer, targetPlanId: plans["p-paid"], fromChannelId: ch("wrenfield", "paid_search"), receivingChannelIds: [ch("wrenfield", "paid_search")], sourceIds: [updates["h-weekend"]], decisionOwnerId: who("maya"),
  }, randomUUID());
  added += 3;

  const chats: [string, string, number, string][] = [
    ["maya", "wrenfield", 20, "What did we learn from Black Friday?"],
    ["tom", "wrenfield", 2, "What do I need from other teams for the linen launch email?"],
    ["priya", "wrenfield", 6, "What are the other teams seeing about fit and fabric questions?"],
    ["leah", "wrenfield", 13, "What did people say about the gift reels?"],
    ["jon", "kestrel", 4, "What are the teams seeing about kids' bikes this month?"],
  ];
  for (const [key, brand, daysAgo, question] of chats) {
    const r = await ask(await as(key, brand), null, { question, from: iso(-90 - daysAgo), to: iso(-daysAgo) }, randomUUID());
    if (!r.ok) continue;
    const when = new Date(d(-daysAgo).getTime() + 10 * 3_600_000);
    await db.conversation.update({ where: { id: r.value.conversationId }, data: { createdAt: when, updatedAt: when } });
    await db.chatMessage.updateMany({ where: { conversationId: r.value.conversationId }, data: { createdAt: when } });
    added++;
  }

  const cs = await draftCaseStudy(maya, { campaignId: camp.bf, publicName: "Wrenfield, an Australian fashion retailer", includeFinance: false }, randomUUID());
  if (cs.ok) added++;

  const brief = await importBrief(maya, {
    title: "Autumn wool preview: brief from buying",
    body: [
      "Goals:",
      "- Sell 1,200 units of the autumn wool range to loyalty members in the preview week, before general sale.",
      "- Loyalty members should feel they are getting first look, not a discount.",
      "",
      "Deliverables:",
      "- Loyalty preview email with a week of early access, then a reminder",
      "- Three teaser posts on Instagram the week before the preview",
      "- Wool care guide page, linked from every wool product page",
      "- Search ads for wool jumpers and cardigans from general sale",
      "",
      "Constraints:",
      "- No discount in any preview message.",
      "- Photos must come from the March shoot.",
      "- The preview opens on a Thursday.",
      "",
      "Questions:",
      "- Do we have enough stock of the cream cardigan to feature it?",
      "- Can the care guide be ready before the preview email?",
    ].join("\n"),
  }, randomUUID());
  if (brief.ok) {
    added++;
    const b = await getBrief(maya, brief.value.id);
    const items = b?.items ?? [];
    if (items[0]) await decideBriefItem(maya, items[0].id, { decision: "approve", assigneeId: who("tom") });
    if (items[1]) await decideBriefItem(maya, items[1].id, { decision: "approve", assigneeId: who("leah") });
    if (items[3]) await decideBriefItem(maya, items[3].id, { decision: "reject", reason: "Search ads start at general sale, which comes after this brief." });
  }

  const key = await createKey(priya, { name: "Signal Search weekly report script" }, randomUUID());
  if (key.ok) {
    await db.apiKey.update({ where: { id: key.value.id }, data: { lastUsedAt: d(-1), createdAt: d(-40) } });
    added++;
  }

  // Reminders the nightly job would have sent.
  for (const b of ["wrenfield", "kestrel"]) {
    added += await reviewNotifications(brandId(b));
    added += await staleNotifications(brandId(b));
  }
  return added;
}
