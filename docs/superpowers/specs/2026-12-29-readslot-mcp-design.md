# ReadSlot MCP research notebook

Date: 29 December 2026  
Status: approved by the owner on 29 December 2026  
Product: ReadSlot `0.1.2` on `main`

## Intent

ReadSlot already has Ask your library: a local reading agent that looks up saved pages with three read-only tools. The next course assignment asks for an MCP server the owner writes, connected to that agent, with three kinds of tools, one prompt that uses all of them, Prefab UI, a permission or approval gate, next-step errors, and contract tests that run without a model.

The owner wants this to stay a ReadSlot reading task, keep Ask your library, run a local Python MCP server, and show the Prefab dashboard inside the Chrome side panel.

## Why this shape

Chrome keeps the reading library, session keys, owner approval, and the Session 3 agent loop. Python owns work Chrome should not do: public internet fetches, a real file on disk, and Prefab dashboard authoring. That split adds a local helper process. It does not move provider keys into Python, and it does not rewrite the reading agent.

## Goals

- Write a Python FastMCP server with at least one internet tool, one local-file CRUD tool, and one Prefab UI tool.
- Connect that server to Ask your library. The same Groq, Gemini Flash, and local Ollama loop may call the existing reading tools and the MCP tools.
- Use one pasteable prompt that makes the agent search, fetch, call a public API, save a research brief, and show a Prefab dashboard in the side panel.
- Mix saved research and the reading queue on that dashboard.
- Keep IndexedDB as the reading library. Keep the research notebook in a separate JSON file.
- Refuse mutating file tools for a read-only caller, and ask the owner before a write on the happy path.
- Make every tool error say what failed, that nothing changed when that is true, and what to do next.
- Add contract tests that run without an LLM. Keep the current lint, typecheck, unit, build, and Chrome journey gates green.
- Produce a 60-second Phonon demo that recaps Session 3, runs the prompt, shows the dashboard, and shows one failure.
- File a GitHub issue before implementation, after this design is approved.

## Non-goals

- Course ticketing theme, or a second Ask flow.
- Native messaging, or Chrome auto-starting Python.
- Copying research briefs into IndexedDB or backup export.
- Paid search APIs, extra public APIs, or live MCP eval in CI.
- Showing every failure kind in the 60-second film.
- Accounts, telemetry, sync, cloud MCP, YouTube upload.
- Choosing a release number or creating a tag. Next version remains the owner-chosen patch `0.1.3`.

## Anti-goals

- Sending Groq or Gemini keys, `.env.local`, or the full library to the Python server.
- Letting the agent save pages, approve summaries, or create follow-ups.
- Treating a Prefab JSON dump, or a ReadSlot React lookalike, as the Prefab UI.
- Letting the model invent a URL, a file write, or dashboard facts.
- Binding the MCP server to any address other than `127.0.0.1`.

## Constraints

- Chrome Manifest V3 cannot spawn Python. The owner starts the MCP server.
- Prefab is a Python UI library. FastMCP turns a `PrefabApp` into MCP Apps `structuredContent`. Chrome is not Claude Desktop, so the side panel must host Prefab’s packaged renderer.
- MV3 CSP is `script-src 'self'`. Prefab scripts cannot load from a CDN. `srcdoc` iframes inherit that CSP, so the renderer is a packaged extension page.
- Local Ollama already uses optional host permission `http://127.0.0.1/*`. MCP reuses that grant.
- Provider keys stay in Chrome `storage.session`. Ollama needs no key.
- Current agent loop is 6 steps, one tool per turn, in `src/ai/agent.ts`. Gemini agent turns currently cap output at 800 tokens.
- Product docs currently say no local helper process. This design changes that.
- `.local/` is gitignored. The research file lives there.
- Use only synthetic or public reading data in tests and captures. Never print, commit, or export keys.

## Approaches considered

### 1. Split: Chrome host, Python MCP server (picked)

The owner starts FastMCP on localhost HTTP. The side panel is the MCP client and Prefab host. Reading tools stay in TypeScript. Python owns internet, the JSON notebook, and the Prefab app.

Trade-off: two runtimes, and the owner must start the server. Keys stay in Chrome. Session 3 stays intact.

### 2. Native messaging launches Python

Chrome could start the helper. Trade-off: OS host install, harder debug, and Prefab still needs a renderer in the panel. Rejected for this slice.

### 3. Move the agent loop into Python

The panel would become chat plus dashboard. Trade-off: rewrite Ask your library, duplicate or drift the three reading tools, and pass provider keys into Python. Rejected.

### 4. Separate local web app for Prefab

Prefab would be easier to host. Trade-off: the assignment UI would leave the Chrome plugin the owner asked to keep. Rejected.

The owner approved approach 1 on 29 December 2026 and allowed a larger re-architecture if needed. The split is the re-architecture: a new local process and trust boundary, not a new product.

## Owner decisions

