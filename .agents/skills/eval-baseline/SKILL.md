---
name: eval-baseline
description: Run the ReadSlot two-model Groq and Gemini Flash baseline and record the results table.
---

# Live baseline eval

Use this when the owner asks for the two-model results table or after changing
`src/ai/`.

## Preconditions

- Work in the ReadSlot project folder.
- `.env.local` contains `GROQ_API_KEY` and `GEMINI_API_KEY`. Do not print them.
- `npm test` already passed. Mocked tests are not a live baseline.

## Run

```bash
set -a
source .env.local
set +a
npm run eval:baseline
```

The harness writes `docs/EVAL.md` and `artifacts/eval-results.json`.

## Failure cases

- Missing keys: stop and ask the owner to update `.env.local`. Do not invent
  scores.
- Quota or auth errors: record the failure in the table; do not switch providers
  or enable paid overage.
- Invalid JSON after one retry: count the task as unsuccessful and invalid.
- Never commit `.env.local`, raw keys, or unlabeled fixture drafts as live output.
