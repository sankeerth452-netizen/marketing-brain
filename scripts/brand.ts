// Set up a real brand and its first brand lead, then email the lead an invitation.
//   npm run brand:create -- --name "Brand name" --slug brand-name --lead "Lead Name <lead@brand.com>"
// After that the brand lead invites everyone else from the Team page.
import { PrismaClient } from "@prisma/client";
import { parseArgs } from "node:util";
import { continueUrl } from "../src/lib/auth/signin";
import { issueLoginToken } from "../src/lib/auth/tokens";
import { linkEmail, sendEmail } from "../src/lib/email";

const CHANNELS = [["seo", "SEO"], ["paid_search", "Paid search"], ["social", "Social"], ["crm", "CRM"]] as const;

async function main() {
  const { values } = parseArgs({ options: { name: { type: "string" }, slug: { type: "string" }, lead: { type: "string" } } });
  const lead = values.lead?.match(/^\s*(.+?)\s*<\s*([^>\s]+@[^>\s]+)\s*>\s*$/);
  if (!values.name || !values.slug || !lead || !/^[a-z0-9-]{2,40}$/.test(values.slug)) {
    console.error('Usage: npm run brand:create -- --name "Brand name" --slug brand-name --lead "Lead Name <lead@brand.com>"');
    process.exit(1);
  }
  const [, leadName, leadEmail] = lead;
  const db = new PrismaClient();
  try {
    const { brand, user } = await db.$transaction(async (tx) => {
      const brand = await tx.brand.create({ data: { name: values.name!, slug: values.slug! } });
      for (const [i, [slug, name]] of CHANNELS.entries()) await tx.channel.create({ data: { brandId: brand.id, slug, name, sortOrder: i } });
      const user = await tx.user.upsert({ where: { email: leadEmail.toLowerCase() }, create: { email: leadEmail.toLowerCase(), name: leadName }, update: {} });
      await tx.membership.create({ data: { userId: user.id, brandId: brand.id, role: "brand_lead", financeAccess: "edit" } });
      await tx.auditEvent.create({ data: { brandId: brand.id, action: "brand.created", recordType: "Brand", recordId: brand.id, detail: { lead: user.email } } });
      return { brand, user };
    });
    const token = await issueLoginToken(user.id, "invite");
    await sendEmail(
      linkEmail({
        to: user.email,
        subject: `${brand.name} is ready on Marketing Brain`,
        intro: `Hi ${user.name}, ${brand.name} is set up on Marketing Brain and you are its brand lead. Invite your agencies and team from the Team page.`,
        button: "Open Marketing Brain",
        url: continueUrl(token),
        footer: "The link works once and expires in 7 days. After that, sign in with your email address at any time.",
      }),
    );
    console.log(`Created ${brand.name} (/b/${brand.slug}) with ${user.email} as brand lead. Invitation sent.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
