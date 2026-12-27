// Demo activity for the newer features: Brand chat answers with "Did this help?" pressed, similar-work
// matches people opened or marked as different, and suggestions that were saved and decided. It all
// goes through the app's own functions as the people involved, so the matches and answers are the ones
// the app really gives; only what people pressed is made up. Runs once, on a demo database.
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { toDay, todayIn } from "../src/lib/dates";
import { ask, rateAnswer } from "../src/lib/data/chat";
import { findViewer } from "../src/lib/data/memberships";
import { findOpportunities } from "../src/lib/data/opportunities";
import { createProposal, decideProposal, routeProposal } from "../src/lib/data/proposals";
import { findSimilar, recordSimilarityChoice } from "../src/lib/data/similarity";

const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Who asked, how many days ago, the questions of one conversation, and what they pressed after each. */
const CHATS: { who: string; brand: string; daysAgo: number; questions: [string, boolean | null][] }[] = [
  { who: "maya", brand: "wrenfield", daysAgo: 20, questions: [["What did we learn from Black Friday?", true]] },
  { who: "leah", brand: "wrenfield", daysAgo: 5, questions: [["What did people say about the gift reels?", true]] },
  { who: "priya", brand: "wrenfield", daysAgo: 6, questions: [["What are the other teams seeing about fit and fabric questions?", true]] },
  { who: "jon", brand: "kestrel", daysAgo: 4, questions: [["What are the teams seeing about kids' bikes this month?", true]] },
  { who: "ben", brand: "wrenfield", daysAgo: 3, questions: [["Which ad wording has worked best for linen?", true], ["What's the evidence for that?", null]] },
  { who: "tom", brand: "wrenfield", daysAgo: 2, questions: [["What do I need from other teams for the linen launch email?", true]] },
  { who: "maya", brand: "wrenfield", daysAgo: 1, questions: [["What has nobody picked up yet for the linen launch?", true], ["How much did we pay in agency fees last month?", false]] },
];

/** New work people typed, and what they did with the first match the app showed them. */
const DRAFTS: [string, string, string][] = [
  ["priya", "Answer the see-through question on the linen pages", "opened"],
  ["priya", "Add a size and fit guide to dresses", "opened"],
  ["ben", "Test fabric wording against discount wording in ads", "dismissed"],
  ["leah", "Film gift ideas with prices on screen", "follow_up"],
  ["tom", "Email loyalty members before the launch", "opened"],
  ["ben", "Weekend bidding for linen searches", "opened"],
  ["leah", "Behind the scenes clips from the shoot", "dismissed"],
  ["tom", "Reminder email about last order dates", "opened"],
];

/** Suggestions people saved: whose plan, words from the finding, the change they wrote, and how it ended. */
const SAVED: { who: string; finding: string; title: string; change: string; decision: "accept" | "dismiss"; note: string }[] = [
  { who: "ben", finding: "how the linen dress fits", title: "Mention fit in the launch-week linen ads", change: "Add a line about how the dress fits to two of the launch-week linen ads.", decision: "accept", note: "Good catch. Use the wording from the fit guide." },
  { who: "tom", finding: "Breathable linen", title: "Lead the launch email with \"breathable linen\"", change: "Open the launch email with the \"breathable linen\" line that won in the search ads.", decision: "accept", note: "Yes. It matches the message we've already approved." },
  { who: "leah", finding: "competitor launched a linen dress", title: "Answer the cheaper linen dress in a reel", change: "Add a reel comparing our linen with the cheaper dress.", decision: "dismiss", note: "We don't want to start a price conversation. Keep the reels about fabric and fit." },
];

export async function seedPilot(db: PrismaClient): Promise<number> {
  // Never call Claude from the seed: it must cost nothing and read the same every time.
  const claudeKey = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    return await addPilot(db);
  } finally {
    if (claudeKey !== undefined) process.env.ANTHROPIC_API_KEY = claudeKey;
  }
}

async function addPilot(db: PrismaClient): Promise<number> {
  if (await db.chatMessage.count({ where: { helpful: { not: null } } })) return 0;
  const today = todayIn("Australia/Sydney");
  const as = async (key: string, brand = "wrenfield") => {
    const user = await db.user.findFirst({ where: { email: { startsWith: `${key}@`, endsWith: ".test" } }, select: { id: true } });
    return user && findViewer(user.id, brand);
  };
  let added = 0;

  for (const c of CHATS) {
    const v = await as(c.who, c.brand);
    if (!v) continue;
    // An earlier version of the demo saved some of these with older answers: replace that copy.
    // Only an untouched copy (one question, one answer) goes; anything a visitor added to is left.
    const old = await db.conversation.findMany({ where: { userId: v.userId, brandId: v.brandId, title: c.questions[0][0] }, select: { id: true, _count: { select: { messages: true } } } });
    await db.conversation.deleteMany({ where: { id: { in: old.filter((o) => o._count.messages <= 2).map((o) => o.id) } } });
    let id: string | null = null;
    for (const [question, helped] of c.questions) {
      const r = await ask(v, id, { question, from: toDay(addDays(today, -90 - c.daysAgo)), to: toDay(addDays(today, -c.daysAgo)) }, randomUUID());
      if (!r.ok) break;
      id = r.value.conversationId;
      const answer = await db.chatMessage.findFirst({ where: { conversationId: id, role: "assistant" }, orderBy: { createdAt: "desc" }, select: { id: true } });
      if (answer && helped !== null) await rateAnswer(v, answer.id, helped);
    }
    if (!id) continue;
    // Date it back, keeping the messages in order.
    const when = addDays(today, -c.daysAgo).getTime() + 2 * 3_600_000;
    const messages = await db.chatMessage.findMany({ where: { conversationId: id }, orderBy: { createdAt: "asc" }, select: { id: true } });
    for (const [i, m] of messages.entries()) await db.chatMessage.update({ where: { id: m.id }, data: { createdAt: new Date(when + i * 40_000) } });
    await db.conversation.update({ where: { id }, data: { createdAt: new Date(when), updatedAt: new Date(when + messages.length * 40_000) } });
    added++;
  }

  for (const [who, title, choice] of DRAFTS) {
    const v = await as(who);
    const match = v && (await findSimilar(v, { title }, { useClaude: false }))[0];
    if (!v || !match) continue;
    await recordSimilarityChoice(v, { draftTitle: title, matchType: match.type, matchId: match.id, choice });
    added++;
  }

  const maya = await as("maya");
  for (const s of SAVED) {
    const v = await as(s.who);
    if (!v || !maya) continue;
    const o = (await findOpportunities(v, { limit: 60 })).find((x) => x.kind === "test_finding" && x.title.includes(s.finding));
    if (!o) continue;
    const made = await createProposal(v, { ...o.draft, title: s.title, change: s.change, campaignId: o.campaign.id, targetPlanId: o.plan.id, fromChannelId: o.plan.channelId, sourceIds: o.sourceIds, receivingChannelIds: o.receivingChannelIds, opportunityKey: o.key, decisionOwnerId: maya.userId, dueOn: toDay(addDays(today, 5)) }, randomUUID());
    if (!made.ok) continue;
    await routeProposal(v, made.value.id);
    await decideProposal(maya, made.value.id, { decision: s.decision, note: s.note });
    added++;
  }
  return added;
}
