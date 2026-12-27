# Marketing Brain

A shared workspace owned by a brand. The brand's agencies (SEO, paid search, social, and maybe CRM)
post dated channel updates. Everyone works from one picture, and each team sees only what it is allowed to see.

This is the first full version of what Nitin's briefs ask for: shared strategy and brand memory,
campaigns with each channel's plan, dated updates, Brand chat with a channel's point of view,
opportunities and proposals with decisions, tasks with a "have we done this before?" check, launches
and measured results, the brand lead's weekly view, briefs read into tasks, restricted billing, exports,
a partner API, the Brand Assistant import and the nightly and weekly jobs. `docs/STATUS.md` lists every
requirement and how each one is checked.

## Run it on your machine

Needs Node 22 or newer and Docker Desktop.

```bash
npm install
npm run db:up          # starts the project's own Postgres 16 in Docker (port 54330)
cp .env.example .env   # then set SESSION_SECRET (the file says how)
npx prisma migrate deploy
npm run db:test:prepare
npm run db:seed        # two fictional brands, three agencies, ten people
npm run dev            # http://localhost:3100
```

Everything works without any outside accounts. Brand chat, search, suggestions and the similar-work check
use a small AI model that runs inside the app (`models/meaning`), and Claude adds to them when
`ANTHROPIC_API_KEY` is set. Launch results use sample figures until Google is connected or a file is
uploaded. The Connections page shows what is on; the settings are listed in `.env.example`.

Sign in with any demo address, for example `maya@wrenfield.test` (brand lead) or
`priya@signalsearch.test` (agency lead on both brands). Locally no email is sent: open
http://localhost:3100/dev/mail and click the link.

| Person | Brand | Role |
|---|---|---|
| maya@wrenfield.test | Wrenfield | Brand lead, finance edit |
| tom@wrenfield.test | Wrenfield | Brand team (CRM) |
| grace@wrenfield.test | Wrenfield | Brand team, finance view |
| priya@signalsearch.test | Wrenfield + Kestrel | Signal Search (SEO) lead, finance view |
| ben@brightline.test | Wrenfield | Brightline Media (paid search) lead, finance view |
| leah@loopsocial.test | Wrenfield | Loop Social lead. Her Kestrel appointment has ended, so she can't open Kestrel |
| sam@loopsocial.test | Wrenfield | Loop Social team |
| jon@kestrel.test | Kestrel Cycles | Brand lead, finance edit |
| ava@brightline.test | Kestrel Cycles | Brightline Media lead, finance edit |
| nadia@elsewhere.test | none | Has an account, no brand |

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app at http://localhost:3100 |
| `npm test` | All tests, against the `mb_test` databases (wiped on every run) |
| `npm run eval` | Score the AI on the demo questions in `evals/` and print the report |
| `npm run check` | Type check, lint and tests: run before every commit |
| `npm run build` | Production build: run before every push (it also lints) |
| `npm run db:migrate:dev -- --name what_changed` | After editing `prisma/schema.prisma`: makes and applies a migration |
| `npm run db:test:prepare` | Create the test databases (one per worker) and bring them up to the latest migration |
| `npm run db:reset` | Wipe the local database and reload the demo data |
| `npm run db:up` / `npm run db:down` | Start or stop the local Postgres |
| `npm run brand:create -- --name "Brand" --slug brand --lead "Name <email>"` | Set up a real brand and email its brand lead |
| `npm run jobs -- nightly` | Figures sync, Brand Assistant pull, review reminders, quiet-channel flags, invoice drafts |
| `npm run jobs -- weekly` | The brand lead's weekly digest email |

## How it is built

- **Next.js 15** (App Router, server components, form actions), **React 19**, **TypeScript** in strict mode
- **Postgres 16** through **Prisma 6**. Rules Prisma can't express are CHECK constraints in the migration SQL.
- **zod** checks every form. **jose** signs the session cookie.
- Sign-in by **single-use email link** (15 minutes; invitations 7 days). Only a hash of each token is
  stored. The link opens a page with a Continue button, so email scanners that open links can't use them up.
- **Vitest** against a real Postgres. Permission bugs only show up against a real database.

```
prisma/
  schema.prisma        tables; every brand table carries brandId
  migrations/          one folder per change (CHECK constraints at the end of init)
  world.ts             the demo world, shared by the seed and the tests
src/
  app/                 pages and form actions; /b/[brand]/... is everything inside a brand
  lib/access/          Viewer (who is asking, on which brand), can(), visibleWhere()
  lib/data/            THE ONLY code that queries brand tables; every function takes a Viewer
  lib/auth/            sessions and sign-in links (people and tokens only)
  lib/email.ts         Resend in production; .dev-mail/ locally
  lib/ai/              matching by meaning, question reading and ranking; claude.ts is the one place that calls Claude
  lib/analytics/       Google Analytics 4 and Search Console fetchers, and the sample figures
  app/api/v1/          the partner API (key in the Authorization header)
scripts/jobs.ts        the nightly and weekly jobs, for a scheduler (without one, the first visit each day runs them)
tests/                 isolation matrix, permissions, sign-in, retries, data-layer guard, the demo
                       workflow, learning trail, billing, integrations, opportunities
```

## What each part does

