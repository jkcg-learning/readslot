# ReadSlot architecture

## Confirmed foundation

Build one Chrome Manifest V3 application using WXT, React, TypeScript, IndexedDB,
and browser-native reminders. Optional Groq, Gemini Flash, or local Ollama runs only on explicit
user action. Groq and Gemini use the owner's session-only keys. Ollama needs no
key and stays on this computer. Save, queue, and notes need no helper process.
Ask your library stays on saved pages and does not call MCP. Optional Find
pages research uses a local Python MCP helper on `127.0.0.1`. There is no
hosted backend, account, telemetry, or sync service.
The owner approved the stack, single-application layout, and private licensing,
then requested Fast Mode. The owner subsequently authorized a new private
ReadSlot repository. Use this project folder as its Git root so the unrelated
parent workspace is excluded; do not create Git roots inside application modules.

```mermaid
flowchart LR
  Page[Explicitly saved webpage] -->|plain text capture| Panel[Chrome side panel]
  Panel --> Domain[Reading and review rules]
  Domain --> DB[(Local IndexedDB)]
  Panel -->|explicit AI request| Groq[Groq API]
  Panel -->|explicit AI request| Gemini[Gemini Flash API]
  Panel -->|explicit AI request| Ollama[Local Ollama]
  Panel -->|Enable local MCP| MCP[Local Python MCP helper]
  Session[Session-only user keys] --> Panel
  Worker[Chrome background worker] --> DB
  Worker --> Alarms[Alarms and notifications]
  Panel --> Backup[Local JSON backup]
  MCP --> Notebook[.local/readslot-mcp/research-briefs.json]
```

## Modules and dependency direction

- `src/domain/` defines persisted records, validation, queue selection, review
  decisions, backup merge rules, reminder candidates, and the three local
  reading tools. It has no Chrome or UI dependency and receives time explicitly
  where results depend on it.
- `src/storage/` implements local transactions and validated backup operations.
  Reads/writes go through the domain schemas. Use atomic read-modify-write
  operations to avoid overwriting changes from another open extension page.
- `src/browser/` captures a user-authorized page and schedules Chrome reminders.
  Page capture extracts bounded plain text; the page never gets library or key
  access. A side-panel click after navigation may need site permission.
- `src/ai/` streams from fixed Groq and Gemini HTTPS endpoints, or from local
  Ollama at `http://127.0.0.1:11434`, in the trusted extension UI. Source kind
  and partial-input status are explicit. Validate every completed reply against
  the insights schema, retry once with the validation error, and never let
  generation approve a summary or schedule tasks.
  Ask your library calls the same providers in a loop of at most 12 turns.
  Gemini agent turns cap `maxOutputTokens` at 2500. Each later query includes
  the earlier question, model reply, tool name, and tool result. Reading tools
  `list_saved_pages`, `choose_next_read`, and `sum_reading_minutes` run locally
  against the library and cannot change saved pages. Chip labels stay **Pages**,
  **Next read**, and **Total time**. Ask your library does not discover or call
  MCP tools.
  Find pages is a separate box below Ask. It stays off until **Enable local
  MCP** is on. **Disable local MCP** turns Find pages off again. When it runs, the panel discovers tools from
  `http://127.0.0.1:8765/mcp` and may call `search_web`, `fetch_page`,
  `search_open_library`, `research_notes`, and `show_research_dashboard`.
  Those chips read **Search**, **Fetch page**, **Open Library**, **Notes**, and
  **Dashboard**. The Find pages instruction is
  `Find three pages to read about TOPIC. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.`
  The loop refuses a final answer until those five MCP tools have been called.
  A failed Open Library call still counts as called. A read-only or
  owner-refused notebook write also counts as called.
  Recommendation cards come from tool-backed HTTPS URLs. **Add to library** is
  an owner click and saves a link-only item with empty source text. It does
  not open the page. The Prefab dashboard shows queued count, queued minutes,
  recommended count, next read, queue table, and recommended titles. It does
  not list saved briefs. The model sees a text summary. After enable, research
  writes are allowed unless **Read-only research** is on. Writes wait for
  Approve / Refuse.
  If the Ask question asks to list pages, for a minute total, or for the next
  read, a final answer waits until those tools have run.
  After a next-read result, the panel can open the matched saved URL in a new
  tab. The model text is not used as a URL.
- `mcp-server/` is the local Python FastMCP helper. The owner starts it from
  the repository root with `mcp-server/.venv/bin/python -m readslot_mcp.server`.
  Optional `--read-only` refuses notebook writes for that process. It binds
  `127.0.0.1` only, writes `.local/readslot-mcp/research-briefs.json`, and
  never opens IndexedDB or receives provider keys.
- `src/ui/` binds the above modules to narrow-panel Now, Library, item detail,
  and Settings views. Now holds Ask your library and the Find pages box below
  it. Keep unsaved input visible after failed persistence.
- `entrypoints/` contains the side panel, background worker, and packaged
  Prefab renderer page. The worker reads local reminders and records delivery
  markers; it does not call AI or MCP.
