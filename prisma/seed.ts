// `npm run db:seed`: fills an empty local database with the demo world (prisma/world.ts).
// `npm run db:reset` wipes the local database, re-runs every migration, then runs this.
import { PrismaClient } from "@prisma/client";
import { PEOPLE, seedWorld } from "./world";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("The demo data is for local and staging databases only.");
  const db = new PrismaClient();
  try {
    if ((await db.brand.count()) > 0) {
      console.log("The database already has data. Run `npm run db:reset` to start again from the demo data.");
      return;
    }
    await seedWorld(db);
    console.log("Demo data ready. Sign in at http://localhost:3100/sign-in as any of:");
    for (const p of PEOPLE) console.log(`  ${p.email.padEnd(26)} ${p.name}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
