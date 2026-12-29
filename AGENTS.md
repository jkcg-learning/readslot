# ReadSlot engineering contract

## Project overview

ReadSlot is a private Chrome Manifest V3 side-panel extension. It helps one owner
save pages, choose a deadline-led next read, keep notes, review optional AI
drafts, and follow through. Version `0.1.2` lives in `package.json`. The product
stays local: no account, telemetry, sync, or cloud DB.

## Architecture and dependency boundaries

Dependency direction: `entrypoints/` and `src/ui/` → adapters → `src/domain/`.

- `src/domain/` owns persisted records, queue rules, review decisions, and backup
  validation. It has no Chrome or UI imports.
- `src/storage/` performs transactional IndexedDB reads and writes.
- `src/browser/` captures an explicitly saved page and schedules reminders.
- `src/ai/` streams Groq, Gemini Flash, or local Ollama drafts, validates JSON,
  and retries once after a validation failure.
- `marketing/video/` is a separate Remotion package and is excluded from the
  extension bundle.

Browser content has no library, key, or arbitrary fetch access. See
`docs/ARCHITECTURE.md`.

## Key directories

```text
entrypoints/     Side panel and background worker
src/domain/      Pure reading, review, and backup rules
src/storage/     Transactional IndexedDB
src/browser/     Capture and reminders
src/ai/          Streaming providers, schema validation, one retry
src/ui/          Now, Library, detail, Settings
tests/           Unit, eval harness, unpacked-extension journey
docs/            Product, architecture, delivery, release, eval
marketing/video/ Demo source and packaging
```

## Verified commands

```bash
npm ci
npm run dev
npm run build
npm run zip
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run check
npm run eval:baseline
PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npx playwright install chromium
npm run video:setup
npm --prefix marketing/video run check
```

CI runs lint, typecheck, test, build, and e2e for the extension, then
`artifacts/SHA256SUMS`. The local `marketing/` folder is gitignored.

## Engineering and security invariants

Work in this project folder. Use the host workspace as the coding sandbox;
`npm run check` runs its verification. No Docker or cloud environment is needed.
Do not read host cloud credentials or production environments. `.env.local` may
hold eval keys only when the owner places them there; never print, commit, or
copy those values.

Keep public TypeScript symbols documented. `npm run lint` runs ESLint, TSDoc on
exported symbols, and Prettier. Validate persisted data, backups, messages, URLs,
and AI responses. IndexedDB writes must be transactional; never silently reset
invalid stored data. Never bundle, log, export, or commit a provider key. Groq,
Gemini Flash, and local Ollama are optional, require an explicit UI action,
stream draft tokens, validate JSON against the insights schema, retry once after
a validation failure, and cannot approve summaries or create follow-ups
automatically. Ollama needs no key and stays on this computer.

Use only synthetic reading data in tests and captures. Label illustrative AI
drafts; do not present fixtures as live model output. Keep voice embeddings,
weights, raw captures, credentials, and cache directories out of version control.

## Change discipline and definition of done

The owner authorized incremental local commits and pushes to the private
ReadSlot repository. Commit only project changes. Future protected-branch pushes,
deploys, or publication need confirmation unless explicitly authorized in-session.

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and
`npm run test:e2e` before handing off changes. Done means those gates pass,
changes are reviewable, documentation matches behavior, and unverified
provider/device/media checks are stated honestly.

Do not copy generic Genesis skills.

## Delivery record

Follow `docs/DELIVERY.md`. Connection is `connected`: file one issue before
implementation, record Do now / Defer / Won't do, set Todo / In Progress / Done,
and land the change on a pull request whose body contains `Refs #N` and
`Fixes #N`. Move the card to Done only after default-branch CI is green.
Production releases and legal review remain human-owned issues.

## Release number

Follow `docs/RELEASE.md`. The next change reads that file and asks the owner
which bump the release is. The agent does not choose the number and does not
create the tag.

## Local handoff

When resuming unfinished work, read `.genesis/handoff.md` if it exists. Check
that its branch and issue match before using it, then open only the files it
names. When pausing unfinished work or switching harness, overwrite it with the
issue, the branch, the last check and its result, the files that matter, one
failed approach to skip, and the next action. A decision another person needs
goes in `docs/`, not in the handoff. `.genesis/` is ignored by Git, and a harness
may still send the file to its model provider, so it holds work state only.
