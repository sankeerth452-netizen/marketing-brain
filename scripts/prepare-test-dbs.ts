// `npm run db:test:prepare`: makes one throwaway database per test worker (mb_test, mb_test_2, and so on)
// and brings each up to the latest migration, so test files can run side by side without sharing data.
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { TEST_WORKERS, testDbUrl } from "../tests/databases";

const run = promisify(execFile);
const base = process.env.DATABASE_URL ?? "";
if (!/\/mb_test(\?|$)/.test(base)) throw new Error(`Expected the mb_test database, found ${base}.`);

async function main() {
  const db = new PrismaClient({ datasourceUrl: base.replace(/\/mb_test/, "/postgres") });
  const have = new Set((await db.$queryRaw<{ datname: string }[]>`SELECT datname FROM pg_database`).map((d) => d.datname));
  for (let i = 1; i <= TEST_WORKERS; i++) {
    const name = new URL(testDbUrl(base, i)).pathname.slice(1);
    if (!have.has(name)) await db.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  }
  await db.$disconnect();
  await Promise.all(Array.from({ length: TEST_WORKERS }, (_, i) => run("npx", ["prisma", "migrate", "deploy"], { env: { ...process.env, DATABASE_URL: testDbUrl(base, i + 1) } })));
  console.log(`${TEST_WORKERS} test databases are ready.`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
