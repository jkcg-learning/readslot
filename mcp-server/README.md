# ReadSlot local MCP server

This folder is the local Python helper for Find pages. Ask your library stays
on saved pages and does not call this process. Chrome keeps the reading
library, session keys, and approval UI. This process owns public internet
tools, including Open Library search, the JSON research notebook, and Prefab
dashboard authoring.

Tools: `search_web`, `fetch_page`, `search_open_library`, `research_notes`,
and `show_research_dashboard`. The Prefab dashboard shows queued count, queued
minutes, recommended count, next read, queue table, and recommended titles.

## Setup

From the repository root:

```bash
npm run setup:mcp
```

That creates `mcp-server/.venv` and installs from `mcp-server/requirements.lock`,
which pins FastMCP, Prefab UI, pytest, and their transitive packages.

## Start

From the repository root, after setup:

```bash
mcp-server/.venv/bin/python -m readslot_mcp.server
```

`python3 -m readslot_mcp.server` works only after `readslot_mcp` is on that
interpreter's path. After `npm run setup:mcp`, the package lives in
`mcp-server/.venv`, not in system `python3`.

The server listens on `http://127.0.0.1:8765/mcp` and binds `127.0.0.1` only.
Chrome extension pages may call that origin.

Refuse notebook writes for the life of the process:

```bash
mcp-server/.venv/bin/python -m readslot_mcp.server --read-only
```

`--read-only` is sticky. A write header cannot turn writes back on. A readonly
header can still refuse writes when the server started writable.

## Notebook

Saved briefs live in `.local/readslot-mcp/research-briefs.json` at the
repository root. Tests override that sandbox with `READSLOT_MCP_ROOT`.

## Tests

```bash
npm run test:mcp
```
