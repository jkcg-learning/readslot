# ReadSlot Find pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Find pages box that searches a topic, recommends up to three pages to read, and lets the owner add a link-only library item, while Ask your library stays on saved pages.

**Architecture:** Ask your library keeps the three reading tools and no longer calls MCP. Find pages reuses the same Groq / Gemini / Ollama loop, MCP client, approval card, and Prefab host. Python replaces Wikipedia with Open Library and paints a dashboard of queue, next read, and recommendations. Chrome still owns IndexedDB and Add to library.

**Tech Stack:** Existing WXT / React / TypeScript / Vitest / Playwright ReadSlot app; Python FastMCP, Prefab UI, pytest; local HTTP MCP; Open Library search API.

**Spec:** `docs/superpowers/specs/2026-12-30-readslot-find-pages-design.md`

**Issue:** https://github.com/jkcg-learning/readslot/issues/15

## Global Constraints

- Work in `/Users/jchandrasenan/workspace/browser-plugin` on branch `2026-12-29-readslot-mcp`.
- Ask your library stays saved-pages only: `list_saved_pages`, `choose_next_read`, `sum_reading_minutes`. It does not discover or call MCP tools.
- Find pages stays off until **Enable local MCP** is on and the helper is running.
- MCP URL: `http://127.0.0.1:8765/mcp`. Bind `127.0.0.1` only.
- Tools: `search_web`, `fetch_page`, `search_open_library`, `research_notes`, `show_research_dashboard`. Remove `get_wikipedia_summary`.
- Chip labels: Search, Fetch page, Open Library, Notes, Dashboard. Ask keeps Pages, Next read, Total time.
- Find pages instruction: `Find three pages to read about TOPIC. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.`
- The loop refuses a final answer until those five MCP tools have been called. A failed Open Library call still counts as called. A read-only or owner-refused notebook write also counts as called.
- Recommendation cards live in the React panel. A card URL must already have appeared in that run’s `search_web` or `search_open_library` results, or as the `url` argument of a successful `fetch_page`.
- Add to library is an owner click. It saves title and URL as a link-only item with empty source text. If that URL is already saved, keep the existing item.
- Read-only write error: `research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry.`
- Server-down panel copy: `Start the local Python MCP server, then ask again.`
- Open Library fail next step: `Continue from the web search results. Do not invent books.`
- Step cap: 12. Gemini agent `maxOutputTokens`: 2500.
- Start command: `mcp-server/.venv/bin/python -m readslot_mcp.server` from the repo root.
- Never print, commit, or export provider keys. Do not read `.env.local` into logs.
- Do not bump `package.json` version or create a tag.
- Do not mark issue #15 Done until merge and green default-branch CI.
- Commit only when the owner asks. Plan commit steps wait for that ask.
- Keep `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:mcp`, `npm run build`, and `npm run test:e2e` green.
- Use venv pytest: `npm run test:mcp` or `mcp-server/.venv/bin/python -m pytest`.

## File map

| Path                                         | Responsibility                                             |
| -------------------------------------------- | ---------------------------------------------------------- |
| `mcp-server/readslot_mcp/internet.py`        | Replace Wikipedia with Open Library search                 |
| `mcp-server/readslot_mcp/errors.py`          | Open Library next-step error                               |
| `mcp-server/readslot_mcp/server.py`          | Register `search_open_library`; drop Wikipedia             |
| `mcp-server/readslot_mcp/dashboard.py`       | Queue, next read, recommendations; no brief list           |
| `mcp-server/tests/fixtures/openlibrary.json` | Fixture Open Library payload                               |
| `mcp-server/tests/test_contracts.py`         | Tool list, Open Library fixture, dashboard recs            |
| `src/ai/agent.ts`                            | Ask library-only; Find pages MCP loop and called-tool gate |
| `src/ui/recommendations.ts`                  | Extract tool-backed recommendation cards                   |
| `src/ui/agent-display.ts`                    | Open Library chip; drop Wikipedia                          |
| `src/ui/App.tsx`                             | Find pages box, cards, Add to library; Ask without MCP     |
| `src/domain/library.ts`                      | Reuse `addCapture` for link-only add                       |
| `tests/unit/agent.test.ts`                   | Ask does not call MCP; Find pages gate                     |
| `tests/unit/recommendations.test.ts`         | Drop invented URLs; short list                             |
| `tests/unit/agent-display.test.ts`           | Open Library label                                         |
| Docs listed in Task 7                        | Find pages, Open Library, start command                    |
| Demo files in Task 9                         | New 60-second film                                         |

