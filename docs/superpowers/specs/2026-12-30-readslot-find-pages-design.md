# ReadSlot Find pages

Date: 30 December 2026  
Status: approved by the owner on 30 December 2026  
Product: ReadSlot `0.1.2` on branch `2026-12-29-readslot-mcp`  
Supersedes, for the research surface: `docs/superpowers/specs/2026-12-29-readslot-mcp-design.md`

## Intent

ReadSlot already has Ask your library and a local Python MCP helper. The current research path asks the model to search, fetch, read a Wikipedia summary, save a brief, and show a Prefab dashboard. The owner wants a reading action instead: type any topic, search the internet, see the three best pages to read, and add one to the library by hand.

Wikipedia as a summary chip is the wrong product move. The assignment still needs internet search, page fetch, a public API, local-file CRUD, Prefab UI, a write gate, next-step errors, no-LLM contract tests, and a 60-second film.

## Why this shape

Ask your library stays the Session 3 reading agent: Pages, Next read, Total time. Find pages is a separate box that reuses the same Groq / Gemini Flash / Ollama loop, the same MCP helper, approval, and Prefab host. Chrome still owns the library, keys, and Add to library. Python still owns internet, the JSON notebook, and Prefab authoring.

The owner picked this on 30 December 2026: approach 1, same agent loop, new Find pages surface.

## Goals

- Add a **Find pages** box, separate from Ask your library.
- For a topic, search the web, fetch one public page, call Open Library, and have the model pick the three best pages to read.
- Show those three pages in the side panel, each with **Add to library**.
- Add saves title and URL as a link-only library item. The agent still cannot save pages.
- Keep the JSON research notebook. Find pages may save a brief of the topic and the three URLs after Approve / Refuse.
- Keep read-only refusal on notebook writes only. Add to library stays a direct owner click.
- Replace the Wikipedia tool and chip with Open Library.
- Show a Prefab dashboard that mixes the reading queue, next read, and the latest three recommended pages.
- Keep Ask your library on saved pages only. It does not call MCP tools.
- Keep assignment coverage: search, fetch, public API, file CRUD, Prefab, write gate, next-step errors, contract tests, 60-second film.
- Replace the current 60-second Phonon demo with this flow.
- After this redesign lands, fix deferred minors that still apply.

## Non-goals

- A second reading library, accounts, telemetry, sync, or cloud MCP.
- Native messaging, or Chrome auto-starting Python.
- Paid search APIs or live model eval in CI.
- Capturing article text from Add to library. That stays **Save this page**.
- Letting the model add pages, approve summaries, or create follow-ups.
- YouTube upload.
- Choosing a release number or creating a tag. Next version remains the owner-chosen patch `0.1.3`.
- Committing until the owner asks.

## Anti-goals

- Sending provider keys, `.env.local`, or the full library to Python.
- Treating a Prefab JSON dump, or a React lookalike, as the Prefab UI.
- Letting the model invent a URL, a file write, or dashboard facts.
- Opening a model-written URL. Only a saved library HTTP(S) URL, or an owner click on a recommendation whose URL came from a tool result, may open or be added.
- Binding the MCP server to any address other than `127.0.0.1`.
- Putting Find pages behind Ask your library.

## Constraints

- Chrome Manifest V3 cannot spawn Python. The owner starts the MCP server with `mcp-server/.venv/bin/python -m readslot_mcp.server` from the repo root.
- Find pages stays off until **Enable local MCP** is on and the helper is running.
- Prefab stays the packaged sandboxed renderer. CSP remains `script-src 'self'`.
- Provider keys stay in Chrome session storage. Ollama needs no key.
- Step cap stays 12. Gemini agent `maxOutputTokens` stays 2500.
- MCP URL stays `http://127.0.0.1:8765/mcp`. Bind `127.0.0.1` only.
- Notebook path stays `.local/readslot-mcp/research-briefs.json`.
- `mcp-server/.venv/` is already gitignored.
- Use only synthetic or public reading data in tests and captures. Never print, commit, or export keys.
- Current MCP work is uncommitted on `2026-12-29-readslot-mcp`. This redesign continues on that branch unless the owner asks otherwise.
- Issue #14 is still In Progress. After this design is approved, update #14 or file a follow-up before implementation.

