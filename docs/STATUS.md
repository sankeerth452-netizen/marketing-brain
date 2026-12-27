# Where the build stands against Nitin's briefs

Source: the engineering brief (core A–F, supporting 01–10, release gates) and the one-page product brief.
Ticked = built and covered by tests or a browser check. Each line says where it is checked.
Test files are in `tests/`; "browser" means walked through by hand on the demo data.

## The demo the briefs describe
- [x] Fictional retailer (Wrenfield), one brand lead, three separately signed-in agencies (SEO, paid search, social), CRM in-house. *`prisma/world.ts`; isolation, permissions*
- [x] SEO: growing interest in how a linen dress fits. Paid search: ad-copy results from a promotion, with test conditions. Social: shoot booked. CRM needs the footage. *seed; browser*
- [x] Social asks Brand chat "What are the other teams seeing that should change my shoot brief?" and gets the search observation, the paid test conditions and the shoot date, each linked to its source. *workflow "same facts"; browser*
- [x] The answer marks filming a fit demonstration as an idea to test, names the approved brand message, and offers to propose a change to the shoot brief. *workflow; browser*
- [x] Social edits the proposal, the brand lead approves, both teams see the updated plan; the task links back and the proposal keeps its sources. *workflow "runs once from draft to the agreed plan"; browser*
- [x] Reverse flow: social shares the see-through question; SEO is offered it for collection-page FAQs; paid search records using it for landing pages; the brand lead sees who used it. *opportunities "reverse flow"*
- [x] Replay on a second brand (Kestrel) proves isolation, including Brand chat and suggestions. *opportunities "second brand"; isolation*

## Core requirements
- [x] A · Workspace: brands, agencies, users, channels, memberships; several teams per channel; brand controls access; private drafts, brand-shared work, finance-restricted info. Revoking access applies to saved conversations. *isolation, permissions, workflow "removed access"*
- [x] B · Versioned strategy; channel plans on a shared campaign (objective, audience, message, timing, assets, dependencies, owner); planned/live/reviewed; conflicts (unowned need, clashing launch dates, unapproved message, late need); propose a correction and see the agreed version. *workflow "shared strategy", "the launch campaign"*
- [x] C · Updates of every kind with source, owner, date, channel, audience or campaign, scope, last-updated; a partner's own tool can share a finding once; missing and stale updates flagged. *permissions, integrations "partner API" and "flags quiet channels"*
- [x] D · Brand chat: own channel by default, permitted perspective switch, date range and campaign filters, follow-ups, by-channel summary, dated citations, observation vs hypothesis, gaps; "What evidence supports that?" returns the records. *workflow "Brand chat"; browser*
- [x] E · Opportunities (try a finding, reuse work, line up audiences, sort out clashes) saved to the campaign as proposals with sources, receiving channels, reason, decision owner, due date and status; accept / amend / defer / dismiss; the approved action appears once in the plan with owners and a review date. *opportunities, workflow*
- [x] F · Which findings informed which channel's work, the action and the reviewed outcome; the brand lead's weekly view; "which channels changed plans because of another team's finding this month" with a trace to the source; inconclusive results resurface. *learning, integrations "weekly view"*

## Supporting requirements
- [x] 01 · Server-side scoping of records, search, chat, notifications, exports; stable IDs. *isolation, integrations "exports", billing "notifications"*
- [x] 02 · Brand memory: goal metric, baseline, target, owner, effective dates; versioned goals; decisions with reasons; "aiming for now" vs "last quarter" answered with dated citations. *workflow "memory questions"*
- [x] 03 · Tasks: creator, assignee, implementer, status, dependencies, dates, assets; launch separate from completion; several tasks under one measurable change. *learning "tasks and launches"*
- [x] 04 · Similar earlier work shown on task creation with reasons, age, status and prior result; open / link as follow-up / different work; dismissals recorded and used. *learning "have we done this before?"; browser*
- [x] 05 · Analytics (GA4, Search Console): daily figures with definitions; last sync, figures-up-to, gaps; reruns never double a figure. *integrations "analytics"* (real Google not yet tried, see below)
- [x] 06 · Launch monitoring: before vs after, absolute and % change, new pages with no before figure, too little volume / overlapping changes / unfinished periods / tracking changes flagged. *integrations; browser*
- [x] 07 · Review windows notify creator and implementer once; gain / decline / no clear change / inconclusive; caveats and evidence strength kept and shown in answers. *integrations "review window", learning*
- [x] 08 · Pasted brief → goals, deliverables, constraints, questions, suggested tasks; partial approval with edits; retries make no duplicates; rejected work kept with its reason. *integrations "pasted briefs"*
- [x] 09 · Restricted billing: view and edit access; fee schedules (cadence, payer, terms); monthly equivalent; one invoice draft per due date; only agency-billed amounts in drafts. *billing*
- [x] 10 · Billing kept out of chat, reports, exports and notifications for people without access; finance details in exports only by explicit choice. *billing, integrations "exports", workflow "never cites finance"*

