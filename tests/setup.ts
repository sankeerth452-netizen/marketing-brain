// Runs before every test file. Points everything at the throwaway test database and a temporary
// local mailbox, and refuses to run against anything that is not a test database.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { testDbUrl } from "./databases";

for (const line of readFileSync(path.resolve(".env.test"), "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/);
  if (m) process.env[m[1]] = m[2];
}
process.env.DATABASE_URL = testDbUrl(process.env.DATABASE_URL ?? "", Number(process.env.VITEST_POOL_ID ?? 1));
if (!/\/mb_test(_\d)?(\?|$)/.test(process.env.DATABASE_URL)) {
  throw new Error(`Tests wipe their database, so they only run against mb_test. DATABASE_URL is ${process.env.DATABASE_URL}`);
}
delete process.env.EMAIL_API_KEY;
delete process.env.EMAIL_FROM;
process.env.DEV_MAIL_DIR = mkdtempSync(path.join(tmpdir(), "mb-test-mail-"));