## Approaches considered

### 1. Same agent loop, new Find pages surface (picked)

Find pages reuses Groq / Gemini / Ollama, the 12-step cap, MCP discovery, chips, approval, and Prefab. The model searches, fetches, calls Open Library, and chooses three pages. Assignment coverage stays. A live model can wander, so the film needs a real run.

### 2. Fixed pipeline, one ranking call

The panel always runs search, Open Library, then one model call that returns three URLs. More predictable for the video, less like the current agent. Approval, notebook, and Prefab would need a separate path. Rejected by the owner.

### 3. No model ranking

Show the first three search hits. Rejected by the owner.

## Owner decisions

- Pause deferred minors; redesign first; then fix whatever still applies.
- Replace the Wikipedia summary with topic search and three recommended pages.
- Find pages is a separate box, not Ask your library.
- Each recommendation gets **Add to library**, saving without opening the page.
- Add saves title and URL as a link-only item.
- Keep web search, page fetch, Prefab, and approval. Keep the notebook.
- Read-only and Approve / Refuse guard notebook writes only.
- The model ranks search results and picks the three pages.
- Dashboard shows queued pages, next read, and the latest three recommended pages.
- Find pages uses the same local Python helper.
- Public API: Open Library, returning book title, author, year, and a public URL.
- Ask your library stays saved-pages only. Find pages owns topic search, recommendations, notes, and dashboard.
- Find pages can save a brief after Approve / Refuse.
- Assignment coverage stays.
- Replace the 60-second Phonon film: Session 3 recap, Find pages, three recommendations, Add one, Prefab, one failure.
- Do not commit until the owner asks.
- If Open Library fails, Find pages still finishes from web search results. The Open Library tool must still be called.
- If a run ends with one or two tool-backed pages, show those cards and a note that fewer than three were found. Do not invent pages.

## Calls made for the owner

These were left open. They are builder or planner calls unless the owner overrides them.

- Open Library tool name: `search_open_library`. Chip label: **Open Library**.
- Remove `get_wikipedia_summary` and the **Wikipedia** chip.
- Keep tools: `search_web`, `fetch_page`, `search_open_library`, `research_notes`, `show_research_dashboard`.
- Chip labels: Search, Fetch page, Open Library, Notes, Dashboard. Ask keeps Pages, Next read, Total time.
- Find pages run instruction, below.
- Recommendation cards live in the React panel, not inside Prefab, because Add to library writes IndexedDB and Prefab has no `chrome.*` access.
- A recommendation URL must already have appeared in a `search_web`, `fetch_page`, or `search_open_library` result from that run. Otherwise the card is dropped.
- Latest three recommendations stay in panel session state for the cards and for the dashboard snapshot. They are not copied into the notebook unless the owner approves a brief.
- Dashboard no longer lists saved research briefs. The notebook remains for CRUD, approval, and the read-only failure.
- Video failure stays the read-only notebook write refusal.
- Ask your library no longer discovers or calls MCP tools.
- A read-only `research_notes` refusal counts as that tool having run. The loop does not retry the write. Find pages may still show recommendation cards and Prefab. The film’s one failure is that refusal. This matches the current agent rule that owner Refuse and read-only refusal are completed write attempts.
- After the redesign, deferred minors from the MCP work are fixed only if they still apply. Wikipedia-only items drop. The implementation plan will list the remaining items from the MCP ledger.

## Find pages instruction

Owner types a topic, for example `retrieval-augmented generation`, and clicks **Find pages**.

