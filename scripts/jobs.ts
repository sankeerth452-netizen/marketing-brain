// Background jobs. Locally: npm run jobs -- nightly (or weekly). On Render: cron jobs in render.yaml.
import { runNightly, runWeekly } from "../src/lib/data/jobs";
import { db } from "../src/lib/db";

const which = process.argv[2];
const job = which === "nightly" ? runNightly : which === "weekly" ? runWeekly : null;
if (!job) {
  console.error("Usage: npm run jobs -- nightly | weekly");
  process.exit(2);
}
job()
  .then((r) => {
    console.log(JSON.stringify({ job: which, at: new Date().toISOString(), report: r }, null, 2));
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
