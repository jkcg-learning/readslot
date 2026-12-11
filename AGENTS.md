# ReadSlot engineering contract

Work in this project folder. Use the host workspace as the coding sandbox;
`npm run check` runs its verification. No Docker or cloud environment is needed.
Do not read host cloud credentials or production environments. The owner
explicitly supplied the voice asset in Downloads for local narration only.

Run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and
`npm run test:e2e` before handing off changes. Browser installation uses
`PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npx playwright install chromium`.
The video package has its own `check`, `compositions`, `still`, and `render` commands.

Dependency direction: UI/entrypoints → adapters → pure domain. Keep public
TypeScript symbols documented. Validate persisted data, backups, messages, URLs,
and AI responses. IndexedDB writes must be transactional; never silently reset
invalid stored data. Never bundle, log, export, or commit a provider key. Groq
is optional, requires an explicit UI action, and cannot approve summaries or
create follow-ups automatically. No account, telemetry, sync, or cloud DB.

Use only synthetic reading data in tests and captures. Label illustrative AI
drafts; do not present fixtures as live model output. Keep voice embeddings,
weights, raw captures, credentials, and cache directories out of version control.

The owner authorized incremental local commits and pushes to a new private
ReadSlot repository. Commit only project changes. Future protected-branch pushes,
deploys, or publication need confirmation unless explicitly authorized in-session.
For subsequent GitHub features, product-manager files an issue before coding,
records Do now/Defer/Won't do, and adds it to the Todo/In Progress/Done board.
Work begins after owner acceptance. PR bodies include `Refs #N` and `Fixes #N`.
Move the card to Done only after default-branch CI is green. Production releases
and legal review remain human-owned issues. Do not copy generic Genesis skills.

Done means the appropriate gates pass, changes are reviewable, documentation
matches behavior, and unverified provider/device/media checks are stated honestly.
