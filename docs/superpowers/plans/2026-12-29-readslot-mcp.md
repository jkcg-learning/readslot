# ReadSlot MCP research notebook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect Ask your library to a local Python MCP server that can search the web, fetch a page, read Wikipedia, keep a JSON research notebook, and show a Prefab dashboard in the Chrome side panel.

**Architecture:** Chrome keeps the reading library, session keys, approval UI, and the Session 3 agent loop. The owner starts FastMCP on `127.0.0.1:8765`. The side panel is the MCP client and Prefab host. Python never opens IndexedDB and never receives provider keys.

**Tech Stack:** Existing WXT / React / TypeScript / Vitest / Playwright ReadSlot app; Python FastMCP, Prefab UI, pytest; local HTTP MCP.

**Spec:** `docs/superpowers/specs/2026-12-29-readslot-mcp-design.md`

**Issue:** https://github.com/jkcg-learning/readslot/issues/14

## Global Constraints

- Work in `/Users/jchandrasenan/workspace/browser-plugin`.
- Chrome keeps IndexedDB, session keys, and Ask your library. Python owns internet, `.local/readslot-mcp/research-briefs.json`, and Prefab authoring.
- MCP URL: `http://127.0.0.1:8765/mcp`. Bind `127.0.0.1` only.
- Tools: `search_web`, `fetch_page`, `get_wikipedia_summary`, `research_notes`, `show_research_dashboard`. Keep `list_saved_pages`, `choose_next_read`, `sum_reading_minutes`.
- Chip labels: Search, Fetch page, Wikipedia, Notes, Dashboard. Keep Pages, Next read, Total time.
- Demo prompt: `Look up retrieval-augmented generation on the web, fetch one public page, get the Wikipedia summary, save a research brief, and show a dashboard that mixes that brief with my queued pages and next read.`
- Read-only write error: `research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry.`
- Server-down model error: `The local Python MCP server is not running. Ask the owner to start it, then call <tool> again. Do not invent internet facts, file contents, or a dashboard.`
- Step cap: 12. Gemini agent `maxOutputTokens`: 2500.
- Never print, commit, or export provider keys. Do not read `.env.local` into logs.
- Do not bump `package.json` version or create a tag.
- Do not mark issue #14 Done until merge and green default-branch CI.
- Commit only when the owner asks. Plan commit steps wait for that ask.
- Keep `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` green. Add `npm run test:mcp`.

## File map

| Path                                   | Responsibility                                  |
| -------------------------------------- | ----------------------------------------------- |
| `mcp-server/pyproject.toml`            | Pinned FastMCP, prefab-ui, pytest               |
| `mcp-server/readslot_mcp/errors.py`    | Next-step error strings                         |
| `mcp-server/readslot_mcp/notes.py`     | Sandboxed JSON CRUD                             |
| `mcp-server/readslot_mcp/internet.py`  | Search, fetch, Wikipedia, SSRF checks           |
| `mcp-server/readslot_mcp/dashboard.py` | Prefab dashboard + text summary                 |
| `mcp-server/readslot_mcp/server.py`    | FastMCP tools, read-only gate, HTTP bind        |
| `mcp-server/tests/test_contracts.py`   | Six no-LLM contract tests                       |
| `src/ai/mcp.ts`                        | Local MCP HTTP client                           |
| `src/ai/agent.ts`                      | Discover MCP tools, 12-step loop, approval hook |
| `src/ui/agent-display.ts`              | New chip labels and result sentences            |
| `src/ui/App.tsx`                       | Settings, approval card, Prefab iframe          |
| `src/ui/PrefabHost.tsx`                | Sandboxed Prefab renderer host                  |
| `entrypoints/prefab/`                  | Packaged Prefab renderer page                   |
| `wxt.config.ts`                        | Sandbox page, CSP `frame-src 'self'`            |
| `tests/unit/mcp.test.ts`               | Adapter tests                                   |
| `tests/unit/agent.test.ts`             | MCP tool loop and missing-tool gate             |
| `tests/unit/agent-display.test.ts`     | New chip labels                                 |
| `package.json`                         | `test:mcp` and `check`                          |
| `.github/workflows/ci.yml`             | Run pytest                                      |
| Docs listed in Task 12                 | Local helper, start command, notebook path      |