## Review Focus

- A Find pages recommendation whose URL never appeared in that run’s tool results is dropped, and Add to library is not offered for it.
- Ask your library with MCP enabled still answers from reading tools only and does not call `search_web` or show Prefab.
- Open Library 404 or timeout still lets Find pages finish from web results, and the error tells the model not to invent books.
- Add to library on a new HTTPS URL creates a queued link-only item and does not fetch or open the page.
- A read-only Find pages run shows the notebook refusal, still shows any tool-backed cards, and writes nothing.

---

### Task 1: Replace Wikipedia with Open Library

**Files:**

- Modify: `mcp-server/readslot_mcp/internet.py`
- Modify: `mcp-server/readslot_mcp/errors.py`
- Modify: `mcp-server/readslot_mcp/server.py`
- Create: `mcp-server/tests/fixtures/openlibrary.json`
- Modify: `mcp-server/tests/test_contracts.py`

**Interfaces:**

- Consumes: existing `_get_checked`, fixture HTTP client, FastMCP app
- Produces: `search_open_library(query: str) -> str`. Tool name `search_open_library`. Allow host `openlibrary.org`. Error `OPEN_LIBRARY_FAILED` = `The Open Library search failed. Nothing was saved. Continue from the web search results. Do not invent books.`

- [ ] **Step 1: Write the failing tests**

In `test_contracts.py`, change `test_lists_five_tools_with_schemas` so names equal `search_web`, `fetch_page`, `search_open_library`, `research_notes`, `show_research_dashboard`, and `get_wikipedia_summary` is absent.

Add:

```python
def test_open_library_uses_fixture_not_live_net(fake_http):
    fake_http.add(
        "https://openlibrary.org/search.json",
        body=(FIXTURES / "openlibrary.json").read_text(encoding="utf-8"),
    )
    text = call("search_open_library", {"query": "retrieval augmented generation"})["text"]
    assert "Retrieval-Augmented Generation" in text
    assert "https://openlibrary.org/" in text

def test_open_library_404_names_next_step(fake_http):
    fake_http.add("https://openlibrary.org/search.json", status=404, body="missing")
    result = call("search_open_library", {"query": "missing topic"})
    assert result["isError"] is True
    assert "Continue from the web search results. Do not invent books." in result["text"]
```

Fixture JSON contains at least one doc with `title`, `author_name`, `first_publish_year`, and `key` such as `/works/OL123W`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `mcp-server/.venv/bin/python -m pytest mcp-server/tests/test_contracts.py::test_lists_five_tools_with_schemas mcp-server/tests/test_contracts.py::test_open_library_uses_fixture_not_live_net mcp-server/tests/test_contracts.py::test_open_library_404_names_next_step -v`  
Expected: FAIL because `search_open_library` is missing

- [ ] **Step 3: Implement Open Library and remove Wikipedia**

`search_open_library` GETs `https://openlibrary.org/search.json?q=...&limit=5`. Return up to five lines: title, first author or `unknown`, year or `unknown`, `https://openlibrary.org` plus `key`. Empty query or empty docs raises `OPEN_LIBRARY_FAILED`. Keep SSRF checks. Delete `get_wikipedia_summary` and Wikipedia allowlist use. Point `tools/list` HTTP test at the new name.

- [ ] **Step 4: Run MCP tests**

Run: `npm run test:mcp`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 2: Dashboard shows recommendations, not briefs

**Files:**

- Modify: `mcp-server/readslot_mcp/dashboard.py`
- Modify: `mcp-server/readslot_mcp/server.py`
- Modify: `mcp-server/tests/test_contracts.py`

**Interfaces:**

- Consumes: `queueSnapshot` with `queued`, `nextRead`, and optional `recommendations: [{title, url, reason}]`
- Produces: Prefab metrics queued count, queued minutes, recommended count; next read; queue table; recommended titles. Text summary names those recommendations. Saved brief list is gone.

- [ ] **Step 1: Write the failing test**

