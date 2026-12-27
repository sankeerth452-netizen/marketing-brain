// Turning marketing notes into comparable words: common words dropped, endings trimmed, and trade
// terms that mean the same thing (basket and cart, influencer and creator) brought together. The
// meaning model (meaning.ts) handles general English; this list covers the trade terms it misses.

export const STOP = new Set(
  "a an and are as at be been being but by can could did do does doing done for from had has have he her him his how i if in into is it its just let may me might must my no nor not now of off on only or our ours over own per please shall she should so some than that the their theirs them then there these they this those through to too under until up us via was we were what when where whether which while who whom whose why will with would yes yet you your yours about after again against all also am any because before below between both down during each few further here more most myself once other out same such very".split(" "),
);

// Words of a question or a to-do that say nothing about its subject.
export const FILLER = new Set(
  "act action actually add agree already answer anyone anybody anything around ask back become begin best better bring brand build call change channel check choose come create current currently day decide do draft edit else ever every everyone everybody everything explain far figure find finish fix get give go going good great happen help hold idea illustrative improve item keep know last late latest learn let like list little long look lot make making many mean mention month moment much need new next note number old one part people plan please point possible prepare put question recent recently record report result review right run say see seem send set share show side somebody someone something sort start still stop suggest support take talk teach team tell thing think time today together tomorrow try turn update use useful want way week well whether work worth write year yesterday yet".split(" "),
);

// Things a marketing question can be about: media, products, groups of people, places. When a question
// names one of these (or something close to one, by meaning) and no record does, there is nothing on it.
export const THINGS =
  "television radio billboard podcast magazine newspaper catalogue leaflet cinema poster app chatbot webinar sponsorship affiliate stadium exhibition festival charity denim jeans shoes boots sneakers handbag jewellery menswear swimwear underwear activewear suit skirt hat sunglasses perfume furniture helmet scooter skateboard wedding maternity uniform student athlete celebrity teacher nurse tourist franchise wholesale warehouse japan america europe melbourne london".split(" ");

