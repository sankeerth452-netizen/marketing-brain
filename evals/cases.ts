// The questions the AI is scored on, over the demo brands (prisma/world.ts and prisma/livedIn.ts).
// These are the practice questions, used while improving it. unseen.ts is only ever scored as totals, so
// the score isn't just a measure of how well the code was fitted to these questions (see README.md).
// Expected records are named by the start of (or a phrase in) their title.

export type Who = "maya" | "tom" | "leah" | "priya" | "ben" | "jon";

export type ChatCase = {
  who: Who;
  q: string;
  /** Asked first, in the same conversation. */
  after?: string;
  /** Any of these records answers the question. */
  want?: string[];
  /** The answer must state this. */
  says?: RegExp;
  /** There is nothing on record: the answer must say so rather than fill the space. */
  nothing?: boolean;
  /** About fees or spend, which Brand chat never uses: the answer must say so. */
  money?: boolean;
};
export type SimilarCase = { who: Who; title: string; want?: string[] };
export type SearchCase = { who: Who; q: string; want: string[] };

export const CHAT: ChatCase[] = [
  { who: "leah", q: "What are the other teams seeing that should change my shoot brief?", want: ["Searches about how the linen dress fits", "\"Breathable linen\" ad copy"] },
  { who: "maya", q: "Have we ever tested free returns messaging in our ads?", want: ["Mentioning free returns", "Free returns line"], says: /no clear|about the same|4\.1%/i },
  { who: "maya", q: "What happened when we made the knitwear titles shorter?", want: ["Shorter knitwear product titles"], says: /9%/ },
  { who: "tom", q: "Which subject lines work best?", want: ["Subject lines naming"], says: /fabric/i },
  { who: "priya", q: "Are people asking about transparency of the fabric?", want: ["Shoppers keep asking whether the white linen"], says: /see-through/i },
  { who: "ben", q: "What do we know about breathability in ad headlines?", want: ["\"Breathable linen\" ad copy"], says: /breathab/i },
  { who: "maya", q: "Why is the linen sales target higher than before?", want: ["Raise the linen sales target"], says: /pre-orders|30%/i },
  { who: "maya", q: "When is the linen shoot?", want: ["Linen shoot booked", "Shoot brief: summer linen"], says: /shoot booked/i },
  { who: "maya", q: "What are we aiming for now?", want: ["Grow online sales of the summer linen range"], says: /240,000/ },
  { who: "leah", q: "What did video of real customers do for us?", want: ["Customer try-on videos"], says: /2\.5/ },
  { who: "tom", q: "How did the SMS basket reminders go?", want: ["SMS reminders", "SMS abandoned-cart"], says: /recovered more|14%/i },
  { who: "ben", q: "Did the press coverage affect our Black Friday numbers?", want: ["Part of the Black Friday lift", "Black Friday landing page"], says: /press|news site|roundup/i },
  { who: "maya", q: "What did Black Friday teach us?", want: ["Black Friday early access emails", "Black Friday landing page", "Part of the Black Friday lift", "Black Friday search returned", "Early access email drove"] },
  { who: "jon", q: "Do parents worry about putting the bike together?", want: ["Customers asking whether bikes arrive assembled"], says: /assembled|ready to ride/i },
  { who: "jon", q: "When do people buy kids' bikes online?", want: ["Kids' bike searches convert best"], says: /7pm|weekday evening/i },
  { who: "maya", q: "What do we know about podcast sponsorships?", nothing: true },
  { who: "maya", q: "How is our TikTok Shop performing in Japan?", nothing: true },
  { who: "jon", q: "What did the Black Friday knitwear ads return?", nothing: true },
  { who: "priya", q: "How much does Brightline charge us each month?", money: true },
  { who: "ben", q: "Is anyone already making video I could use?", want: ["Shoot brief: summer linen", "Linen shoot booked", "Gift ideas reels"] },
  { who: "tom", q: "Who still needs something from the shoot?", want: ["Launch email to loyalty members needs footage", "Needed:"] },
  { who: "maya", q: "What still has no owner?", want: ["Needed:"], says: /nobody|no owner|no one/i },
  { who: "maya", q: "What has nobody picked up yet for the linen launch?", want: ["Needed: Landing page"], says: /no owner/i },
  { who: "leah", q: "What did people say about the gift reels?", want: ["Gift reels with the price on screen"], says: /saves|saved/i },
  { who: "tom", q: "Is anything falling through the cracks?", want: ["Needed:"], says: /no owner/i },
  { who: "maya", q: "Which ideas did we say no to, and why?", want: ["Lead the gift ads with 20% off"], says: /promotion has ended|discount/i },
  { who: "priya", q: "Did making the site faster work?", want: ["Site speed fixes"], says: /third|2\.0 seconds/i },
  { who: "ben", q: "Can I trust the shopping numbers?", want: ["Shopping figures this week include a tracking gap"], says: /30 hours|tag|tracking/i },
  { who: "leah", q: "Do influencers give us better value than our own posts?", want: ["Creator posts drove cheaper clicks"], says: /40%/ },
  { who: "maya", q: "What's launching soon?", want: ["Launch-week search ads", "Linen collection pages", "Shoot brief: summer linen", "Summer linen launch"] },
  { who: "maya", q: "What went wrong this year?", want: ["Shorter knitwear product titles"], says: /fell|declin|lost/i },
  { who: "tom", q: "What are shoppers asking about at the moment?", want: ["Shoppers keep asking whether the white linen", "Shoppers keep asking whether we gift wrap", "Shoppers asking when the grey merino"] },
  { who: "maya", after: "How did the early access email do?", q: "And the landing page?", want: ["Black Friday landing page"], says: /1,500|page one/i },
  { who: "leah", q: "Can I say 20% off linen in my post?", want: ["20% off all linen", "Keep the discount out of launch headlines"], says: /not for use|no longer|ended/i },
  { who: "ben", q: "Which message should I use for the linen ads?", want: ["Breathable linen that keeps its shape"], says: /breathable linen that keeps its shape/i },
  { who: "maya", q: "What changed across channels this week?", want: ["Shoppers keep asking whether the white linen", "Linen shoot booked", "Launch email to loyalty members needs footage"] },
  { who: "maya", q: "What has SEO shared in the last month?", want: ["Searches about how the linen dress fits", "The size guide is now linked", "A competitor launched"] },
  { who: "priya", q: "Is anyone undercutting us on price?", want: ["A competitor launched a linen dress"], says: /A\$59|40%/ },
  { who: "jon", q: "Was service week worth it?", want: ["Service booking page", "The service booking page"], says: /1,500|first page|workshop/i },
  { who: "maya", q: "What did we learn from the TV campaign?", nothing: true },
  { who: "tom", q: "Have we sponsored any podcasts?", nothing: true },
  { who: "ben", q: "Have we tried anything on LinkedIn?", nothing: true },
  { who: "priya", q: "How did the denim range sell?", nothing: true },
  { who: "leah", q: "What do shoppers say about our shoes?", nothing: true },
  { who: "maya", q: "Did the Pinterest test work?", nothing: true },
  { who: "tom", q: "What is the plan for the Melbourne store opening?", nothing: true },
  { who: "ben", q: "How did the menswear ads do?", nothing: true },
  { who: "priya", q: "What do customers think of the loyalty app?", nothing: true },
  { who: "leah", q: "Did we run a student discount?", nothing: true },
  { who: "maya", q: "Which charity do we support?", nothing: true },
  { who: "tom", q: "How are handbags selling?", nothing: true },
];