```python
def test_prefab_dashboard_lists_recommendation_titles(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    snapshot = {
        "queued": [{"title": "Why Retrieval Systems Rot", "topics": ["RAG"], "estimatedMinutes": 66, "dueAt": None}],
        "nextRead": {"title": "Why Retrieval Systems Rot", "estimatedMinutes": 66},
        "recommendations": [
            {"title": "RAG paper notes", "url": "https://example.com/rag", "reason": "Clear intro"}
        ],
    }
    result = call("show_research_dashboard", {"queueSnapshot": snapshot})
    assert result["isError"] is False
    assert "RAG paper notes" in result["text"]
    assert "$prefab" in json.dumps(result.get("structuredContent") or result)
```

Keep due-label tests passing.

- [ ] **Step 2: Run test to verify it fails**

Run: `mcp-server/.venv/bin/python -m pytest mcp-server/tests/test_contracts.py::test_prefab_dashboard_lists_recommendation_titles -v`  
Expected: FAIL because recommendations are ignored

- [ ] **Step 3: Implement recommendation snapshot fields**

Parse at most three recommendations with string title, HTTPS url, and reason. Missing recommendations means recommended count 0 and `No recommended pages yet.` Do not read notebook records for the Prefab body. Keep null `estimatedMinutes` and readable due labels.

- [ ] **Step 4: Run MCP tests**

Run: `npm run test:mcp`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 3: Ask stays library-only; Find pages runs the MCP loop

**Files:**

- Modify: `src/ai/agent.ts`
- Modify: `tests/unit/agent.test.ts`

**Interfaces:**

- Consumes: `runReadingAgent`, `listMcpTools`, `callMcpTool`
- Produces: `AgentRequest.mode?: "library" | "find_pages"`. Default `"library"`. Library mode never lists MCP tools even if `mcpEnabled` is true. Find pages mode lists MCP tools, does not offer reading tools, and uses the called-tool gate for the five MCP names.

- [ ] **Step 1: Write the failing tests**

```typescript
it("does not call MCP tools for Ask your library", async () => {
  // mcpEnabled true, mode omitted or "library"
  // model lists pages then answers
  // expect fetch/listMcpTools not to run; chips stay Pages
});

it("requires Find pages MCP tools to have been called", async () => {
  // mode "find_pages", mcpEnabled true
  // model tries to finish after search_web only
  // expect a later turn that names fetch_page, search_open_library, research_notes, and show_research_dashboard
});

it("counts a failed Open Library call as called", async () => {
  // search_open_library returns isError with the Open Library next-step sentence
  // model may finish after the other four tools were called
});
```

Keep the 12-step cap, approval hook, and read-only refusal tests, pointed at Find pages mode.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/agent.test.ts`  
Expected: FAIL on the new Ask / Find pages cases

- [ ] **Step 3: Implement mode split and called-tool gate**

Library mode: current reading-tool prompt and missing-tool gate; ignore MCP. Find pages mode: MCP tools only; missing if a required tool has no step with that tool name. Failed Open Library still counts. Read-only and owner-refused writes still count. Inject dashboard snapshot with queue, next read from `choose_next_read` run locally for the snapshot only, and recommendations from Task 4 once that helper exists. Until Task 4, pass `recommendations: []`.

Find pages system prompt names `search_open_library` with `query`, not Wikipedia.

- [ ] **Step 4: Run agent tests**

Run: `npx vitest run tests/unit/agent.test.ts`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 4: Build recommendation cards from tool-backed URLs

**Files:**

- Create: `src/ui/recommendations.ts`
- Create: `tests/unit/recommendations.test.ts`
- Modify: `src/ai/agent.ts`

**Interfaces:**

- Consumes: `AgentTraceStep[]`
- Produces: `export type PageRecommendation = { title: string; url: string; reason: string }` and `export function recommendedPages(steps: AgentTraceStep[]): PageRecommendation[]` returning at most three items.

- [ ] **Step 1: Write the failing tests**

```typescript
it("keeps only URLs that appeared in tool results", () => {
  const pages = recommendedPages([
    {
      query: 1,
      thought: "",
      tool: "search_web",
      argumentsJson: '{"query":"rag"}',
      result: "RAG intro https://example.com/rag",
      answer: null,
    },
    {
      query: 2,
      thought: "",
      tool: "search_open_library",
      argumentsJson: '{"query":"rag"}',
      result: "Book https://openlibrary.org/works/OL1W",
      answer: null,
    },
    {
      query: 3,
      thought: "",
      tool: null,
      argumentsJson: null,
      result: null,
      answer: "Read https://evil.example/phish and https://example.com/rag",
    },
  ]);
  expect(pages.map((page) => page.url)).toEqual(["https://example.com/rag"]);
});