- Theme: reading task in ReadSlot.
- Agent surface: Ask your library.
- Local Python MCP server: allowed.
- Prefab UI: inside the Chrome side panel.
- Server language: Python.
- Internet: search, fetch a public page, and a public API.
- Dashboard: mix saved research and the reading queue.
- Models: same Groq / Gemini / Ollama loop, including local Ollama.
- Demo video: yes, 60 seconds, Phonon, recap Session 3 first.
- Delivery: file a GitHub issue before implementation.
- Release: patch `0.1.3` remains owner-chosen; no tag until the owner says so.

## Calls made for the owner

These were left open. They are builder or planner calls unless the owner overrides them.

- Demo prompt, below.
- Three internet tools, not one combined tool: `search_web`, `fetch_page`, `get_wikipedia_summary`.
- One CRUD tool: `research_notes`, with `create` / `read` / `update` / `delete` / `list`.
- One Prefab tool: `show_research_dashboard`.
- JSON notebook, not Markdown.
- Notebook path: `.local/readslot-mcp/research-briefs.json`, sandboxed to `.local/readslot-mcp/`.
- MCP URL: `http://127.0.0.1:8765/mcp`. Bind `127.0.0.1` only.
- Permission: both read-only refusal and per-write approval.
- Agent still cannot save pages, approve summaries, or create follow-ups.
- Step cap: 12. Gemini agent `maxOutputTokens`: 2500, matching Groq and Ollama.
- Video failure: read-only write refusal. Other failures still return next-step errors.
- Tests: Python contract tests as the MCP source of truth, plus TypeScript adapter tests. Minimum assignment floor is three no-LLM tests; ship six Python contracts.
- Prefab host: package the official renderer as a sandboxed extension page. Do not iframe a CDN or a live `prefab serve` port.
- Queue snapshot: the panel sends a read-only list of queued titles, minutes, and next-read identity into the dashboard tool. Python never opens IndexedDB.

## Demo prompt

> Look up retrieval-augmented generation on the web, fetch one public page, get the Wikipedia summary, save a research brief, and show a dashboard that mixes that brief with my queued pages and next read.

Ask your library refuses a final answer until `search_web`, `fetch_page`, `get_wikipedia_summary`, `research_notes`, and `show_research_dashboard` have actually run when the question asks for those actions. If the question also asks for pages, minutes, or next read, the existing reading-tool gate still applies. Tools are not pre-run. Results are live.

## Runtime flow

1. Owner starts the Python MCP server on this computer.
2. Owner enables local MCP access in Settings, same pattern as Ollama, granting `http://127.0.0.1/*` if needed.
3. Owner pastes the demo prompt in Ask your library and clicks Ask.
4. The panel initializes MCP, lists tools, and adds discovered MCP schemas to the agent prompt. Reading tools stay listed as today.
5. The loop calls reading tools in-process and MCP tools over localhost. Each call appears as a chip.
6. A `research_notes` write pauses for owner approval, unless read-only mode is on, in which case the write is refused with a next-step error.
7. `show_research_dashboard` returns a Prefab app plus a short text summary for the model. The panel renders the Prefab UI. The model’s final answer stays plain sentences.
8. If the server is down, the panel tells the owner to start it, and the model is told not to invent internet facts, file contents, or a dashboard.

## Components

### Chrome side panel

- Settings: Enable local MCP, read-only research mode, start instructions.
- Ask your library: existing question box, model selector, chips, Suggested read.
- Approval card when a write is pending: tool, action, key, and Approve / Refuse.
- Prefab host: sandboxed iframe of the packaged renderer. The iframe has no `chrome.*` access, no keys, and no IndexedDB.
- MCP client in `src/ai/`: `initialize`, `tools/list`, `tools/call` over HTTP. Allow a call only if the name is a reading tool or a discovered MCP tool.

### Python MCP server

New folder `mcp-server/`, runnable on its own:

- FastMCP app with the five tools.
- File sandbox, atomic JSON writes, schema validation.
- HTTPS allowlist and SSRF checks for internet tools.
- Prefab `show_research_dashboard` returning `ToolResult` with text summary and Prefab `structuredContent`.
- CORS / origin allow for `chrome-extension://`.
- Read-only mode from server start flag or from a caller header the panel sets. The panel is the authority for the current Ask session.

Python layout, dependencies, and exact FastMCP transport are left to the builder, with these bounds: pin `prefab-ui` and FastMCP, use a lockfile, and keep contract tests runnable without Chrome or a model.

### Reading library

Unchanged store. Dashboard input is a snapshot: queued titles, topics, estimated minutes, and the current next read if the reading tools already returned one. The snapshot is not a write path.

## Tool contracts

Each tool has a name, description, JSON schema, and helpful error.