## Carried over from the prototype
The engineering brief asks to reuse the prototype's concepts. Each one below is built on the same permissions and retry-safe writes as the rest.
- [x] Account review: how the business makes money, the number it's judged on, where the figure comes from and who reports it; monthly business outcomes with target, figure, how complete it is, the date it covers up to, source and owner. *review "business outcomes", "account setup"*
- [x] Decisions with follow-up: an owner and a check-by date; closing one needs a note on what came of it. *review "decisions and follow-up"*
- [x] Monthly channel costs on the billing page: agency fee, media plan, media actual, against plan and total cost, by channel, with totals; agencies see and record only their own channels. *review "monthly channel costs"*
- [x] Monthly report: summary, outcomes, follow-ups, launches and results, cross-channel learning, market insights and suggested responses, from brand-shared work only; fees and spend only when someone with billing access ticks the box; print or save as PDF. *review "monthly report"; browser*
- [x] Market insights: dated evidence with source, link and a suggested response. *review "market insights"*
- [x] Case studies (also named in requirement 10): a first draft of a website article from approved results only, every caveat kept and no claim that the work caused the change; fees and spend only by explicit choice of someone with billing access, and only shown to people allowed to see them; download as a web page. *review "case studies"*
- [x] Budget scenarios: compare adding or cutting spend across channels with your own assumptions; nothing saved, no workspace figures read. *review "budget scenarios"*
- [x] Task board (to do, in progress, done) with a status change on each card. *browser*
- [x] Brand chat quick buttons: "Summarise other channels", "Show supporting evidence", "What should I do next?". *browser*
- [x] Overview headline numbers: open tasks, decisions waiting, results to review, and delivery this month. *review "overview headline numbers"*

## Release gates
- [x] Tenant isolation. *isolation (every person × brand × record), opportunities "second brand"*
- [x] Billing permission tests. *billing, permissions*
- [x] Traceable findings. *learning "tracing a finding to its result"*
- [x] Retry-safe writes. *retry; one-time form keys on every create, checked in workflow, billing, integrations, opportunities*

## Integrations
- [x] Brand Assistant read-only adapter (brand ID, source record ID, observation date, evidence URL, dataset version, summary); imports never duplicate; freshness shown. *integrations "Brand Assistant import"*
- [x] Background jobs (figures sync, Brand Assistant pull, quiet-channel checks, review reminders, invoice drafts, weekly digest), started by the first visit each day, or on a schedule with `npm run jobs` (the paid setup at the bottom of `render.yaml`). *integrations "background jobs", connections*

## Phase 2: the AI and the connections
- [x] Built-in AI that matches by meaning ("too sheer" finds "see-through"), runs inside the app, costs nothing and sends nothing out. Used by Brand chat, search, suggestions, the similar-work check and the weekly reminders. *quality; `evals/README.md` has the scores and how they are worked out*
- [x] Brand chat reads what kind of question it is (goals, what changed, what has no owner, what worked, and so on), follows up on the last answer, and says so when nothing on record covers it. *quality, workflow*
- [x] "Did this help?" on each answer; the Connections page shows how often answers, similar-work matches and suggestions proved useful, as counts only. *connections "answers and updates"*
- [x] "Who this matters to" on an update: the other teams' current plans it touches, and which part. *connections; browser*
- [x] Connections page for the brand team: what each connection adds, what it costs, how to turn it on, and a button that really tries it. *connections; browser*
- [x] Real figures without a Google setup: upload the file Search Console or Google Analytics exports. The same dates replace what was there. *connections "figures from a file"; browser*
- [x] Daily and weekly work without paid scheduling: the first visit to a brand each day starts it, once, however many people arrive. *connections "daily work without a scheduler"*

## Not yet tried against the real services
Built and tested against stand-ins; each needs a real account to try end to end:
- Claude answers (tests and the demo use the built-in AI; set `ANTHROPIC_API_KEY`)
- Google Analytics 4 and Search Console (sample figures until `GOOGLE_SERVICE_ACCOUNT_JSON` is set)
- A real export from Search Console or Google Analytics (the upload is tested with files made in their usual shape)
- Email through Resend, and a live Brand Assistant feed

## Questions for Nitin
- Agency staff with finance access see only their own agency's fees (tighter than the first plan's wording). Is that right?
- Hosting region (the config says Singapore).
- Opportunities are matched by meaning inside the app, so they cost nothing to run. Should Claude also rank and word them when it's connected?
- Ten real questions from each team would make the AI's score mean more than questions we wrote ourselves. Can the agencies send some?