The panel sends this instruction to the same agent loop:

> Find three pages to read about TOPIC. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.

The loop refuses a final answer until `search_web`, `fetch_page`, `search_open_library`, `research_notes`, and `show_research_dashboard` have actually been called. A failed Open Library call still counts as called, and the model continues from web search results. A read-only or owner-refused notebook write also counts as called. Tools are not pre-run. Results are live.

The model’s closing text is not the recommendation UI. The panel builds the three cards from validated tool-backed URLs.

## Runtime flow

1. Owner starts the Python MCP server.
2. Owner enables local MCP in Settings.
3. Owner types a topic in Find pages and clicks **Find pages**.
4. The panel initializes MCP, lists tools, and runs the agent loop with MCP tools only. Reading tools stay on Ask your library.
5. Each MCP call appears as a chip.
6. A `research_notes` write pauses for Approve / Refuse, unless read-only mode is on, in which case the write is refused with the existing next-step error.
7. The panel shows three recommendation cards. **Add to library** writes a link-only item. If that URL is already saved, keep the existing item.
8. `show_research_dashboard` returns Prefab plus a text summary. The dashboard snapshot includes queued titles, minutes, due, next read, and the three recommendations when known.
9. If the server is down, Find pages tells the owner to start it and does not invent pages.

## Components

### Chrome side panel

- Settings: Enable local MCP, read-only research, start instructions. Unchanged except Wikipedia copy.
- Ask your library: saved pages only. No MCP discovery, no research chips, no Prefab.
- Find pages: topic field, Find pages button, model selector shared with Ask, chips, approval card, three recommendation cards, Add to library, Prefab host.
- Recommendation card: title, host, short reason, Add to library.
- Add to library: owner click only. Persist through the existing library store as a link-only capture: title, URL, empty source text.
- MCP client stays in `src/ai/`. Find pages may call a tool only if it is a discovered MCP tool.

### Python MCP server

- Replace `get_wikipedia_summary` with `search_open_library`.
- `search_open_library(query: str)` calls `https://openlibrary.org/search.json` with no API key. Return up to five hits: title, author, year, public HTTPS URL.
- Allowlist adds `openlibrary.org`. Wikipedia host can leave the allowlist.
- Keep search, fetch, SSRF checks, notebook CRUD, read-only gate, Prefab dashboard, localhost bind.
- Dashboard input adds the latest three recommendations: title, URL, reason. Python never opens IndexedDB.

### Reading library

Unchanged store. Link-only items already exist when capture misses article text. Add to library uses that path. Queue and next read stay deadline-led.

## Tool contracts

| Tool                      | Kind      | Mutates                       | Notes                                            |
| ------------------------- | --------- | ----------------------------- | ------------------------------------------------ |
| `search_web`              | internet  | no                            | Public search. Returns titles, URLs, snippets.   |
| `fetch_page`              | internet  | no                            | HTTPS GET of one public URL. Bounded text.       |
| `search_open_library`     | internet  | no                            | Open Library search. Title, author, year, URL.   |
| `research_notes`          | file CRUD | yes, except `read` and `list` | JSON notebook.                                   |
| `show_research_dashboard` | Prefab UI | no                            | Mixes queue snapshot and latest recommendations. |

Internet rules stay: HTTPS only, public hosts, SSRF blocks, bounded time and body, untrusted fetched text.

Open Library errors tell the model to retry with a shorter topic or continue from web search results. Do not invent books.

File rules stay as in the MCP design.

Prefab dashboard, one column, narrow panel:

- Metrics: queued count, queued minutes, recommended count.
- Next read: title and minutes when known.
- Queue table: title, minutes, due. About five rows. Due labels stay `Due today` / `Due Dec 31` / `—`.
- Recommended pages: the latest three titles.
- Optional short bar chart of queued minutes by topic.

The model sees a text summary. The owner sees Prefab. Add to library is not inside Prefab.

