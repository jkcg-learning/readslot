# ReadSlot 0.1.2 handoff

## Deliverables

- `.output/chrome-mv3`: ready-to-load local extension directory after `npm run build`.
- `artifacts/readslot-0.1.2-chrome.zip`: loadable unpacked Chrome package after extraction, when that ZIP is present.
- Ask your library stays on saved pages and does not call MCP.
- Find pages is a separate box. It stays off until **Enable local MCP** is on and the local Python helper is running.
- Optional helper start command from the repository root: `mcp-server/.venv/bin/python -m readslot_mcp.server`.
- Optional `--read-only` refuses notebook writes for that process. A write header cannot turn writes back on.

```text
entrypoints/           Chrome side panel, background worker, Prefab renderer
src/domain/            Validated local records, queue/review/backup rules
src/storage/           Transactional IndexedDB
src/browser/           Explicit capture and reminders
src/ai/                Optional Groq, Gemini Flash, Ollama, and MCP client
src/ui/                Now, Library, detail, Settings, Find pages
mcp-server/            Local Python MCP helper, notebook, Prefab authoring
tests/                 Unit boundaries, MCP contracts, real browser journey
docs/                  Product, architecture, decisions, licensing
```

## Product in this version

ReadSlot 0.1.2 is a private Chrome side-panel library. Save, queue, notes, and Ask your library run in Chrome with no helper process. Ask your library uses `list_saved_pages`, `choose_next_read`, and `sum_reading_minutes`.

Find pages searches a topic, fetches one public page, looks up Open Library, saves a research brief, and shows a Prefab dashboard. Chip labels are Search, Fetch page, Open Library, Notes, and Dashboard. Recommendation cards come from tool-backed HTTPS URLs. **Add to library** is an owner click that saves a link-only item and does not open the page.

Settings **Optional local MCP** holds **Enable local MCP**, **Disable local MCP**, and **Read-only research**. After enable, research writes wait for Approve / Refuse unless read-only is on. Provider keys stay in Chrome session storage and are not sent to Python.

The packaged 60-second film recaps Session 3 Ask your library, then shows one live local Ollama Find pages run: the typed topic, Search, Fetch page, Open Library, Notes, and Dashboard, the notebook approval card, recommendation cards, Add to library, Prefab, and the read-only write refusal. This handoff does not choose a new release number and does not create a tag. See `docs/RELEASE.md`.

## Verification from this handoff

| Check               | Result                                                                   |
| ------------------- | ------------------------------------------------------------------------ |
| `npm run lint`      | ESLint reported no issues. Prettier reported all matched files in style. |
| `npm run typecheck` | Strict TypeScript and WXT type generation passed.                        |
| `npm test`          | 104 unit tests passed.                                                   |
| `npm run test:mcp`  | 56 MCP contract tests passed.                                            |
| `npm run build`     | Production unpacked extension built.                                     |
| `npm run test:e2e`  | Unpacked-extension journey passed.                                       |

Live Groq Find pages was not completed because Groq quota was reached. The packaged film used local Ollama `llama3.2` with the started MCP helper. Gemini Flash was not used for this recapture. Native Chrome consent dialogs are not automated.

## Privacy, cost, and limits

The installed app needs no hosted service, account, Docker, or cloud database. Save, queue, and notes stay in the current Chrome profile. Find pages uses the local helper on `127.0.0.1` only after the owner enables MCP. Groq and Gemini keys last for the browser session. Ollama needs no key. No paid service is required.

The helper never opens IndexedDB and never receives provider keys. Fetch blocks non-public HTTPS targets, including CGNAT `100.64.0.0/10`. Unknown research modes fail closed to read-only. Notebook write errors on a missing file say nothing was written.

Local storage and import share a 20 MB bound. Export before removing the extension or profile.

## Next increments

Verify the owner's live Groq and Gemini providers. Listening to the packaged narration remains useful before upload. Do not mark issue #15 Done until merge and green default-branch CI. Production releases and legal review stay human-owned. The next release bump stays with the owner in `docs/RELEASE.md`.