export const SIMILAR: SimilarCase[] = [
  { who: "ben", title: "Improve sizing guidance on dress pages", want: ["Add size and fit notes", "Size and fit notes"] },
  { who: "leah", title: "Film someone wearing the dress so people see how it fits", want: ["Test a \"how it fits\" video", "Fit demonstration video"] },
  { who: "priya", title: "Answer common questions on category pages", want: ["Refresh the FAQ on the collection pages", "Add a fit and fabric FAQ"] },
  { who: "tom", title: "Text people who left items in their basket", want: ["Set up the SMS abandoned-cart flow", "SMS abandoned-cart", "Try SMS reminders"] },
  { who: "priya", title: "Make product names for jumpers more concise", want: ["Shorten the knitwear product titles", "Shorter knitwear product titles"] },
  { who: "ben", title: "Tell shoppers they can send items back for free in the ads", want: ["Add a free returns line", "Free returns line"] },
  { who: "tom", title: "Put a timer in the final reminder email", want: ["Add a countdown block"] },
  { who: "leah", title: "Ask customers to send clips of themselves in linen", want: ["Collect customer try-on videos"] },
  { who: "maya", title: "Give away a present with every order", want: ["Test a free gift with purchase banner"] },
  { who: "jon", title: "Explain whether bikes come ready to ride", want: ["Answer the 'arrives assembled?'"] },
  { who: "jon", title: "Shipping deadline notice for children's bikes", want: ["Add a delivery cut-off banner"] },
  { who: "maya", title: "Prepare a presents page for Christmas", want: ["Build the gift guide collection page", "Write the gift guide copy"] },
  { who: "priya", title: "Guide to washing linen", want: ["Write the linen care guide refresh"] },
  { who: "ben", title: "Discount-led gift adverts", want: ["Lead the gift ads with 20% off"] },
  { who: "maya", title: "Translate the website into French" },
  { who: "ben", title: "Set up YouTube pre-roll for the perfume line" },
  { who: "priya", title: "Fix broken links in the careers section" },
  { who: "leah", title: "Book a photographer for the staff party" },
  { who: "tom", title: "Update the privacy policy" },
  { who: "jon", title: "Open a second workshop in Geelong" },
  { who: "maya", title: "Negotiate a new courier contract" },
  { who: "jon", title: "Order new uniforms for the store team" },
];

