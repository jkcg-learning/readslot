# ReadSlot

<img src="docs/images/cover.png" width="900" alt="ReadSlot cover with the Now side panel and the line Make time for what matters">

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

After loading the built extension, save, queue, and notes work in Chrome with
no helper process. Save works when you switch sites with the panel open; each
new site needs your approval.
The Save button shows the current site's name. Tab metadata identifies that
page; article content is read only after you choose Save and grant site access.
Restricted browser pages cannot be captured; some sites save as links only,
with source-text paste available.

For an existing unpacked installation, replace the files in the same folder and
click ReadSlot's reload arrow in `chrome://extensions`. Keeping the same folder
preserves its extension identity and local library. Settings shows the version.

## Everyday flow

- **Now:** choose 5, 10, 20, or 30 minutes and see one explained next read.
  Ask your library about saved pages. It calls `list_saved_pages`,
  `choose_next_read`, or `sum_reading_minutes`, shows each tool result as
  **Pages**, **Next read**, or **Total time**, and does not change saved pages.
  It does not call MCP. After a next-read result, the suggested page appears
  as a button that opens it in a new tab. The loop stops after 12 steps.
- **Find pages:** a separate box below Ask your library. It stays off until
  **Enable local MCP** is on. Type a topic and click **Find pages**. The loop
  may call `search_web`, `fetch_page`, `search_open_library`, `research_notes`,
  and `show_research_dashboard`. Those chips read **Search**, **Fetch page**,
  **Open Library**, **Notes**, and **Dashboard**. The instruction is
  `Find three pages to read about TOPIC. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.`
  Recommendation cards come from tool-backed HTTPS URLs. **Add to library** is
  an owner click and saves a link-only item with empty source text. It does
  not open the page. The Prefab dashboard shows queued count, queued minutes,
  recommended count, next read, queue table, and recommended titles. If the
  helper is down, the panel says
  `Start the local Python MCP server, then ask again.` The loop stops after
  12 steps.
- **Library:** search by title, URL, or topic; filter queued, finished, and archived.
- **Page detail:** edit estimates, deadlines, topics, and reminders; write notes;
  explicitly mark the page read; add a re-read, action, or progress check.
- **Review:** after reading, ask Groq, Gemini, or local Ollama for a summary of
  the page, watch the JSON stream in, then edit, approve, or reject it. Keep the
  generated original plus the final decision. Suggestions schedule nothing until
  you explicitly add the follow-up.
- **Settings:** export/merge JSON backups and optionally configure Groq, Gemini,
  local Ollama, or **Optional local MCP**.

<p>
  <img src="docs/images/now.png" width="220" alt="Now view with one next read for ten minutes">
  <img src="docs/images/library.png" width="220" alt="Library with one queued page">
  <img src="docs/images/model.png" width="220" alt="Finished page with notes and the Groq model selector">
  <img src="docs/images/streaming.png" width="220" alt="Live Groq JSON streaming into the side panel">
</p>
<p>
  <img src="docs/images/review.png" width="220" alt="Summary draft waiting for approval">
  <img src="docs/images/approved.png" width="220" alt="Approved summary after the owner accepts the draft">
  <img src="docs/images/settings.png" width="220" alt="Settings with optional Groq and Gemini keys held for the session">
</p>
<p>
  <img src="docs/images/agent.png" width="220" alt="Now view with Ask your library and a local Ollama model selector">
  <img src="docs/images/agent-step.png" width="220" alt="Reading agent showing Pages as a button and the queued titles with topics">
  <img src="docs/images/agent-answer.png" width="220" alt="Reading agent chain ending with a Suggested read button that opens the page">
</p>

Groq, Gemini Flash, and local Ollama are optional. Enter Groq or Gemini keys in Settings;
Chrome holds them only for the current session. Re-enter after browser restart
or extension reload. Only requested source text is sent to the selected model.
Each reply must match the insights JSON schema; one validation retry is allowed.
No hosted account, database, telemetry, or sync is required. Local Ollama is
optional and needs no key. Ollama and MCP both use localhost. Backups exclude
provider keys. Task-level notes stay in [docs/EVAL.md](docs/EVAL.md).
Local setup notes are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Delivery and
release records are in [docs/DELIVERY.md](docs/DELIVERY.md) and
[docs/RELEASE.md](docs/RELEASE.md).

## Optional local MCP

Find pages can call a local Python helper for web search, page fetch, Open
Library, a JSON research notebook, and a Prefab dashboard. Ask your library
stays on saved pages and does not call MCP. Chrome still keeps the reading
library, session keys, and approval UI. Provider keys stay in Chrome session
storage and are not sent to Python.

1. Run `npm run setup:mcp` from this folder.
2. Start the helper from the repository root:
   `mcp-server/.venv/bin/python -m readslot_mcp.server`.
   Add `--read-only` to refuse notebook writes for that process.
3. In Settings, open **Optional local MCP**, choose **Enable local MCP**, and
   grant localhost access when Chrome asks. Choose **Disable local MCP** to
   turn Find pages off again.
4. Leave **Read-only research** off to allow writes. After enable, writes are
   allowed unless that switch is on. Each write waits for **Approve** or
   **Refuse**.