| Part | Where | Notes |
|---|---|---|
| Strategy and memory | Strategy and memory | Goals, audiences, positioning, messages, moments and measures, each versioned with effective dates and a reason. "As of" any date. Decisions with reasons. |
| Campaigns and plans | Campaigns, Calendar | Each channel's plan (objective, audience, message, brief, assets, dates, owner), versioned. Needs between teams. Clashes flagged: nobody owns a need, launch dates differ, a message isn't approved, a need arrives too late. |
| Updates | Updates | Every kind of update with source, owner, date, channel, campaign, audience and sharing scope. Quiet channels flagged. |
| Brand chat | Brand chat | Answers from your channel's point of view, from records you can see. Same facts for every team, different suggested actions. Dated citations, seen vs idea to test, gaps, "What evidence supports that?". Never uses finance records. |
| Opportunities | Opportunities | Another channel's finding to try, work to reuse, teams reaching the same people, clashes to sort out. Each can be saved as a proposal. |
| Proposals | Proposals | Sources, receiving channels, reason, decision owner, due date. Approve, approve with changes, look again later, dismiss (with a reason, stays visible). Approval makes one new plan version and one task with a review date. |
| Tasks | Tasks | Asked by, assigned to, done by, dependencies, dates, assets. Checks earlier work before saving. |
| Launches and results | Launches and results | One measurable change, several tasks. Before/after figures from its release date, with warnings (too little data, overlapping changes, tracking changes, unfinished periods). Reviewed results with caveats. |
| Who learned from whom | Who learned from whom | Which channels changed plans because of another team's finding, traced back to the finding and on to the result. |
| This week | This week | Launches, clashes, needs, decisions waiting, quiet channels, reviews due, cross-team learning, earlier unclear results. |
| Briefs | Briefs (brand team) | Paste a brief; goals, deliverables, constraints, questions and suggested tasks come out; approve, change or turn down each. |
| Billing | Billing (finance access) | Fee and media schedules, monthly equivalents, one invoice draft per due date, agency-billed only. Hidden from everyone without finance access. |
| Exports | Exports | CSV of what you can see; finance only when you have access and choose it. |
| Partner access | Partner access (leads) | API keys for an agency's own tools: read updates and campaigns, post a finding once. |
| Data sources | Data sources (brand team) | Google connection status, figures up to, gaps, tracking notes, Brand Assistant import, AI use and cost. |

## The permission rules (the part that must not break)

1. **One check, one filter.** Every page under `/b/[brand]` starts with `viewerFor(slug)`, which reads
   the membership fresh on every request. Every query for shared records adds `visibleWhere(viewer)`.
2. **Not found, never forbidden.** A record or brand you may not see looks exactly like one that doesn't exist.
3. **Sharing scopes.** Brand-shared: everyone on the brand. Agency-private: only that agency, until it
   shares it. Finance-restricted: people with finance access. Brand staff see all of it. **Agency staff
   see only their own agency's finance records**, so one agency never sees another's fees. (This is
   tighter than the first plan's wording. Confirm it with Nitin.)
4. **Access ends at once.** Removing someone, switching off an account, or an agency's appointment ending
   takes effect on the next click.
5. **One data layer.** `tests/data-layer-guard.test.ts` fails if any file outside `src/lib/data/`
   (or `src/lib/auth/` for people and tokens) imports the database.
6. **Retry-safe writes.** Forms carry a one-time key, so double clicks and retries create nothing twice.

The isolation matrix (`tests/isolation.test.ts`) checks every demo person, on every brand, against every
record, comparing against the rules written out plainly in the test. To check that the tests work,
break `visibleWhere` and watch them fail.

## Deploying

`render.yaml` is a Render Blueprint for the free setup: one web service and one Postgres database in
Singapore (the region is a kickoff question). Free means the site sleeps after 15 minutes idle, the
free database is deleted after about 30 days, and the nightly and weekly jobs don't run. The bottom
of `render.yaml` says how to switch to the paid setup (about US$15 a month), which adds the jobs back.
Every push to `main` redeploys.

Optional settings, each switching on one connection (add them in the Render dashboard):

| Setting | Switches on |
|---|---|
| `ANTHROPIC_API_KEY` | Written Brand chat answers, brief reading and a meaning check for similar work (Claude Opus 5.5). Without it the built-in rules are used. |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Real Google Analytics 4 and Search Console figures. Give the service account read access to each property. |
| `BRAND_ASSISTANT_URL`, `BRAND_ASSISTANT_TOKEN` | The nightly pull of Brand Assistant signals. Files can always be imported by hand. |

## The demo site

`render.yaml` turns on `DEMO_MODE`. After each deploy the seed step loads the demo brands into an
empty database (it never touches one that already has data). Sign-in links for the demo people
(addresses ending in `.test`, which can never receive real email) appear in the demo mailbox at
`/dev/mail`, so anyone with the address can try the demo as Maya, Leah and the others. Real people
need the email service (`EMAIL_API_KEY`, `EMAIL_FROM`). Set `DEMO_MODE` to `off` before real teams
use the site.

## Not yet tried against the real services

These are built and tested against stand-ins, and need real accounts to try end to end: Claude
answers (the tests use the built-in rules), Google Analytics and Search Console (the tests use sample
figures), sending email through Resend, a live Brand Assistant feed, and the Render cron jobs.
