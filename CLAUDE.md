# Marketing Brain: notes for Claude

- Read README.md first: setup, commands, and the permission rules.
- Never query brand tables outside `src/lib/data/`. Every data function takes a `Viewer` and adds
  `visibleWhere(viewer)` (or checks `brandId`) itself. Pages and actions call `viewerFor(slug)` first.
- A record someone may not see returns `missing()` / `notFound()`, never a "forbidden" message.
- Every write runs in a transaction with `recordAudit`, and must be safe to repeat (one-time keys, unique constraints).
- Screens use plain words for marketers: no codes, enum values or engineering terms in the UI.
- Light mode only, no emoji, calm warm styling (see `src/app/globals.css`).
- Before a commit run `npm run check`; before a push also `npm run build`.
- Tests run against `mb_test` only (tests/setup.ts refuses anything else). `npm run db:test:prepare` after adding a migration.
- `prisma migrate reset` is locked against AI agents: ask the user to run `npm run db:reset` themselves.
