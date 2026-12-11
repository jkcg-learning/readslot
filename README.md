# ReadSlot

**Make time for what matters.** A local Chrome side panel for choosing your next
read, keeping reviewed notes, and following through.

Save a page, give it a deadline, and choose a reading time. ReadSlot recommends
one page that fits while keeping more urgent, longer reads visible. Notes,
summary decisions, topics, and follow-ups stay in this Chrome profile.

## Start in Chrome

Requires Node 22.18+ and npm for development; Chrome 116+ to use the extension.

1. Run `npm ci` and `npm run build` in this folder.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**,
   and select this project's `.output/chrome-mv3` directory.
3. Pin ReadSlot. On a webpage, click its toolbar icon, choose **Save this page**,
   and approve access to that site when Chrome asks.

After loading the built extension, no development server is needed. Save works
when you switch sites with the panel open; each new site needs your approval.
The Save button shows the current site's name. Tab metadata identifies that
page; article content is read only after you choose Save and grant site access.
Restricted browser pages cannot be captured; some sites save as links only,
with source-text paste available.

For an existing unpacked installation, replace the files in the same folder and
click ReadSlot's reload arrow in `chrome://extensions`. Keeping the same folder
preserves its extension identity and local library. Settings shows the version.

## Everyday flow

- **Now:** choose 5, 10, 20, or 30 minutes and see one explained next read.
- **Library:** search by title, URL, or topic; filter queued, finished, and archived.
- **Page detail:** edit estimates, deadlines, topics, and reminders; write notes;
  explicitly mark the page read; add a re-read, action, or progress check.
- **Review:** request a Groq draft after reading, edit/approve/reject it, and keep
  the generated original plus the final decision. Suggestions schedule nothing
  until you explicitly add the follow-up.
- **Settings:** export/merge JSON backups and optionally configure Groq.

Groq is optional. Enter your own Free-plan key in Settings; Chrome holds it only
for the current session. Re-enter after browser restart or extension reload.
Only requested source text is sent to Groq. No hosted account, database, sync,
or local helper process is required. Backups exclude the key.

Reminders need Chrome running and OS notifications enabled. Sleep can delay them;
the due list stays available. Export your library before removing the extension
or deleting its profile data. The local store is not an encrypted vault.

## Commands

| Command                                                                         | Purpose                                                   |
| ------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `npm run dev`                                                                   | WXT development build with a separate browser profile     |
| `npm run build`                                                                 | Produce `.output/chrome-mv3`                              |
| `npm run zip`                                                                   | Package the unpacked extension                            |
| `npm run lint`                                                                  | ESLint, exported API documentation, and formatting checks |
| `npm run typecheck`                                                             | Generate WXT types and run strict TypeScript              |
| `npm test`                                                                      | Deterministic domain, storage, and AI-boundary tests      |
| `PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npx playwright install chromium` | Install the project-local browser                         |
| `npm run test:e2e`                                                              | Run an isolated unpacked-extension journey                |
| `npm run check`                                                                 | Run the complete application quality gate                 |
| `npm run demo:capture`                                                          | Record synthetic demo flows in a separate profile         |
| `npm run video:setup`                                                           | Install pinned video dependencies                         |
| `npm run video:render`                                                          | Export the 60-second `ReadSlotDemo` MP4                   |

The E2E harness uses the production manifest in an isolated profile, starting
without site grants. It verifies the first Save request and user gesture, then
simulates native consent through Chrome's extension manager and activates that
site through the real optional-permission API. It checks capture across two
sites, form-value exclusion, local edits, reading completion, follow-ups, no-key
AI failure, and offline restart. Native consent dialog interaction is not
automated. Unit tests cover denied access, navigation races, review history,
and provider boundaries. Live Groq access requires the owner's key.

## Architecture and demo

One application, one local IndexedDB snapshot updated transactionally. Pure
domain rules live under `src/domain`; browser, storage, and AI adapters point
inward; React binds them in `src/ui`. See [architecture](docs/ARCHITECTURE.md),
[product scope](docs/PRODUCT.md), and [initial decision](docs/adr/0001-initial-architecture-and-stack.md).

The separate [video package](marketing/video/README.md) combines actual extension
footage with Remotion scenes, the owner's locally generated clone narration,
and captions. Its illustrative summary draft is labeled; the review actions are
real. No live Groq result is claimed without an actual provider run.

Ready-to-use files are in [artifacts](artifacts/): the MP4, SRT captions, poster,
and extension ZIP. Run `npm run video:package` after rendering to normalize speech
and package these files with hashes. [YouTube copy](artifacts/YOUTUBE.md) includes
a draft title, description, and chapter markers. The
[handoff report](docs/HANDOFF.md) records verification and its limits.

Private software. Copyright 2026 Jyothish CHANDRASENAN. All Rights Reserved.