- `marketing/video/` owns its own dependencies and reads local captures and
  supplied voice assets. Its code is excluded from the extension bundle.

Dependency direction: entrypoints/UI → adapters → domain. Browser content has
no access to the repository, arbitrary cross-origin fetch, or credential storage.

## Data contracts

Use a versioned local library containing:

- Reading items: local UUID, HTTP(S) URL, title, source text/kind, estimated
  minutes, topics, due/reminder instants, queued/reading/read/archived state,
  notes, and created/updated/read timestamps.
- Summary revisions: local UUID, item relationship, original generated text,
  edited text, draft/approved/rejected decision, source kind, generation model,
  and decision time. A new draft never replaces the last approved revision.
- Follow-ups: local UUID, item relationship, reread/action/progress type, title,
  due/reminder instant, and completion time.

The IndexedDB snapshot is updated within a readwrite transaction; browser
transactions serialize concurrent mutations. Schema-validated exports contain
the complete local library and format version, never credentials. Imports are
size-limited and validated before writes. Merge IDs and retain conflicting
content with new IDs; do not silently replace local notes or revisions.

Enforce the same 20 MB UTF-8 limit before committing a local snapshot and when
importing a backup. Export compact JSON so every saved snapshot can be restored.
An over-limit write aborts without changing previously saved data. The single
snapshot is a bounded v0.1 shortcut; split per-item stores if write latency grows.

## Permission and secret boundaries

Use `sidePanel`, `tabs`, `scripting`, `storage`, `alarms`, and `notifications`.
The `tabs` permission supplies active-page URL/title metadata even without an
`activeTab` gesture. Observe active-tab changes while the panel is mounted;
hold the target in memory without persisting browsing history. Save requests
only that site's optional HTTP(S) host pattern before its first `await`, keeping
Chrome's user gesture. Chrome host patterns cover the requested scheme/hostname
across ports. Recheck the active tab and exact URL after consent; reject page
changes instead of saving another article. Denial saves nothing. An authorized
site that blocks extraction can still be saved as a link.

Groq and Gemini optional host permissions are granted separately when the owner
configures each provider. Local Ollama and MCP both request `http://127.0.0.1/*`
when the owner enables them. Do not request identity, browsing-history, cookies,
or storage-sync access.

Accept a page-capture request only from the extension UI and validate tab IDs,
URLs, and message shape. Inject a packaged extraction function into the clicked
tab. Avoid input/textarea/form values; store extracted text, never live HTML.
Do not expose an externally-connectable message bridge.

Store owner-entered Groq and Gemini keys only in trusted `storage.session`; never
in IndexedDB, local settings, logs, screenshots, exports, compiled config, or
the Python MCP helper.
Re-enter it after restart/reload. AI requests send only the reviewed source text
needed for the explicit action. Closing the panel may cancel generation. A
timeout, invalid response, absent key, or quota error preserves local work.

All summaries, captured titles, notes, and URLs are untrusted data. Render text
through React, allow only HTTP(S) navigation, and do not execute captured HTML.
AI output cannot produce side effects until the owner confirms the proposal.

## Reminder semantics

Keep due dates separate from reminder times. Persist reminder records locally,
recreate alarms when the worker starts, and reconcile after sleep. Only remind
for unread items or open follow-ups; avoid notifying for read/archived items.
Delivery markers include entity ID and scheduled instant so restart does not
repeat an already delivered reminder. Batch catch-up into one notification.
Chrome/OS settings and sleep can delay delivery; the due list remains available.

## Failure and recovery

Local writes either commit or leave the prior library intact. Surface quota and
storage failures. Keep a versioned JSON backup flow and show the last export.
Data is tied to this Chrome profile and extension installation. Original pages
may require internet even though saved text and notes are available offline.
No AI call is automatically queued for reconnection. If local MCP is enabled
and the Python helper is stopped, Find pages says
`Start the local Python MCP server, then ask again.` and does not invent
internet facts, notebook contents, or a dashboard. Ask your library still
answers from saved pages.

## Cost and environment

Local development and the installed extension use this machine. Save, queue,
and notes need no helper. Find pages needs the local Python process the owner
starts. No recurring hosting, database service, container, or cloud resource is
required or created.
Optional inference uses the owner's Groq account; use Free and pause on quota
failure. Voice generation must use supplied access and stay within approved cost.
The voice clone was identified in Downloads as a `.safetensors` file. Seven
narration clips were generated locally with ptts 0.8.5 and public Phonon 31m.
The clone and model weights stay outside version control. The finished export
will include the spoken narration, not the reusable voice embedding.

## Verification targets

Run lint, typecheck, deterministic unit tests, Python MCP contract tests,
production build, and a real unpacked-extension browser journey. Cover
deadline/time ordering, review history, offline persistence, backup
validation/conflicts, no unsolicited AI calls, and safe capture. Record real
Chrome-compatible footage with synthetic demo data. Mocked-provider tests are
not evidence of live Groq or voice-provider success.