## Permission

1. **Read-only caller.** Notebook `create`, `update`, and `delete` are refused. File bytes stay the same. Existing error text stays.
2. **Approval.** When writes are allowed, Find pages pauses on a mutating notebook call and shows Approve / Refuse.

Search, fetch, Open Library, dashboard, and Add to library still run in read-only mode.

The agent still cannot save a page, approve a summary, or create a follow-up. Add to library is an owner click, not a model tool.

## Errors

Every failure returns text the model can act on.

| Failure                      | Next step in the message                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| MCP server down              | Ask the owner to start the local Python MCP server, then retry. Do not invent facts.              |
| Local MCP access not granted | Ask the owner to enable local MCP in Settings.                                                    |
| Search fail                  | Retry later or use a different public query. Do not invent results.                               |
| Fetch fail                   | Try another public HTTPS URL from the search results.                                             |
| Open Library fail            | Continue from the web search results. Do not invent books.                                        |
| Missing notebook             | Call `research_notes` with `create`, then retry.                                                  |
| Read-only write              | Ask the owner to turn off read-only research, then retry.                                         |
| Owner refused write          | Stop writing. Continue with read tools or answer from what is already saved.                      |
| Fewer than three valid URLs  | Show the tool-backed pages that exist. Say that fewer than three were found. Do not invent pages. |
| Prefab renderer missing      | Tell the owner the dashboard could not be shown. Keep the text summary.                           |

Find pages panel copy when MCP is enabled and the server is down stays: `Start the local Python MCP server, then ask again.`

## Tests

Keep `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:mcp`, `npm run build`, and `npm run test:e2e`.

Python contract tests, no LLM, no live network:

1. `tools/list` returns `search_web`, `fetch_page`, `search_open_library`, `research_notes`, and `show_research_dashboard`, each with a schema. `get_wikipedia_summary` is absent.
2. Read-only `research_notes` write is refused, file unchanged, error names the next step.
3. Read of a missing notebook returns a next-step error.
4. CRUD roundtrip on a temp JSON file.
5. Open Library tool against a local fixture; 404 or timeout returns a next-step error.
6. `show_research_dashboard` returns a Prefab payload that includes queue fields and recommendation titles.

TypeScript tests:

- Ask your library does not call MCP tools.
- Find pages refuses a recommendation URL that did not appear in tool results.
- Add to library writes a link-only item and does not treat model text as a URL.
- MCP adapter still parses tool results, passes read-only mode, and shows next-step errors.

E2E stays the current Chrome journey. Live internet, live models, and Prefab pixels stay in the demo.

## Demo and docs

Replace the 60-second film:

- Recap Session 3 Ask your library.
- Type a topic in Find pages.
- Show Search, Fetch page, Open Library, Notes, and Dashboard chips.
- Show three recommendation cards and Add one to the library.
- Show Prefab in the side panel.
- Show the read-only write refusal.

Update README, architecture, product, development, delivery, demo, and YouTube copy. Refresh the unpacked folder in place. Do not uninstall. Keep the local library. Package hashes as today. No YouTube upload.

## Delivery

After the owner approves this design:

1. Update issue #14 or file a follow-up. Do now / Defer / Won't do. Todo then In Progress.
2. Write the implementation plan.
3. Implement on `2026-12-29-readslot-mcp`. Do not commit until the owner asks.
4. After the redesign, fix deferred minors that still apply.
5. Move the card to Done only after merge and green default-branch CI.

## Left to the builder

- Exact Open Library query parameters and which public URL to keep when a hit has several.
- How the panel extracts three tool-backed URLs from the run, as long as invented URLs cannot appear.
- Prefab component choices, as long as the official renderer paints queue, next read, and recommendations.
- Shared model selector placement, as long as Find pages and Ask can both choose Groq, Gemini Flash, or Ollama.
- Whether the last three recommendations persist across a panel reload. Default: session only.
