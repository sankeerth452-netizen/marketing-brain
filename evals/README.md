# How good is the AI?

`npm run eval` asks the AI the questions in this folder, on the demo data, and scores the answers. It runs without Claude, so it is free and takes a few seconds. The report is saved to `evals/results/latest.txt`. `npm test` runs the same questions and fails if a score drops below the floor in `tests/quality.test.ts`.

## What is scored

- **Brand chat: right record in the first two points.** The record that answers the question is cited in one of the first two points.
- **Brand chat: the answer states the fact.** The number or finding itself is in the answer, not just a link to it.
- **Brand chat: says so.** When nothing on record answers it, the answer says so and shows no unrelated records. When it's about fees, it says fees aren't used here.
- **Done before.** The matching earlier work is in the top three, and unrelated new work brings up nothing.
- **Search.** The right record is in the first five results.
- **Suggestions.** Of the findings offered to each plan, how many a marketer would act on.

## The question sets

| File | Used for |
|---|---|
| `cases.ts`, `wide.ts` | Practice: read freely while improving the AI |
| `second.ts` | Totals only at first. Its misses were read once `third.ts` was written |
| `third.ts` | Totals only at first. Its misses were read once `unseen.ts` was written |
| `unseen.ts` | Totals only. Its misses have not been read, so this is the fairest score |

## Scores on the unseen set

The old AI matched words only. Both were asked the same questions on the same demo data.

| Measure | Old AI | Now |
|---|---|---|
| Brand chat: right record in the first two points | 1 of 30 | 24 of 30 |
| Brand chat: the answer states the fact | 2 of 28 | 23 of 28 |
| Brand chat: says so when there's nothing, or it's about fees | 0 of 7 | 6 of 7 |
| Done before: right earlier work in the top three | 6 of 8 | 8 of 8 |
| Done before: no false alert on new work | 6 of 6 | 6 of 6 |
| Search: right record in the first five | 2 of 10 | 9 of 10 |

`results/0-before.txt` is the old AI on the practice questions and `results/latest.txt` is the newest run.

If you read what `unseen.ts` misses in order to fix it, write a new unseen set first.

All of these questions were written by the same person who built the AI, about demo data. Expect lower scores on real questions until some have been collected from real users and added here.