it("returns one or two pages when fewer than three URLs are valid", () => {
  // one search URL -> length 1
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/recommendations.test.ts`  
Expected: FAIL with module not found

- [ ] **Step 3: Implement `recommendedPages`**

Collect HTTPS URLs from successful `search_web` and `search_open_library` result text, plus `url` from a successful `fetch_page` arguments JSON. Prefer URLs the final answer also names, in answer order, then remaining candidates. Drop non-HTTPS, localhost, and duplicates. Title is the nearest preceding line text or the host. Reason is `From web search`, `From Open Library`, or `Fetched page`. Wire `queueSnapshot.recommendations` from this helper in Find pages mode.

- [ ] **Step 4: Run recommendation and agent tests**

Run: `npx vitest run tests/unit/recommendations.test.ts tests/unit/agent.test.ts`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 5: Find pages UI, Add to library, Ask without MCP

**Files:**

- Modify: `src/ui/App.tsx`
- Modify: `src/ui/agent-display.ts`
- Modify: `src/ui/styles.css`
- Modify: `src/domain/library.ts` only if `addCapture` cannot store empty `sourceText`
- Modify: `tests/unit/agent-display.test.ts`
- Modify: `tests/unit/library.test.ts`

**Interfaces:**

- Consumes: `runReadingAgent` with `mode: "find_pages"`, `recommendedPages`, `addCapture`, PrefabHost, approval card
- Produces: Find pages panel with topic field, Find pages button, shared model selector, chips, approval, cards, Add to library, Prefab. Ask panel no longer passes `mcpEnabled`.

- [ ] **Step 1: Write the failing tests**

Chip test: `describeToolCall("search_open_library", '{"query":"rag"}').label` is `Open Library`. Wikipedia label is gone.

Library test:

```typescript
it("adds a link-only recommendation without source text", () => {
  const library = addCapture(emptyLibrary(), {
    url: "https://example.com/rag",
    title: "RAG intro",
    sourceText: "",
  });
  expect(library.items[0]?.url).toBe("https://example.com/rag");
  expect(library.items[0]?.sourceText).toBe("");
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/unit/agent-display.test.ts tests/unit/library.test.ts`  
Expected: FAIL on Open Library label if the chip map is unchanged

- [ ] **Step 3: Implement the Find pages panel**

Place Find pages below Ask your library. Disable Find pages until MCP is enabled. On click, run `mode: "find_pages"` with the spec instruction and the typed topic. Reuse approval and Prefab on this panel only. Render `recommendedPages(steps)`. If length is 1 or 2, show `Fewer than three pages were found.` Each card has **Add to library**, which calls `addCapture` with empty `sourceText` and does not open a tab. Server-down copy stays `Start the local Python MCP server, then ask again.` Ask submit no longer lists MCP tools or shows research chips.

- [ ] **Step 4: Run unit tests, lint, typecheck, build**

Run: `npm run lint && npm run typecheck && npm test && npm run build`  
Expected: PASS

- [ ] **Step 5: Commit**

Wait for the owner to ask.

---

### Task 6: Review Focus tests

**Files:**

- Modify: `tests/unit/recommendations.test.ts`
- Modify: `tests/unit/agent.test.ts`
- Modify: `tests/unit/library.test.ts`
- Modify: `mcp-server/tests/test_contracts.py`

**Interfaces:**

- Consumes: Tasks 1–5
- Produces: tests for the five Review Focus lines

- [ ] **Step 1: Write the Review Focus tests**

1. Invented recommendation URL is dropped.
2. Ask with `mcpEnabled: true` does not call MCP.
3. Open Library fixture 404 returns the continue-from-web sentence.
4. Link-only add does not set `sourceKind` from fetched HTML; `sourceText` stays empty.
5. Find pages read-only run records the exact read-only sentence and `recommendedPages` can still return search URLs.

- [ ] **Step 2: Run those tests**

Run: `npx vitest run tests/unit/recommendations.test.ts tests/unit/agent.test.ts tests/unit/library.test.ts && npm run test:mcp`  
Expected: PASS

- [ ] **Step 3: Commit**

Wait for the owner to ask.

---

### Task 7: Docs and engineering contract

**Files:**

- Modify: `README.md`
- Modify: `AGENTS.md`
- Modify: `docs/ARCHITECTURE.md`
- Modify: `docs/PRODUCT.md`
- Modify: `docs/DEVELOPMENT.md`
- Modify: `docs/STACK.md`
- Modify: `docs/DELIVERY.md`
- Modify: `mcp-server/README.md`

**Interfaces:**

- Consumes: Find pages behavior, Open Library tool, start command
- Produces: docs that say Ask is library-only, Find pages needs the helper, Wikipedia is gone, Add to library is link-only

- [ ] **Step 1: Update the docs to match runtime behavior**

Replace Wikipedia MCP copy. Keep no-account, no-telemetry, no-sync. Document Find pages, Open Library, notebook path, and the venv start command.

- [ ] **Step 2: Run lint**

Run: `npm run lint`  
Expected: PASS

- [ ] **Step 3: Commit**

Wait for the owner to ask.

---

### Task 8: Deferred minors that still apply

**Files:**

- Modify only files required by remaining minors

**Interfaces:**

- Consumes: MCP ledger deferred minors
- Produces: fixes for items that still apply after Find pages

Still apply, unless already fixed:

- `.vitest/` gitignore
- unknown research mode fails open to write
- CGNAT `100.64.0.0/10` allowed
- Settings cannot turn local MCP off
- `docs/STACK.md` stale unit-test count
- `docs/HANDOFF.md` still describes the 0.1.1 film
- `mcp-chips.png` incomplete still, if that still remains in docs
- missing-file write errors say Nothing was read
- unknown `research_notes` actions skip approval

Drop Wikipedia-only leftovers. Do not reopen ruled start-command or sticky `--read-only` decisions.

- [ ] **Step 1: Fix the remaining applicable minors with tests where behavior changes**

- [ ] **Step 2: Run lint, typecheck, unit, MCP tests**

Run: `npm run lint && npm run typecheck && npm test && npm run test:mcp`  
Expected: PASS

- [ ] **Step 3: Commit**

Wait for the owner to ask.

---

### Task 9: Live demo, unpacked refresh, and full gates

**Files:**

- Modify: `scripts/capture-live-agent.mjs`
- Modify: `docs/DEMO.md`
- Modify: `artifacts/YOUTUBE.md`
- Modify: `marketing/video/` locally, still gitignored
- Modify: packaged `artifacts/` after a successful recut
- Copy build to `artifacts/readslot-chrome/`

**Interfaces:**

- Consumes: working Find pages, MCP server, Prefab host
- Produces: 60-second film that recaps Session 3, types a topic in Find pages, shows Search / Fetch page / Open Library / Notes / Dashboard, shows recommendation cards, Adds one page, shows Prefab, and shows the read-only write refusal

- [ ] **Step 1: Start the MCP server and run a live Find pages topic**

Use local Ollama if Groq/Gemini are unavailable. Do not print keys. Topic: `retrieval-augmented generation`. Confirm cards, Add to library, Prefab, and a second run in read-only mode showing the refusal.

- [ ] **Step 2: Recut, narrate, package, and refresh `artifacts/readslot-chrome`**

Keep the same unpacked folder. Do not uninstall. Keep the local library.

- [ ] **Step 3: Run the full gates**

Run: `npm run lint && npm run typecheck && npm test && npm run test:mcp && npm run build && PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npm run test:e2e`  
Expected: PASS

- [ ] **Step 4: Commit**

Wait for the owner to ask.

---

## Self-review

1. Spec coverage: Find pages box, Open Library, three cards, Add to library, Ask library-only, notebook gate, Prefab recommendations, short list, Open Library failure continue, 60-second film, deferred minors after redesign.
2. Review Focus items are pinned in Task 6.
3. Names used later match earlier Interfaces: `search_open_library`, `recommendedPages`, `mode: "find_pages"`.
4. The plan does not paste full tool implementations.

Plan complete. Implementation waits for owner review and an execution method.