// Phrases first, so "text message" isn't read as "text" and "message".
const PHRASES: [RegExp, string][] = [
  [/\btext(?:ing)? (?:messages?|reminders?|alerts?)\b|\btext(?=\s+(?:people|customers|shoppers|members|them|everyone)\b)/g, " sms "],
  [/\bsee[-\s]through\b/g, " seethrough "],
  [/\bsubject[-\s]lines?\b/g, " subjectline "],
  [/\b(?:e[-\s]?mail|newsletter)(?:'?s)? (?:headlines?|titles?)\b/g, " email subjectline "],
  [/\btest[-\s]?rid(?:es?|ing)\b|\b(?:try|trying|tried) (?:out )?(?:a|an|the|our|one of our) (?:e[-\s]?)?bikes?\b/g, " testride bike "],
  [/\b(?:enough|run(?:ning)? (?:out|low)(?: of| on)?|r[au]n out(?: of)?|sold out(?: of)?|out of stock|low on)\b/g, " stock "],
  [/\b(?:cut[-\s]?offs?|last order dates?|order by dates?|order[-\s]by)\b/g, " deadline "],
  [/\b(?:left|leave|leaves|leaving|forgot|forget) (?:\w+ ){0,3}(?:in|at) (?:the |their )?(?:baskets?|carts?|checkout|trolleys?)\b|\b(?:left|leave|leaving|without) (?:without )?(?:paying|buying|ordering|checking out)\b/g, " abandon cart "],
  [/\bgive[-\s]?aways?\b/g, " free "],
  [/\b(?:sent?d?|sending|post|ship) (?:\w+ ){0,2}back\b|\bmoney[-\s]back\b/g, " return "],
  [/\b(?:put|putting) (?:\w+ ){0,3}together\b|\bready to ride\b|\bsel[fl][-\s]assembl\w+/g, " assemble "],
  [/\b(?:common|frequently asked|frequent|usual) questions?\b|\bq\s?&\s?a\b/g, " faq "],
  [/\b(?:category|collection|listing|range) pages?\b/g, " collectionpage "],
  [/\b(?:sign|signed|signing)[-\s]?ups?\b|\bnew (?:joiners?|members?|subscribers?)\b/g, " signup "],
  [/\btry[-\s]?ons?\b/g, " wear "],
  [/\blook(?:ing|s)? after\b/g, " care "],
  [/\b(?:look(?:ing)?|search(?:ing|es)?) (?:up |for )us\b|\bus by name\b/g, " brand search "],
  [/\blook(?:ing|s|ed)? (?:up|for)\b/g, " search "],
  [/\be[-\s]?bikes?\b/g, " ebike bike "],
  [/\be[-\s]?mails?\b/g, " email "],
  [/\b\d+\s?% off\b|\bper ?cent off\b/g, " discount "],
  [/\bblack friday\b/g, " blackfriday "],
  [/\bcyber (?:week|monday)\b/g, " cyberweek "],
  [/\bclick(?:[-\s]through)?[-\s]rates?\b|\bctr\b/g, " click "],
];

/** Each line is one idea; the first word stands for all of them. */
const SAME: string[] = [
  "fit fits fitting fitted sizing size sizes sized measurement measurements stretch stretches",
  "seethrough transparent transparency sheer opaque lining linings",
  "gift gifts gifting present presents",
  "order orders ordered buy buys buying bought purchase purchases purchased",
  "cart carts basket baskets trolley checkout",
  "sms texts texting",
  "abandon abandoned abandonment abandoning",
  "wear wears wearing worn",
  "shopper shoppers customer customers buyer buyers consumer consumers",
  "knitwear jumper jumpers sweater sweaters cardigan cardigans knits",
  "wool merino lambswool woollen",
  "creator creators influencer influencers ambassador ambassadors",
  "delivery deliveries shipping shipped dispatch courier couriers postage",
  "deadline deadlines cutoff",
  "countdown countdowns timer timers",
  "video videos clip clips footage film films filmed filming reel reels",
  "photo photos photography photographer photographs picture pictures image images stills shot shots shoot shoots shooting",
  "website websites site sites",
  "speed fast faster quicker quick slow slower loading load",
  "price prices priced pricing cheap cheaper cheapest undercut undercuts undercutting expensive dearer cost costs",
  "discount discounts discounted promotion promotions promo promos markdown clearance offer offers",
  "competitor competitors rival rivals competition competing",
  "ad ads advert adverts advertising advertisement advertisements",
  "email emails newsletter newsletters edm edms mailer inbox",
  "title titles name names naming",
  "short shorter shorten shortened shortening concise trim trimmed trimming",
  "care caring wash washes washing washed laundry iron ironing",
  "loyalty rewards vip",
  "signup join joined joining joiner joiners subscribe subscribed subscriber subscribers",
  "return returns returned refund refunds",
  "kid kids child children childrens junior",
  "bike bikes bicycle bicycles cycle cycles",
  "service servicing repair repairs repaired",
  "assemble assembled assembly",
  "colour colours color colors shade shades",
  "tracking tracked tag tags",
  "convert converting converts converted conversion conversions",
  "breathable breathability breathe breathes",
  "guide guides guidance instructions advice",
  "wrap wraps wrapping wrapped",
  "stock restock restocked restocking inventory",
  "store stores shop shops storefront",
  "hot heat heatwave heatwaves warm warmer",
  "faq faqs",
  "fabric fabrics material materials textile textiles cloth cloths",
  "visit visits traffic visitor visitors",
  "fall falls falling fell fallen drop drops dropped dropping lose loses losing lost decline declines declined",
  "rise rises rising rose risen increase increases increased climb climbs climbing climbed grow grows growing grew growth jump jumps jumped",
  "result results performance figures",
  "headline headlines heading headings",
  "save saves saved",
  "launch launches launched launching",
  "open opens opened opening",
  "attention watch watched watching",
  "book booked booking arrange arranged arranging organise organised organize organized",
  "goal goals target targets objective objectives aim aims aiming",
];
/** Different things that are often talked about together: a match on one counts in part for the other. */
export const LINKED = new Map<string, string[]>();
for (const [a, b] of [["knitwear", "wool"], ["video", "photo"], ["email", "subjectline"], ["kid", "parent"], ["price", "discount"], ["fabric", "linen"], ["fabric", "wool"], ["loyalty", "signup"], ["store", "stock"], ["google", "search"], ["sell", "order"], ["sale", "order"]]) {
  LINKED.set(a, [...(LINKED.get(a) ?? []), b]);
  LINKED.set(b, [...(LINKED.get(b) ?? []), a]);
}
const CANON = new Map<string, string>();
for (const line of SAME) {
  const [first, ...rest] = line.split(" ");
  for (const w of [first, ...rest]) if (!CANON.has(w)) CANON.set(w, CANON.get(first) ?? first);
}

export function stem(w: string) {
  if (w.length > 5 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3).replace(/(.)\1$/, "$1");
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2).replace(/(.)\1$/, "$1");
  if (w.length > 4 && /(ch|sh|x|ss)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  return w;
}
const trimE = (w: string) => (w.length > 4 && w.endsWith("e") ? w.slice(0, -1) : w);

export type Term = { /** What it is compared by. */ key: string; /** As it was written, for showing to people. */ word: string };

/** The meaningful words of a text, in order, once each. */
export function terms(text: string, opts: { filler?: boolean } = {}): Term[] {
  let t = ` ${text.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "").replace(/[’']s\b/g, "").replace(/s[’'](?=\s)/g, "s")} `;
  const phrases = new Map<string, string>();
  for (const [re, to] of PHRASES) t = t.replace(re, (m) => (phrases.set(to.trim().split(" ")[0], m.trim()), to));
  const out = new Map<string, Term>();
  for (const raw of t.split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOP.has(raw)) continue;
    const s = stem(raw);
    if (!opts.filler && (FILLER.has(raw) || FILLER.has(s) || FILLER.has(`${s}e`))) continue;
    if (/^\d+$/.test(raw) && raw.length < 3) continue;
    const key = CANON.get(raw) ?? CANON.get(s) ?? CANON.get(`${s}e`) ?? trimE(s);
    if (!out.has(key)) out.set(key, { key, word: phrases.get(raw) ?? raw });
  }
  return [...out.values()];
}
