// `npm run db:seed`: fills an empty local database with the demo world (prisma/world.ts).
// `npm run db:reset` wipes the local database, re-runs every migration, then runs this.
// On Render it runs after every deploy: it fills the database once on a demo site (DEMO_MODE=on)
// and does nothing anywhere else.
import { PrismaClient } from "@prisma/client";
import { syncSource } from "../src/lib/data/analytics";
import { PEOPLE, seedAccountReview, seedWorld } from "./world";

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.DEMO_MODE !== "on") {
    console.log("Not a demo site (DEMO_MODE is not on): no demo data loaded.");
    return;
  }
  const db = new PrismaClient();
  try {
    if ((await db.brand.count()) > 0) {
      // A demo database from an earlier version: add the demo records for newer features, if missing.
      const isDemo = (await db.brand.count({ where: { slug: { in: ["wrenfield", "kestrel"] } } })) === 2;
      const added = isDemo ? await seedAccountReview(db) : 0;
      console.log(added ? `Added ${added} demo records for newer features.` : "The database already has data. Run `npm run db:reset` to start again from the demo data.");
      return;
    }
    const w = await seedWorld(db);
    for (const id of Object.values(w.sources)) await syncSource(id);
    const url = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3100";
    console.log(`Demo data ready. Sign in at ${url}/sign-in as any of:`);
    for (const p of PEOPLE) console.log(`  ${p.email.padEnd(26)} ${p.name}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