The helper listens on `http://127.0.0.1:8765/mcp` and binds `127.0.0.1` only.
Saved briefs live in `.local/readslot-mcp/research-briefs.json`. If the helper
is stopped, Find pages says `Start the local Python MCP server, then ask again.`
Save, queue, notes, and Ask your library still work without it.

## Two-model baseline

Live run on 18 December 2026 against four synthetic reading tasks. Success means
schema-valid JSON after at most one validation retry, plus a non-empty summary
or at least one topic. Cost uses public list prices from that date. Free-tier
billed cost is $0.00.

| Model              | Success | Valid JSON | Mean latency | Cost                                |
| ------------------ | ------- | ---------- | ------------ | ----------------------------------- |
| openai/gpt-oss-20b | 100%    | 100%       | 490 ms       | $0.000673 list / $0.00 if Free tier |
| gemini-3.8-flash   | 75%     | 75%        | 49300 ms     | $0.006534 list / $0.00 if Free tier |

Groq completed every task with valid JSON. Gemini Flash returned valid JSON on
three tasks. Its `queue-topics` run stayed unsuccessful after HTTP 503, a
timeout, and HTTP 429. Neither model needed a schema retry on a completed reply.

Reminders need Chrome running and OS notifications enabled. Sleep can delay them;
the due list stays available. Export your library before removing the extension
or deleting its profile data. The local store is not an encrypted vault.

## Commands

| Command                                                                         | Purpose                                                     |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `npm run dev`                                                                   | WXT development build with a separate browser profile       |
| `npm run build`                                                                 | Produce `.output/chrome-mv3`                                |
| `npm run zip`                                                                   | Package the unpacked extension                              |
| `npm run lint`                                                                  | ESLint, exported API documentation, and formatting checks   |
| `npm run typecheck`                                                             | Generate WXT types and run strict TypeScript                |
| `npm test`                                                                      | Deterministic domain, storage, and AI-boundary tests        |
| `npm run setup:mcp`                                                             | Create `mcp-server/.venv` and install from the MCP lockfile |
| `npm run test:mcp`                                                              | Run the Python MCP contract tests                           |
| `npm run eval:baseline`                                                         | Live Groq + Gemini Flash baseline; writes `docs/EVAL.md`    |
| `PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npx playwright install chromium` | Install the project-local browser                           |
| `npm run test:e2e`                                                              | Run an isolated unpacked-extension journey                  |
| `npm run check`                                                                 | Lint, typecheck, unit, MCP, build, and e2e gates            |
| `npm run demo:capture`                                                          | Record synthetic demo flows in a separate profile           |
| `npm run demo:live`                                                             | Record one live Groq stream into README stills              |
| `npm run demo:agent`                                                            | Record one live Find pages run                              |
| `npm run demo:package-live`                                                     | Turn that recording into the landscape MP4                  |
| `npm run video:setup`                                                           | Install pinned video dependencies                           |
| `npm run video:render`                                                          | Export the 60-second `ReadSlotDemo` MP4                     |

The E2E harness uses the production manifest in an isolated profile, starting
without site grants. It verifies the first Save request and user gesture, then
simulates native consent through Chrome's extension manager and activates that
site through the real optional-permission API. It checks capture across two
sites, form-value exclusion, local edits, reading completion, follow-ups, no-key
AI failure, and offline restart. Native consent dialog interaction is not
automated. Unit tests cover denied access, navigation races, review history,
and provider boundaries. Live Groq or Gemini access requires the owner's keys.
Live Ollama access requires a local Ollama server with `llama3.2`.
`npm run eval:baseline` needs `GROQ_API_KEY` and `GEMINI_API_KEY` in that process
only.

## Architecture and demo

One application, one local IndexedDB snapshot updated transactionally. Pure
domain rules live under `src/domain`; browser, storage, and AI adapters point
inward; React binds them in `src/ui`. Optional Find pages research uses the
local Python helper in `mcp-server/`. See [architecture](docs/ARCHITECTURE.md),
[product scope](docs/PRODUCT.md), and [initial decision](docs/adr/0001-initial-architecture-and-stack.md).

The 60-second demo is a Remotion film with local Phonon narration in the owner's
voice. The packaged film recaps Session 3 Ask your library, then shows one live
local Ollama Find pages run: the typed topic, Search, Fetch page, Open Library,
Notes, and Dashboard, the notebook approval card, three recommendation cards,
Add to library, Prefab with the next read in the side panel, and the read-only
write refusal. The Remotion
source stays in the local `marketing/` folder and is not part of the repository.

A shorter silent recording of that same Groq request is also here:
[readslot-live-stream.mp4](artifacts/readslot-live-stream.mp4), with
[captions](artifacts/readslot-live-stream.srt). The JSON on screen came from
`openai/gpt-oss-20b` during that recording. There is no narration on this cut.
Gemini Flash is not in the recording. Upload copy is in
[artifacts/YOUTUBE.md](artifacts/YOUTUBE.md). No upload has been performed.

Ready-to-use files are in [artifacts](artifacts/): the MP4, SRT captions, poster,
and extension ZIP. Run `npm run video:package` after rendering to normalize speech
and package these files with hashes. [YouTube copy](artifacts/YOUTUBE.md) includes
a draft title, description, and chapter markers. The
[handoff report](docs/HANDOFF.md) records verification and its limits.

Private software. Copyright 2026 Jyothish CHANDRASENAN. All Rights Reserved.
