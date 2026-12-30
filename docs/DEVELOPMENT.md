# ReadSlot development

Work in this project folder. Node 22.18+ and npm are required. Python 3.12+ is
required for the local MCP helper and its contract tests. The installed
extension needs Chrome 116+.

## Setup

```bash
npm ci
npm run setup:mcp
npm run build
PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npx playwright install chromium
```

`npm run setup:mcp` creates `mcp-server/.venv` when it is missing and installs
from `mcp-server/requirements.lock`, which pins FastMCP, Prefab UI, pytest, and
their transitive packages.
Run it before `npm run test:mcp` or `npm run check`. `npm run test:mcp` then
runs `mcp-server/.venv/bin/python -m pytest mcp-server/tests`. Later pytest
commands use that same venv interpreter.

Save, queue, notes, and Ask your library work in Chrome with no helper. Find
pages needs the Python MCP helper for web search, page fetch, Open Library,
the research notebook, and the Prefab dashboard. After setup, start it from
the repository root:

```bash
mcp-server/.venv/bin/python -m readslot_mcp.server
```

Add `--read-only` to refuse notebook writes for that process. The helper
listens on `http://127.0.0.1:8765/mcp` and binds `127.0.0.1` only. Saved briefs
live in `.local/readslot-mcp/research-briefs.json`. In Settings, **Optional
local MCP** holds **Enable local MCP**, **Disable local MCP**, and **Read-only
research**. Find pages stays off until Enable local MCP is on. Disable local
MCP turns Find pages off again. After enable, writes are allowed unless
read-only is on. Writes wait for Approve / Refuse. Ollama and MCP both use
localhost. Provider keys stay in Chrome session storage and are not sent to
Python.

Load `.output/chrome-mv3` as an unpacked extension. After a rebuild, reload the
same unpacked folder so the extension identity and local library stay intact.

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run test:mcp
npm run build
npm run test:e2e
npm run check
```

The video package is separate:

```bash
npm run video:setup
npm --prefix marketing/video run check
```

## Optional provider keys

The extension reads no build-time key. Enter Groq or Gemini keys in Settings;
they stay in Chrome session storage. Local Ollama needs no key. Enable local
access in Settings, start Ollama with `llama3.2`, and allow the extension origin
with `OLLAMA_ORIGINS=chrome-extension://*`. Enable local MCP separately after
the Python helper is running.

Live baseline only:

```bash
# .env.local is gitignored. Do not commit it or paste keys into docs.
set -a
source .env.local
set +a
npm run eval:baseline
```

`npm test` does not call live providers. Mocked tests are not live model results.

## Common failures

- Playwright cannot find Chromium: install with the project-local
  `PLAYWRIGHT_BROWSERS_PATH` above.
- `npm run test:mcp` cannot find pytest: run `npm run setup:mcp`, then retry.
- Find pages says `Start the local Python MCP server, then ask again.`: start
  `mcp-server/.venv/bin/python -m readslot_mcp.server` from the repository root,
  then ask again.
- Save fails on a new site: approve that site from the Save gesture, then retry.
- AI draft fails immediately: add the selected provider key in Settings for this
  browser session and grant that provider's host permission.
- Eval fails before any request: `.env.local` is missing `GROQ_API_KEY` or
  `GEMINI_API_KEY`.