## Review Focus

- A `fetch_page` URL of `https://127.0.0.1/` or `http://example.com/` is rejected, and the error tells the model to use a public HTTPS URL from search.
- A `research_notes` path of `../.env.local` is rejected, and the notebook bytes stay unchanged.
- Ask your library with MCP enabled and the server stopped shows the start-server error and does not invent a dashboard.
- A dashboard tool result is rendered as Prefab UI, not as raw JSON in the chip.
- Model text that looks like a URL is not opened; only a saved library HTTP(S) URL from the existing Suggested read path may open.

---

### Task 1: Python server lists the five MCP tools

**Files:**

- Create: `mcp-server/pyproject.toml`
- Create: `mcp-server/readslot_mcp/__init__.py`
- Create: `mcp-server/readslot_mcp/server.py`
- Create: `mcp-server/tests/test_contracts.py`
- Modify: `package.json`
- Modify: `.github/workflows/ci.yml`
- Modify: `eslint.config.js`
- Modify: `.prettierignore`

**Interfaces:**

- Consumes: nothing
- Produces: FastMCP app `mcp` with tools named `search_web`, `fetch_page`, `get_wikipedia_summary`, `research_notes`, `show_research_dashboard`. `npm run test:mcp` runs `python3 -m pytest mcp-server/tests`.

- [ ] **Step 1: Write the failing test**

```python
def test_lists_five_tools_with_schemas():
    tools = list_tools()
    names = {tool["name"] for tool in tools}
    assert names == {
        "search_web",
        "fetch_page",
        "get_wikipedia_summary",
        "research_notes",
        "show_research_dashboard",
    }
    for tool in tools:
        assert tool["inputSchema"]["type"] == "object"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m pytest mcp-server/tests/test_contracts.py::test_lists_five_tools_with_schemas -v`  
Expected: FAIL because `list_tools` or the server module is missing.

- [ ] **Step 3: Scaffold `mcp-server/` and register the five tools with JSON schemas**

Pin FastMCP and `prefab-ui` in `mcp-server/pyproject.toml`. Ignore `mcp-server/.venv` in ESLint and Prettier. Add `"test:mcp": "python3 -m pytest mcp-server/tests"` and append it to `check`. Add a CI job or steps that install the Python package and run pytest. Tool bodies may still raise `NotImplementedError` except for listing.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:mcp`  
Expected: PASS for the list test.

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 2: `research_notes` CRUD, sandbox, and missing-file error

**Files:**

- Create: `mcp-server/readslot_mcp/errors.py`
- Create: `mcp-server/readslot_mcp/notes.py`
- Modify: `mcp-server/readslot_mcp/server.py`
- Modify: `mcp-server/tests/test_contracts.py`

**Interfaces:**

- Consumes: tool name `research_notes`
- Produces: `research_notes(action, key, title, summary, sources)` over `.local/readslot-mcp/research-briefs.json`. Actions: `create`, `read`, `update`, `delete`, `list`. Record fields: `key`, `title`, `summary`, `sources`, `updatedAt`. Missing notebook read error includes `Call research_notes with create, then retry.`

- [ ] **Step 1: Write the failing tests**

```python
def test_crud_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    create = call("research_notes", {"action": "create", "key": "rag", "title": "RAG", "summary": "Retrieval.", "sources": ["https://en.wikipedia.org/wiki/Retrieval-augmented_generation"]})
    assert create["ok"] is True
    read = call("research_notes", {"action": "read", "key": "rag"})
    assert read["title"] == "RAG"
    update = call("research_notes", {"action": "update", "key": "rag", "summary": "Updated."})
    assert update["ok"] is True
    delete = call("research_notes", {"action": "delete", "key": "rag"})
    assert delete["ok"] is True

