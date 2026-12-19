# Marketing Brain

A shared workspace owned by a brand. The brand's agencies (SEO, paid search, social, and maybe CRM)
post dated channel updates. Everyone works from one picture, and each team sees only what it is allowed to see.

This repository is the **base**: week 1 of the build plan. It has sign-in, brands, agencies, people and
roles, channel updates with sharing scopes, and the permission layer and tests that everything later
(strategy, calendar, Brand chat, proposals) builds on.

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

Sign in with any demo address, for example `maya@tallowood.test` (brand lead) or
`priya@signalsearch.test` (agency lead on both brands). Locally no email is sent: open
http://localhost:3100/dev/mail and click the link.

| Person | Brand | Role |
|---|---|---|
| maya@tallowood.test | Tallowood Home | Brand lead, finance edit |
| tom@tallowood.test | Tallowood Home | Brand team (CRM) |
| grace@tallowood.test | Tallowood Home | Brand team, finance view |
| priya@signalsearch.test | Tallowood + Kestrel | Signal Search (SEO) lead, finance view |
| ben@brightline.test | Tallowood Home | Brightline Media (paid search) lead, finance view |
| leah@loopsocial.test | Tallowood Home | Loop Social lead. Her Kestrel appointment has ended, so she can't open Kestrel |
| sam@loopsocial.test | Tallowood Home | Loop Social team |
| jon@kestrel.test | Kestrel Cycles | Brand lead, finance edit |
| ava@brightline.test | Kestrel Cycles | Brightline Media lead, finance edit |
| nadia@elsewhere.test | none | Has an account, no brand |

## Everyday commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app at http://localhost:3100 |
| `npm test` | All tests, against the `mb_test` database (wiped on every run) |
| `npm run check` | Type check, lint and tests: run before every commit |
| `npm run build` | Production build: run before every push (it also lints) |
| `npm run db:migrate:dev -- --name what_changed` | After editing `prisma/schema.prisma`: makes and applies a migration |
| `npm run db:test:prepare` | Bring the test database up to the latest migration |
| `npm run db:reset` | Wipe the local database and reload the demo data |
| `npm run db:up` / `npm run db:down` | Start or stop the local Postgres |
| `npm run brand:create -- --name "Brand" --slug brand --lead "Name <email>"` | Set up a real brand and email its brand lead |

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
tests/                 isolation matrix, permissions, sign-in, retries, data-layer guard
```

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

## Deploying (not done yet)

`render.yaml` describes a Render web service and Postgres in Singapore (the region is a kickoff question).
Before the first deploy you need: a GitHub repository, a Render account, and an email service account
(Resend) with a verified sending domain. Set `EMAIL_API_KEY`, `EMAIL_FROM` and `APP_URL` in Render, then
run `npm run brand:create` once from Render's shell.

## What comes next (build plan)

- Week 2: strategy versions, campaigns, audit log page
- Week 3: channel plans, dependencies, campaign calendar, conflict checks
- Week 4: stale and missing checks, isolation tests over every route, first staging deploy
- Weeks 5 to 7: Brand chat (facts, perspective, citation check), proposals and decisions
- Weeks 8 to 10: weekly view, digest email, insight-use chain, pilot