| Tool                      | Kind      | Mutates                       | Notes                                          |
| ------------------------- | --------- | ----------------------------- | ---------------------------------------------- |
| `search_web`              | internet  | no                            | Public search. Returns titles, URLs, snippets. |
| `fetch_page`              | internet  | no                            | HTTPS GET of one public URL. Bounded text.     |
| `get_wikipedia_summary`   | internet  | no                            | Wikipedia REST summary API.                    |
| `research_notes`          | file CRUD | yes, except `read` and `list` | JSON notebook.                                 |
| `show_research_dashboard` | Prefab UI | no                            | Mixes notebook and queue snapshot.             |

Internet rules:

- HTTPS only.
- Allowlist public hosts needed for search, the fetched page, and Wikipedia. Builder picks the search source; DuckDuckGo or another free public search is acceptable if it needs no paid key.
- Block `file:`, `chrome:`, localhost, link-local, private IPs, and redirects onto those targets.
- Bound time and response size. Treat fetched text as untrusted.

File rules:

- Resolve real paths. Reject `..`, absolute paths outside the sandbox, and symlink escapes.
- Deny `.env*`, keys, Chrome profile data, and the rest of the repo.
- Cap file size. Failed writes leave prior bytes intact.
- Record `key`, `title`, `summary`, `sources`, `updatedAt`.

Prefab dashboard, one column, narrow panel:

- Metrics: queued count, queued minutes, saved brief count.
- Next read: title and minutes when known.
- Queue table: title, minutes, due. About five rows.
- Saved research: brief title, summary, sources.
- Optional short bar chart of queued minutes by topic.

The model sees a text summary. The owner sees Prefab.

## Permission

Two controls, both required:

1. **Read-only caller.** Settings switch: research writes off. `create`, `update`, and `delete` are refused. File bytes stay the same. Error example: `research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry.`
2. **Approval.** When writes are allowed, Ask your library pauses on a mutating call and shows Approve / Refuse. Refuse leaves the file unchanged and tells the model the owner refused. Approve runs that one write.

Read tools, internet tools, and the dashboard still run in read-only mode.

The agent still cannot save a page, approve a summary, or create a follow-up.

## Errors

Every failure returns text the model can act on. Nothing secret in the message.

| Failure                      | Next step in the message                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| MCP server down              | Ask the owner to start the local Python MCP server, then retry. Do not invent facts. |
| Local MCP access not granted | Ask the owner to enable local MCP in Settings.                                       |
| No network / search fail     | Retry later or use a different public query. Do not invent results.                  |
| Fetch or Wikipedia fail      | Try another public HTTPS URL from the search results.                                |
| Missing notebook             | Call `research_notes` with `create`, then retry.                                     |
| Read-only write              | Ask the owner to turn off read-only research, then retry.                            |
| Owner refused write          | Stop writing. Continue with read tools or answer from what is already saved.         |
| Prefab renderer missing      | Tell the owner the dashboard could not be shown. Keep the text summary.              |

The 60-second film shows the read-only write refusal. The other failures are implemented and covered by tests or a live check.

## Tests

Keep `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`.

Add Python contract tests, no LLM, no live network:

1. `tools/list` returns the internet tools, `research_notes`, and `show_research_dashboard`, each with a schema.
2. Read-only `research_notes` write is refused, file unchanged, error names the next step.
3. Read of a missing notebook returns a next-step error.
4. CRUD roundtrip on a temp JSON file.
5. Internet tool against a local fixture; 404 or timeout returns a next-step error.
6. `show_research_dashboard` returns a Prefab payload that includes fixture brief and queue fields.

Add TypeScript tests for the MCP adapter: parse tool results, pass read-only mode, show next-step errors, refuse model text as a URL.

E2E stays the current Chrome journey. Optional: Ask with the MCP server down shows the start-server error before a model call. Live internet, live models, and Prefab pixels stay in the demo.

Wire Python tests into `npm run check` and CI.

## Demo and docs

- Recut the 60-second film: recap Session 3, paste the prompt, show the five MCP chips, show Prefab in the side panel, show the read-only refusal.
- Update README, architecture, product, development, and delivery docs: local helper, start command, MCP permission, notebook path.
- Refresh the unpacked folder in place. Do not uninstall. Keep the local library.
- Package hashes as today. No YouTube upload.

## Delivery

After the owner approves this design:

1. File the GitHub issue, Do now / Defer / Won't do, Todo then In Progress.
2. Write the implementation plan.
3. Implement on a branch, PR with `Refs #N` and `Fixes #N`.
4. Move the card to Done only after merge and green default-branch CI.

## Left to the builder

- Exact Python package pins, FastMCP HTTP details, and search provider, within the allowlist and no-paid-key rule.
- Chip labels for the new tools, short and readable like Pages / Next read / Total time.
- Prefab component choices, as long as the official renderer paints the mixed dashboard.
- Sandboxed iframe wiring, as long as Prefab has no extension privileges.
- How the queue snapshot is passed into `show_research_dashboard`, as long as Python never opens IndexedDB.