def test_missing_file_error_names_next_step(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call("research_notes", {"action": "read", "key": "rag"})
    assert result["isError"] is True
    assert "Call research_notes with create, then retry." in result["text"]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest mcp-server/tests/test_contracts.py::test_crud_roundtrip mcp-server/tests/test_contracts.py::test_missing_file_error_names_next_step -v`  
Expected: FAIL

- [ ] **Step 3: Implement sandboxed JSON CRUD**

Resolve real paths under `READSLOT_MCP_ROOT` or the default `.local/readslot-mcp/`. Reject `..`, absolute paths outside the root, symlink escapes, `.env*`, and files larger than 1_000_000 bytes. Write atomically. Failed writes leave prior bytes intact.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test:mcp`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 3: Read-only refusal and path escape

**Files:**

- Modify: `mcp-server/readslot_mcp/server.py`
- Modify: `mcp-server/readslot_mcp/notes.py`
- Modify: `mcp-server/tests/test_contracts.py`

**Interfaces:**

- Consumes: `research_notes`
- Produces: header or env `READSLOT_RESEARCH_MODE=readonly|write`. Default for tests is `write`. Read-only refuses `create` / `update` / `delete` with the exact spec sentence. `read` and `list` still work.

- [ ] **Step 1: Write the failing tests**

```python
def test_refuses_write_for_readonly_caller(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    monkeypatch.setenv("READSLOT_RESEARCH_MODE", "readonly")
    before = notebook_bytes(tmp_path)
    result = call("research_notes", {"action": "create", "key": "rag", "title": "RAG", "summary": "x", "sources": []})
    assert result["isError"] is True
    assert result["text"] == "research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry."
    assert notebook_bytes(tmp_path) == before
    listed = call("research_notes", {"action": "list"})
    assert listed["isError"] is False

def test_rejects_parent_path(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call("research_notes", {"action": "read", "key": "../.env.local"})
    assert result["isError"] is True
    assert "research-briefs.json" in result["text"] or "sandbox" in result["text"].lower()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest mcp-server/tests/test_contracts.py::test_refuses_write_for_readonly_caller mcp-server/tests/test_contracts.py::test_rejects_parent_path -v`  
Expected: FAIL

- [ ] **Step 3: Implement the read-only gate and keep the sandbox rejection**

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test:mcp`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 4: Internet tools against fixtures

**Files:**

- Create: `mcp-server/readslot_mcp/internet.py`
- Modify: `mcp-server/readslot_mcp/server.py`
- Modify: `mcp-server/tests/test_contracts.py`
- Create: `mcp-server/tests/fixtures/search.json`
- Create: `mcp-server/tests/fixtures/page.html`
- Create: `mcp-server/tests/fixtures/wikipedia.json`

**Interfaces:**

- Consumes: nothing from Chrome
- Produces: `search_web(query: str)`, `fetch_page(url: str)`, `get_wikipedia_summary(title: str)`. Search uses DuckDuckGo Instant Answer at `https://api.duckduckgo.com/` with no API key. Fetch and Wikipedia are HTTPS only. Tests inject a fake HTTP client. Live network is not used in pytest.

- [ ] **Step 1: Write the failing tests**

```python
def test_fetch_uses_fixture_not_live_net(fake_http):
    fake_http.add("https://example.com/rag", status=200, body="<html><p>RAG retrieves documents.</p></html>")
    result = call("fetch_page", {"url": "https://example.com/rag"})
    assert "RAG retrieves documents." in result["text"]

def test_fetch_404_names_next_step(fake_http):
    fake_http.add("https://example.com/missing", status=404, body="")
    result = call("fetch_page", {"url": "https://example.com/missing"})
    assert result["isError"] is True
    assert "Try another public HTTPS URL from the search results." in result["text"]

def test_rejects_loopback_and_http():
    loopback = call("fetch_page", {"url": "https://127.0.0.1/"})
    plain = call("fetch_page", {"url": "http://example.com/"})
    assert loopback["isError"] is True
    assert plain["isError"] is True
    assert "public HTTPS URL" in loopback["text"]
    assert "public HTTPS URL" in plain["text"]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python3 -m pytest mcp-server/tests/test_contracts.py -k "fetch or loopback" -v`  
Expected: FAIL

- [ ] **Step 3: Implement search, fetch, and Wikipedia with allowlist and SSRF checks**

Allow `api.duckduckgo.com`, `en.wikipedia.org`, and the public HTTPS host of a fetched page after DNS resolution. Block `file:`, `chrome:`, localhost, link-local, RFC1918, and redirects onto those targets. Bound time to 15 seconds and body to 200_000 characters. Strip HTML to text.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test:mcp`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 5: Prefab dashboard payload

**Files:**

- Create: `mcp-server/readslot_mcp/dashboard.py`
- Modify: `mcp-server/readslot_mcp/server.py`
- Modify: `mcp-server/tests/test_contracts.py`

**Interfaces:**

- Consumes: notebook records; `queueSnapshot` argument `{ queued: [{ title, topics, estimatedMinutes, dueAt }], nextRead: { title, estimatedMinutes } | null }`
- Produces: `show_research_dashboard(queueSnapshot)` returning MCP `ToolResult` with text summary and Prefab structured content. Payload includes brief title and queued page titles from fixtures.

- [ ] **Step 1: Write the failing test**

```python
def test_prefab_tool_returns_ui_payload(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    call("research_notes", {"action": "create", "key": "rag", "title": "RAG brief", "summary": "Retrieval.", "sources": ["https://en.wikipedia.org/wiki/Retrieval-augmented_generation"]})
    result = call("show_research_dashboard", {"queueSnapshot": {"queued": [{"title": "Why Retrieval Systems Rot", "topics": ["RAG"], "estimatedMinutes": 66, "dueAt": None}], "nextRead": {"title": "RAG vs. Graph RAG vs. Agentic RAG", "estimatedMinutes": 8}}})
    assert result["isError"] is False
    payload = result["structuredContent"]
    blob = str(payload)
    assert "RAG brief" in blob
    assert "Why Retrieval Systems Rot" in blob
    assert "RAG vs. Graph RAG vs. Agentic RAG" in blob
    assert "Queued" in result["text"] or "brief" in result["text"].lower()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m pytest mcp-server/tests/test_contracts.py::test_prefab_tool_returns_ui_payload -v`  
Expected: FAIL

- [ ] **Step 3: Build a one-column PrefabApp**

Metrics: queued count, queued minutes, saved brief count. Next read title and minutes when known. Queue table of title, minutes, due, about five rows. Saved research title, summary, sources. Optional short bar chart of queued minutes by topic. Return a text summary for the model.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:mcp`  
Expected: PASS, including the six contract tests from the spec.

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 6: Local HTTP MCP bind

**Files:**

- Modify: `mcp-server/readslot_mcp/server.py`
- Create: `mcp-server/README.md`

**Interfaces:**

- Consumes: FastMCP app from Tasks 1–5
- Produces: `python3 -m readslot_mcp.server` listening on `127.0.0.1:8765`, path `/mcp`, CORS/origin allow for `chrome-extension://`. Start flag `--read-only` sets read-only mode.

- [ ] **Step 1: Write the failing test**

```python
def test_refuses_non_localhost_bind():
    with pytest.raises(ValueError, match="127.0.0.1"):
        serve(host="0.0.0.0", port=8765)
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 -m pytest mcp-server/tests/test_contracts.py::test_refuses_non_localhost_bind -v`  
Expected: FAIL

- [ ] **Step 3: Implement `serve(host: str, port: int) -> None` and document the start command**

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:mcp`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 7: TypeScript MCP client

**Files:**

- Create: `src/ai/mcp.ts`
- Create: `tests/unit/mcp.test.ts`

**Interfaces:**

- Consumes: `http://127.0.0.1:8765/mcp`
- Produces:
  - `export const MCP_URL = "http://127.0.0.1:8765/mcp"`
  - `export const MCP_ORIGIN = "http://127.0.0.1/*"`
  - `export type ResearchMode = "readonly" | "write"`
  - `export type McpTool = { name: string; description: string; schema: Record<string, unknown> }`
  - `export type McpCallResult = { text: string; prefab: unknown | null; isError: boolean }`
  - `export async function listMcpTools(fetcher?: typeof fetch): Promise<McpTool[]>`
  - `export async function callMcpTool(name: string, args: unknown, mode: ResearchMode, fetcher?: typeof fetch): Promise<McpCallResult>`
  - Server-down `callMcpTool` returns `isError: true` and text `The local Python MCP server is not running. Ask the owner to start it, then call ${name} again. Do not invent internet facts, file contents, or a dashboard.`

- [ ] **Step 1: Write the failing tests**

```ts
it("lists discovered MCP tools from the local server", async () => {
  const fetcher = vi.fn(async () =>
    jsonRpc({
      tools: [
        {
          name: "search_web",
          description: "Search",
          inputSchema: { type: "object" },
        },
      ],
    }),
  );
  await expect(listMcpTools(fetcher)).resolves.toEqual([
    { name: "search_web", description: "Search", schema: { type: "object" } },
  ]);
});

it("returns a next-step error when the MCP server is down", async () => {
  const fetcher = vi.fn(async () => {
    throw new TypeError("Failed to fetch");
  });
  const result = await callMcpTool(
    "search_web",
    { query: "RAG" },
    "write",
    fetcher,
  );
  expect(result.isError).toBe(true);
  expect(result.text).toBe(
    "The local Python MCP server is not running. Ask the owner to start it, then call search_web again. Do not invent internet facts, file contents, or a dashboard.",
  );
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/mcp.test.ts`  
Expected: FAIL because `src/ai/mcp.ts` is missing.

- [ ] **Step 3: Implement the JSON-RPC HTTP client**

Send `initialize`, `tools/list`, and `tools/call`. Pass research mode as header `X-ReadSlot-Research-Mode`. Keep Prefab structured content on `prefab` and a short text summary on `text`. Do not send provider keys.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/mcp.test.ts`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 8: Agent loop calls discovered MCP tools

**Files:**

- Modify: `src/ai/agent.ts`
- Modify: `src/ai/agent-schema.ts` if `argumentsJson` max 2000 is too small for a queue snapshot; raise to 8000 if needed
- Modify: `tests/unit/agent.test.ts`

**Interfaces:**

- Consumes: `listMcpTools`, `callMcpTool`, existing `runReadingTool`
- Produces: `AgentRequest` gains `mcpEnabled: boolean`, `researchMode: ResearchMode`, `approveWrite?: (pending: { tool: string; argumentsJson: string }) => Promise<boolean>`, `onPrefab?: (prefab: unknown) => void`. `MAX_STEPS = 12`. Gemini `maxOutputTokens: 2500`. `missingTools` requires the five MCP tools when the question asks to look up / fetch / Wikipedia / save a research brief / show a dashboard. Reading-tool gates stay. Allow a tool only if it is a reading tool or a discovered MCP name. Mutating `research_notes` actions `create` / `update` / `delete` call `approveWrite` when mode is `write`. Refuse without calling MCP when `approveWrite` resolves false, with text `The owner refused this research write. Nothing was written. Continue with read tools or answer from what is already saved.`

- [ ] **Step 1: Write the failing tests**

```ts
it("calls a discovered MCP tool and keeps the library unchanged", async () => {
  // mock Groq SSE: tool search_web, then final answer
  // mock listMcpTools / callMcpTool
  // expect steps[0].tool === "search_web"
  // expect library.items length unchanged
});

it("refuses a final answer until the demo prompt tools have run", async () => {
  // question is the spec demo prompt
  // first model reply is a final answer
  // expect a follow-up user message naming the missing MCP tools
});

it("does not write when the owner refuses approval", async () => {
  // model calls research_notes create
  // approveWrite resolves false
  // callMcpTool is not used for that write
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/agent.test.ts`  
Expected: FAIL on the new cases.

- [ ] **Step 3: Extend `runReadingAgent`**

If `mcpEnabled` is false, keep today’s reading-only loop. If true, list MCP tools at start; if listing fails, surface the server-down error. System prompt includes discovered MCP schemas. After `show_research_dashboard`, pass `prefab` to `onPrefab`. Raise Gemini tokens to 2500. Keep JSON-dump final-answer refusal.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/unit/agent.test.ts`  
Expected: PASS, including existing reading-agent tests.

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 9: Chip labels and Prefab host

**Files:**

- Modify: `src/ui/agent-display.ts`
- Modify: `tests/unit/agent-display.test.ts`
- Create: `src/ui/PrefabHost.tsx`
- Create: `entrypoints/prefab/index.html`
- Create: `entrypoints/prefab/main.ts`
- Modify: `wxt.config.ts`
- Modify: `src/ui/App.tsx`
- Modify: `src/ui/styles.css`

**Interfaces:**

- Consumes: `McpCallResult.prefab`
- Produces: labels Search, Fetch page, Wikipedia, Notes, Dashboard. `PrefabHost` renders a sandboxed iframe of the packaged Prefab page and `postMessage`s the structured content. The iframe has no `chrome.*` access. Dashboard is not shown as raw JSON.

- [ ] **Step 1: Write the failing tests**

```ts
it("labels MCP tools as readable chips", () => {
  expect(describeToolCall("search_web", '{"query":"RAG"}').label).toBe(
    "Search",
  );
  expect(
    describeToolCall("fetch_page", '{"url":"https://example.com"}').label,
  ).toBe("Fetch page");
  expect(
    describeToolCall(
      "get_wikipedia_summary",
      '{"title":"Retrieval-augmented generation"}',
    ).label,
  ).toBe("Wikipedia");
  expect(
    describeToolCall("research_notes", '{"action":"create","key":"rag"}').label,
  ).toBe("Notes");
  expect(describeToolCall("show_research_dashboard", "{}").label).toBe(
    "Dashboard",
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/agent-display.test.ts`  
Expected: FAIL

- [ ] **Step 3: Add labels, package the Prefab renderer, and mount `PrefabHost` in Ask your library**

Copy the official Prefab renderer from the pinned `prefab-ui` package into the extension build. Add the page to the manifest sandbox. Set CSP so `frame-src` allows `'self'`. `describeToolResult` for `show_research_dashboard` returns the text summary, not the Prefab JSON. Keep Suggested read opening only a saved library HTTP(S) URL.

- [ ] **Step 4: Run tests and typecheck**

Run: `npx vitest run tests/unit/agent-display.test.ts && npm run typecheck`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 10: Settings, approval card, and Ask wiring

**Files:**

- Modify: `src/ui/App.tsx`
- Modify: `tests/e2e/extension.test.ts`

**Interfaces:**

- Consumes: `MCP_ORIGIN`, `runReadingAgent` MCP fields
- Produces: Settings card **Optional local MCP** with Enable local MCP, read-only research switch defaulting to writes allowed only after enable, and start command `python3 -m readslot_mcp.server`. Approval card with Approve / Refuse. Ask path requests `http://127.0.0.1/*` if needed, same as Ollama. If MCP is enabled and the server is down, the panel shows `Start the local Python MCP server, then ask again.`

- [ ] **Step 1: Write the failing e2e assertion or unit-level UI test**

Prefer extending `tests/e2e/extension.test.ts` only if the journey can enable MCP without a live server. Otherwise add a Vitest test around the Ask error helper:

```ts
it("tells the owner to start the MCP server", () => {
  expect(mcpUnavailableMessage()).toBe(
    "Start the local Python MCP server, then ask again.",
  );
});
```

Also keep the existing e2e journey green. Add an assertion that the model selector still lists Groq, Gemini, and Ollama.

- [ ] **Step 2: Run the new test to verify it fails**

Run: `npx vitest run tests/unit/mcp.test.ts` or the e2e file, depending on where the assertion lives.  
Expected: FAIL

- [ ] **Step 3: Wire Settings, approval, and Ask**

Pass a read-only queue snapshot into `show_research_dashboard`: queued titles, topics, minutes, due, and next-read identity from `choose_next_read` when that tool already ran. Do not send notes, source text, or keys.

- [ ] **Step 4: Run unit tests and e2e**

Run: `npm test && PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npm run test:e2e`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 11: Docs and engineering contract

**Files:**

- Modify: `README.md`
- Modify: `AGENTS.md`
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/PRODUCT.md`
- Modify: `docs/DEVELOPMENT.md`
- Modify: `docs/STACK.md`
- Modify: `docs/DELIVERY.md` if the issue section needs the plan path

**Interfaces:**

- Consumes: start command, MCP URL, notebook path, Settings labels
- Produces: docs that say a local Python helper is required for MCP, Chrome still needs no helper for save / queue / notes, and Ollama/MCP both use localhost.

- [ ] **Step 1: Update the docs to match runtime behavior**

Replace “no local helper process” where it would now be false for MCP. Keep the no-account, no-telemetry, no-sync rules. Document `python3 -m readslot_mcp.server`, Enable local MCP, read-only switch, and `.local/readslot-mcp/research-briefs.json`.

- [ ] **Step 2: Run lint**

Run: `npm run lint`  
Expected: PASS

- [ ] **Step 3: Commit**

Wait for the owner to ask.

---

### Task 12: Live demo, unpacked refresh, and full gates

**Files:**

- Modify: `scripts/capture-live-agent.mjs`
- Modify: `docs/DEMO.md`
- Modify: `artifacts/YOUTUBE.md`
- Modify: `marketing/video/` locally, still gitignored
- Modify: packaged `artifacts/` after a successful recut
- Copy build to `artifacts/readslot-chrome/`

**Interfaces:**

- Consumes: working MCP server, Ask your library, Prefab host
- Produces: 60-second film that recaps Session 3, runs the demo prompt, shows the five MCP chips, shows Prefab in the side panel, and shows the read-only write refusal. Unpacked folder updated in place.

- [ ] **Step 1: Start the MCP server and run a live Ask with the demo prompt**

Use local Ollama if Groq/Gemini are unavailable. Do not print keys. Confirm chips, notebook write after approval, Prefab in the panel, and a second run in read-only mode showing the refusal.

- [ ] **Step 2: Recut, narrate, package, and refresh `artifacts/readslot-chrome`**

Keep the same unpacked folder. Do not uninstall. Keep the local library.

- [ ] **Step 3: Run the full gates**

Run: `npm run lint && npm run typecheck && npm test && npm run test:mcp && npm run build && PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npm run test:e2e`  
Expected: PASS

- [ ] **Step 4: Commit**

Wait for the owner to ask.

---

## Self-review

1. Spec coverage: tools, prompt, Prefab in the panel, JSON notebook, both permission controls, next-step errors, six Python tests, TS adapter tests, docs, video, unpacked refresh, issue #14. Version bump and tag are excluded.
2. Review Focus items are pinned in Tasks 3, 4, 8, 9, and 10.
3. Names used later match earlier Interfaces: `listMcpTools`, `callMcpTool`, `ResearchMode`, `show_research_dashboard`, `research_notes`.
4. The plan does not paste full tool implementations.

Plan complete. Implementation waits for owner review and an execution method.