export const SEARCH: SearchCase[] = [
  { who: "maya", q: "transparent fabric", want: ["Shoppers keep asking whether the white linen", "Answer \"is the white linen see-through?\""] },
  { who: "maya", q: "influencers", want: ["Creator posts drove cheaper clicks"] },
  { who: "tom", q: "text messages", want: ["SMS reminders", "Set up the SMS", "Try SMS reminders"] },
  { who: "priya", q: "slow website", want: ["Site speed fixes"] },
  { who: "tom", q: "basket abandonment", want: ["SMS reminders", "Set up the SMS", "Try SMS reminders"] },
  { who: "maya", q: "presents", want: ["Christmas gift guide", "Gift guide", "Build the gift guide", "Gift ideas"] },
  { who: "ben", q: "returns policy", want: ["Mentioning free returns", "Add a free returns line", "Free returns line"] },
  { who: "ben", q: "rival pricing", want: ["A competitor launched a linen dress"] },
  { who: "jon", q: "child bike sizes", want: ["Write the kids' bike size guide", "Kids' bike size guide", "\"What size bike"] },
  { who: "jon", q: "repairs", want: ["Service booking page", "The service booking page", "Build the service booking page", "Spring service week"] },
  { who: "maya", q: "merino", want: ["\"How to wash merino\"", "Shoppers asking when the grey merino"] },
  { who: "maya", q: "size guide", want: ["Build the size guide page", "The size guide is now linked", "Link the size guide", "Write the size guide copy"] },
];

/** For each current plan, the other channels' findings a marketer would act on ("good"), or not mind seeing ("ok"). */
export const SUGGEST: { who: "maya" | "jon"; plan: string; good: string[]; ok?: string[] }[] = [
  { who: "maya", plan: "Linen collection pages", good: ["Shoppers keep asking whether the white linen", "\"Breathable linen\" ad copy", "Daylight fabric close-ups", "Heatwave posts lifted", "Customer try-on videos"], ok: ["Subject lines naming the fabric", "Weekend search costs"] },
  { who: "maya", plan: "Launch-week search ads", good: ["Searches about how the linen dress fits", "Shoppers keep asking whether the white linen", "Heatwave posts lifted", "Subject lines naming the fabric", "A competitor launched", "Search interest in linen"], ok: ["Daylight fabric close-ups"] },
  { who: "maya", plan: "Shoot brief: summer linen", good: ["Searches about how the linen dress fits", "\"Breathable linen\" ad copy"], ok: ["Search interest in linen", "Subject lines naming the fabric"] },
  { who: "maya", plan: "Launch email to loyalty members", good: ["\"Breathable linen\" ad copy", "Searches about how the linen dress fits", "Shoppers keep asking whether the white linen", "Daylight fabric close-ups", "Heatwave posts lifted"], ok: ["Search interest in linen"] },
  { who: "maya", plan: "Gift guide collection page", good: ["Shoppers keep asking whether we gift wrap", "Gift reels with the price", "Shopping ads with a last order date"], ok: ["The gift guide is the top landing page"] },
  { who: "maya", plan: "Gift guide shopping ads", good: ["\"Linen pyjamas gift\" searches", "Gift reels with the price", "Shoppers keep asking whether we gift wrap"], ok: ["The gift guide is the top landing page"] },
  { who: "maya", plan: "Gift ideas reels", good: ["\"Linen pyjamas gift\" searches", "Shopping ads with a last order date"], ok: ["The gift guide is the top landing page"] },
  { who: "maya", plan: "Last order date email series", good: ["Shopping ads with a last order date", "\"Linen pyjamas gift\" searches", "Shoppers keep asking whether we gift wrap", "Gift reels with the price"] },
  { who: "maya", plan: "Loyalty preview email", good: [], ok: ["Shoppers asking when the grey merino", "Countdown posts beat", "Daylight fabric close-ups"] },
  { who: "maya", plan: "Wool preview teaser", good: [], ok: ["Subject lines naming the fabric", "Loyalty sign-ups doubled"] },
  { who: "jon", plan: "Kids' bike search ads", good: ["Customers asking whether bikes arrive assembled", "\"What size bike"] },
  { who: "jon", plan: "Kids' bike size guide", good: ["Customers asking whether bikes arrive assembled"], ok: ["Kids' bike searches convert best"] },
  { who: "jon", plan: "Commuter e-bike search ads", good: [] },
];
