import { afterEach, expect, it, vi } from "vitest";
import { addCapture, emptyLibrary } from "../../src/domain/library";
import { runReadingAgent } from "../../src/ai/agent";
import { callMcpTool, listMcpTools } from "../../src/ai/mcp";
import { recommendedPages } from "../../src/ui/recommendations";

vi.mock("../../src/ai/mcp", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/ai/mcp")>();
  return {
    ...actual,
    listMcpTools: vi.fn(),
    callMcpTool: vi.fn(),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.mocked(listMcpTools).mockReset();
  vi.mocked(callMcpTool).mockReset();
});

const FIND_PAGES_PROMPT =
  "Find three pages to read about retrieval-augmented generation. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.";

const OWNER_REFUSED =
  "The owner refused this research write. Nothing was written. Continue with read tools or answer from what is already saved.";

const OPEN_LIBRARY_FAILED =
  "The Open Library search failed. Nothing was saved. Continue from the web search results. Do not invent books.";

const READONLY_WRITE_ERROR =
  "research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry.";

const MCP_TOOLS = [
  {
    name: "search_web",
    description: "Search the public web.",
    schema: { type: "object", required: ["query"] },
  },
  {
    name: "fetch_page",
    description: "Fetch one public HTTPS page.",
    schema: { type: "object", required: ["url"] },
  },
  {
    name: "search_open_library",
    description: "Search Open Library.",
    schema: { type: "object", required: ["query"] },
  },
  {
    name: "research_notes",
    description: "Read or write the research notebook.",
    schema: { type: "object", required: ["action"] },
  },
  {
    name: "show_research_dashboard",
    description: "Show a Prefab research dashboard.",
    schema: { type: "object" },
  },
];

function mockDiscoveredMcp() {
  vi.mocked(listMcpTools).mockResolvedValue(MCP_TOOLS);
  vi.mocked(callMcpTool).mockResolvedValue({
    text: "Public search results for retrieval-augmented generation.",
    prefab: null,
    isError: false,
  });
}

function toolStep(tool: string, argumentsJson: string, thought: string) {
  return JSON.stringify({
    thought,
    action: "tool",
    tool,
    argumentsJson,
    answer: "",
  });
}

function finalStep(answer: string, thought = "The tools returned enough.") {
  return JSON.stringify({
    thought,
    action: "final",
    tool: "",
    argumentsJson: "{}",
    answer,
  });
}

function findPagesToolSteps() {
  return [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Look up Open Library.",
    ),
    toolStep(
      "research_notes",
      '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
      "Save a research brief.",
    ),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
  ];
}

function sse(content: string) {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`,
          ),
        );
        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

it("calls the model again with the tool result and shows each step", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  library.items[0]!.estimatedMinutes = 12;
  const bodies: string[] = [];
  const replies = [
    JSON.stringify({
      thought: "I need the queued minute total from the shelf.",
      action: "tool",
      tool: "sum_reading_minutes",
      argumentsJson: '{"status":"queued"}',
      answer: "",
    }),
    JSON.stringify({
      thought: "The tool returned 12 minutes.",
      action: "final",
      tool: "",
      argumentsJson: "{}",
      answer: "Queued pages add up to 12 minutes.",
    }),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return sse(replies.shift() ?? "");
    }),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: "How many queued minutes do I have?",
    library,
  });

  expect(run.answer).toBe("Queued pages add up to 12 minutes.");
  expect(run.steps).toHaveLength(2);
  expect(run.steps[0]?.tool).toBe("sum_reading_minutes");
  expect(run.steps[0]?.result).toContain('"totalMinutes":12');
  expect(bodies).toHaveLength(2);
  expect(bodies[1]).toContain("How many queued minutes do I have?");
  expect(bodies[1]).toContain("sum_reading_minutes");
  expect(bodies[1]).toContain("totalMinutes");
  expect(library.items[0]?.status).toBe("queued");
});

it("refuses a final answer until the asked tools have run", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  library.items[0]!.estimatedMinutes = 12;
  const replies = [
    JSON.stringify({
      thought: "I can answer from memory.",
      action: "final",
      tool: "",
      argumentsJson: "{}",
      answer: "You have 12 minutes.",
    }),
    JSON.stringify({
      thought: "I need the queued minute total.",
      action: "tool",
      tool: "sum_reading_minutes",
      argumentsJson: '{"status":"queued"}',
      answer: "",
    }),
    JSON.stringify({
      thought: "The tool returned 12 minutes.",
      action: "final",
      tool: "",
      argumentsJson: "{}",
      answer: "Queued pages add up to 12 minutes.",
    }),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: "How many queued minutes do I have?",
    library,
  });

  expect(run.answer).toBe("Queued pages add up to 12 minutes.");
  expect(run.steps.map((step) => step.tool)).toEqual([
    "sum_reading_minutes",
    null,
  ]);
});

it("reads a Groq agent step from reasoning when content is empty", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  library.items[0]!.estimatedMinutes = 12;
  const encoder = new TextEncoder();
  const replies = [
    {
      content: "",
      reasoning:
        'Plan: {"thought":"Need the queued minute total.","action":"tool","tool":"sum_reading_minutes","argumentsJson":"{\\"status\\":\\"queued\\"}","answer":""}',
    },
    {
      content:
        '{"thought":"The tool returned 12 minutes.","action":"final","tool":"","argumentsJson":"{}","answer":"Queued pages add up to 12 minutes."}',
      reasoning: "",
    },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      const reply = replies.shift() ?? { content: "", reasoning: "" };
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ choices: [{ delta: reply }] })}\n\n`,
              ),
            );
            controller.enqueue(encoder.encode("data: [DONE]\n\n"));
            controller.close();
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: "How many queued minutes do I have?",
    library,
  });
  expect(run.steps[0]?.tool).toBe("sum_reading_minutes");
  expect(run.answer).toBe("Queued pages add up to 12 minutes.");
});

it("runs the local tool loop through Ollama without a session key", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  library.items[0]!.estimatedMinutes = 12;
  const replies = [
    JSON.stringify({
      thought: "I need the queued minute total.",
      action: "tool",
      tool: "sum_reading_minutes",
      argumentsJson: '{"status":"queued"}',
      answer: "",
    }),
    JSON.stringify({
      thought: "The tool returned 12 minutes.",
      action: "final",
      tool: "",
      argumentsJson: "{}",
      answer: "Queued pages add up to 12 minutes.",
    }),
  ];
  const fetcher = vi.fn(async (url: string) => {
    expect(url).toBe("http://127.0.0.1:11434/api/chat");
    const content = replies.shift() ?? "";
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              `${JSON.stringify({ message: { content }, done: true })}\n`,
            ),
          );
          controller.close();
        },
      }),
    );
  });
  vi.stubGlobal("fetch", fetcher);

  const run = await runReadingAgent({
    provider: "ollama",
    key: "",
    question: "How many queued minutes do I have?",
    library,
  });

  expect(run.model).toBe("llama3.2");
  expect(run.answer).toBe("Queued pages add up to 12 minutes.");
  expect(run.steps[0]?.tool).toBe("sum_reading_minutes");
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("asks again when the final answer is a JSON dump", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  library.items[0]!.estimatedMinutes = 12;
  const replies = [
    JSON.stringify({
      thought: "I need the queued minute total.",
      action: "tool",
      tool: "sum_reading_minutes",
      argumentsJson: '{"status":"queued"}',
      answer: "",
    }),
    JSON.stringify({
      thought: "Here is the raw result.",
      action: "final",
      tool: "",
      argumentsJson: "{}",
      answer: '[{"totalMinutes":12}]',
    }),
    JSON.stringify({
      thought: "The tool returned 12 minutes.",
      action: "final",
      tool: "",
      argumentsJson: "{}",
      answer: "Queued pages add up to 12 minutes.",
    }),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: "How many queued minutes do I have?",
    library,
  });

  expect(run.answer).toBe("Queued pages add up to 12 minutes.");
});

it("asks for a session key before calling a model", async () => {
  await expect(
    runReadingAgent({
      provider: "groq",
      key: " ",
      question: "What should I read?",
      library: emptyLibrary(),
    }),
  ).rejects.toThrow("Add a Groq or Gemini key");
});

it("does not call MCP tools for Ask your library", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  mockDiscoveredMcp();
  const onPrefab = vi.fn();
  const bodies: string[] = [];
  const replies = [
    toolStep("search_web", '{"query":"queued pages"}', "Search the web."),
    toolStep("list_saved_pages", '{"status":"queued"}', "List queued pages."),
    finalStep("Queue notes is saved in the library."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return sse(replies.shift() ?? "");
    }),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: "List my queued pages.",
    library,
    mcpEnabled: true,
    onPrefab,
  });

  expect(listMcpTools).not.toHaveBeenCalled();
  expect(callMcpTool).not.toHaveBeenCalled();
  expect(onPrefab).not.toHaveBeenCalled();
  expect(run.steps[0]?.tool).toBe("search_web");
  expect(run.steps[0]?.result).toContain("Unknown tool");
  expect(run.steps[1]?.tool).toBe("list_saved_pages");
  expect(run.answer).toBe("Queue notes is saved in the library.");
  expect(bodies[0]).toContain("list_saved_pages");
  expect(bodies[0]).not.toContain("search_web");
  expect(bodies[0]).not.toContain("search_open_library");
  expect(bodies[0]).not.toContain("show_research_dashboard");
});

it("calls a discovered MCP tool and keeps the library unchanged", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  mockDiscoveredMcp();
  const bodies: string[] = [];
  const replies = [
    ...findPagesToolSteps(),
    finalStep(
      "Search found public pages about retrieval-augmented generation.",
    ),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return sse(replies.shift() ?? "");
    }),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library,
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(listMcpTools).toHaveBeenCalled();
  expect(callMcpTool).toHaveBeenCalledWith(
    "search_web",
    { query: "retrieval-augmented generation" },
    "write",
  );
  expect(run.steps[0]?.tool).toBe("search_web");
  expect(run.steps[0]?.result).toContain(
    "Public search results for retrieval-augmented generation.",
  );
  expect(bodies[0]).toContain("search_web");
  expect(bodies[0]).toContain("search_open_library");
  expect(bodies[0]).toContain("query");
  expect(bodies[0]).not.toContain("get_wikipedia_summary");
  expect(bodies[0]).not.toContain("Wikipedia");
  expect(bodies[0]).not.toContain("list_saved_pages");
  expect(library.items).toHaveLength(1);
  expect(library.items[0]?.status).toBe("queued");
});

it("requires Find pages MCP tools to have been called", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  mockDiscoveredMcp();
  const bodies: string[] = [];
  const replies = [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search.",
    ),
    finalStep("I already know retrieval-augmented generation."),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Look up Open Library.",
    ),
    toolStep(
      "research_notes",
      '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
      "Save the brief.",
    ),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
    finalStep(
      "The research brief and queued pages are ready in the dashboard summary.",
    ),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return sse(replies.shift() ?? "");
    }),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library,
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(bodies[2]).toContain("Do not answer yet. Call these tools first:");
  expect(bodies[2]).toContain("fetch_page");
  expect(bodies[2]).toContain("search_open_library");
  expect(bodies[2]).toContain("research_notes");
  expect(bodies[2]).toContain("show_research_dashboard");
  expect(bodies[2]).not.toContain("get_wikipedia_summary");
  expect(bodies[2]).not.toContain("list_saved_pages");
  expect(bodies[2]).not.toContain("choose_next_read");
  expect(run.answer).toBe(
    "The research brief and queued pages are ready in the dashboard summary.",
  );
  expect(library.items).toHaveLength(1);
});

it("counts a failed Open Library call as called", async () => {
  mockDiscoveredMcp();
  vi.mocked(callMcpTool).mockImplementation(async (name) => {
    if (name === "search_open_library")
      return {
        text: OPEN_LIBRARY_FAILED,
        prefab: null,
        isError: true,
      };
    return {
      text: "Public search results for retrieval-augmented generation.",
      prefab: null,
      isError: false,
    };
  });
  const replies = [
    ...findPagesToolSteps(),
    finalStep(
      "Open Library failed, so the pages come from the web search results.",
    ),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(run.steps.map((step) => step.tool)).toEqual([
    "search_web",
    "fetch_page",
    "search_open_library",
    "research_notes",
    "show_research_dashboard",
    null,
  ]);
  expect(run.steps[2]?.failed).toBe(true);
  expect(run.steps[2]?.result).toContain(
    "Continue from the web search results. Do not invent books.",
  );
  expect(run.answer).toBe(
    "Open Library failed, so the pages come from the web search results.",
  );
});

it("still finishes Find pages from web results after Open Library fails", async () => {
  mockDiscoveredMcp();
  vi.mocked(callMcpTool).mockImplementation(async (name) => {
    if (name === "search_web")
      return {
        text: "Title: RAG intro\nURL: https://example.com/rag-search\nSnippet: Notes.",
        prefab: null,
        isError: false,
      };
    if (name === "search_open_library")
      return {
        text: OPEN_LIBRARY_FAILED,
        prefab: null,
        isError: true,
      };
    return {
      text: "Public search results for retrieval-augmented generation.",
      prefab: null,
      isError: false,
    };
  });
  const replies = [
    ...findPagesToolSteps(),
    finalStep(
      "Open Library failed, so the pages come from the web search results.",
    ),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(run.steps[2]?.failed).toBe(true);
  expect(run.steps[2]?.result).toBe(OPEN_LIBRARY_FAILED);
  expect(run.answer).toBe(
    "Open Library failed, so the pages come from the web search results.",
  );
  expect(recommendedPages(run.steps).map((page) => page.url)).toContain(
    "https://example.com/rag-search",
  );
});

it("does not write when the owner refuses approval", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  mockDiscoveredMcp();
  const approveWrite = vi.fn(async () => false);
  const replies = [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Look up Open Library.",
    ),
    toolStep(
      "research_notes",
      '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
      "Save a research brief.",
    ),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
    finalStep("The research brief was not saved."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library,
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite,
  });

  expect(approveWrite).toHaveBeenCalledWith({
    tool: "research_notes",
    argumentsJson:
      '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
  });
  expect(callMcpTool).not.toHaveBeenCalledWith(
    "research_notes",
    expect.anything(),
    expect.anything(),
  );
  expect(run.steps[3]?.result).toBe(OWNER_REFUSED);
  expect(run.answer).toBe("The research brief was not saved.");
  expect(library.items).toHaveLength(1);
});

it("throws the listMcpTools server-down error when listing fails", async () => {
  mockDiscoveredMcp();
  vi.mocked(listMcpTools).mockRejectedValue(
    new Error(
      "The local Python MCP server is not running. Ask the owner to start it, then call tools/list again. Do not invent internet facts, file contents, or a dashboard.",
    ),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(finalStep("Invented dashboard."))),
  );

  await expect(
    runReadingAgent({
      provider: "groq",
      key: "test-key",
      question: FIND_PAGES_PROMPT,
      library: emptyLibrary(),
      mode: "find_pages",
      mcpEnabled: true,
      researchMode: "readonly",
    }),
  ).rejects.toThrow("then call tools/list again");
});

it("does not call MCP for an unknown tool name", async () => {
  mockDiscoveredMcp();
  const replies = [
    toolStep("invent_facts", "{}", "Guess the answer."),
    ...findPagesToolSteps(),
    finalStep("I could not use that tool."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(callMcpTool).not.toHaveBeenCalledWith(
    "invent_facts",
    expect.anything(),
    expect.anything(),
  );
  expect(run.steps[0]?.result).toContain("invent_facts");
  expect(run.steps[0]?.result).toContain("search_web");
  expect(run.steps[0]?.result).not.toContain("list_saved_pages");
});

it("calls MCP for a read-only research write without asking approval", async () => {
  const library = emptyLibrary();
  mockDiscoveredMcp();
  vi.mocked(callMcpTool).mockImplementation(async (name) => {
    if (name === "search_web")
      return {
        text: "Title: RAG intro\nURL: https://example.com/rag-search\nSnippet: Notes.",
        prefab: null,
        isError: false,
      };
    if (name === "research_notes")
      return {
        text: READONLY_WRITE_ERROR,
        prefab: null,
        isError: true,
      };
    return {
      text: "Public search results for retrieval-augmented generation.",
      prefab: null,
      isError: false,
    };
  });
  const approveWrite = vi.fn(async () => true);
  const replies = [
    ...findPagesToolSteps(),
    finalStep("The notebook stayed unchanged in read-only mode."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library,
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "readonly",
    approveWrite,
  });

  expect(approveWrite).not.toHaveBeenCalled();
  expect(callMcpTool).toHaveBeenCalledWith(
    "research_notes",
    {
      action: "create",
      key: "rag",
      title: "RAG brief",
      summary: "Three pages.",
    },
    "readonly",
  );
  expect(run.steps[3]?.result).toBe(READONLY_WRITE_ERROR);
  expect(run.steps[3]?.failed).toBe(true);
  expect(run.answer).toBe("The notebook stayed unchanged in read-only mode.");
  expect(recommendedPages(run.steps).map((page) => page.url)).toContain(
    "https://example.com/rag-search",
  );
  expect(library.items).toHaveLength(0);
});

it("refuses a write when approval is missing in write mode", async () => {
  mockDiscoveredMcp();
  const replies = [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Look up Open Library.",
    ),
    toolStep(
      "research_notes",
      '{"action":"delete","id":"brief-1"}',
      "Delete the brief.",
    ),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
    finalStep("Nothing was deleted."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
  });

  expect(callMcpTool).not.toHaveBeenCalledWith(
    "research_notes",
    expect.anything(),
    expect.anything(),
  );
  expect(run.steps[3]?.result).toBe(OWNER_REFUSED);
  expect(run.answer).toBe("Nothing was deleted.");
});

it("requires approval for an unknown research_notes action", async () => {
  mockDiscoveredMcp();
  const approveWrite = vi.fn(async () => false);
  const replies = [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Look up Open Library.",
    ),
    toolStep(
      "research_notes",
      '{"action":"upsert","key":"rag"}',
      "Upsert the brief.",
    ),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
    finalStep("The unknown notebook action was not approved."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite,
  });

  expect(approveWrite).toHaveBeenCalledWith({
    tool: "research_notes",
    argumentsJson: '{"action":"upsert","key":"rag"}',
  });
  expect(callMcpTool).not.toHaveBeenCalledWith(
    "research_notes",
    expect.anything(),
    expect.anything(),
  );
  expect(run.steps[3]?.result).toBe(OWNER_REFUSED);
  expect(run.answer).toBe("The unknown notebook action was not approved.");
});

it("does not require approval for research_notes read or list", async () => {
  mockDiscoveredMcp();
  const approveWrite = vi.fn(async () => true);
  const replies = [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Look up Open Library.",
    ),
    toolStep("research_notes", '{"action":"list"}', "List saved briefs."),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
    finalStep("The notebook list was read without a write approval."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite,
  });

  expect(approveWrite).not.toHaveBeenCalled();
  expect(callMcpTool).toHaveBeenCalledWith(
    "research_notes",
    { action: "list" },
    "write",
  );
  expect(run.answer).toBe(
    "The notebook list was read without a write approval.",
  );
});

it("passes dashboard prefab to onPrefab and shows the text summary", async () => {
  mockDiscoveredMcp();
  const prefab = { $prefab: { type: "Card" } };
  vi.mocked(callMcpTool).mockImplementation(async (name) => {
    if (name === "show_research_dashboard")
      return {
        text: "Dashboard mixes the RAG brief with queued pages.",
        prefab,
        isError: false,
      };
    return {
      text: "Public search results for retrieval-augmented generation.",
      prefab: null,
      isError: false,
    };
  });
  const onPrefab = vi.fn();
  const replies = [
    ...findPagesToolSteps(),
    finalStep("The dashboard summary is ready."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
    onPrefab,
  });

  expect(onPrefab).toHaveBeenCalledWith(prefab);
  expect(run.steps[4]?.result).toBe(
    "Dashboard mixes the RAG brief with queued pages.",
  );
});

it("accepts a queue snapshot longer than 2000 characters", async () => {
  mockDiscoveredMcp();
  const snapshot = `{"queue":"${"q".repeat(2500)}"}`;
  const replies = [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Look up Open Library.",
    ),
    toolStep(
      "research_notes",
      '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
      "Save a research brief.",
    ),
    toolStep("show_research_dashboard", snapshot, "Show the dashboard."),
    finalStep("The dashboard summary is ready."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(callMcpTool).toHaveBeenCalled();
  expect(run.steps[4]?.tool).toBe("show_research_dashboard");
});

it("injects a read-only queue snapshot into the dashboard tool", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/secret-notes",
    title: "Queue notes",
    sourceText: "PRIVATE-SOURCE-TEXT",
  });
  library.items[0]!.estimatedMinutes = 12;
  library.items[0]!.topics = ["Focus"];
  library.items[0]!.dueAt = "2026-12-20T09:00:00.000Z";
  library.items[0]!.notes = "PRIVATE-NOTES";
  mockDiscoveredMcp();
  const replies = [
    ...findPagesToolSteps(),
    finalStep("The dashboard summary is ready."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library,
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(callMcpTool).toHaveBeenCalledWith(
    "show_research_dashboard",
    {
      queueSnapshot: {
        queued: [
          {
            title: "Queue notes",
            topics: ["Focus"],
            estimatedMinutes: 12,
            dueAt: "2026-12-20T09:00:00.000Z",
          },
        ],
        nextRead: { title: "Queue notes", estimatedMinutes: 12 },
        recommendations: [
          {
            title: "example.com",
            url: "https://example.com/rag",
            reason: "Fetched page",
          },
        ],
      },
    },
    "write",
  );
  const dashboardCall = vi
    .mocked(callMcpTool)
    .mock.calls.find((call) => call[0] === "show_research_dashboard");
  const snapshotJson = JSON.stringify(dashboardCall?.[1] ?? {});
  expect(snapshotJson).not.toContain("PRIVATE-NOTES");
  expect(snapshotJson).not.toContain("PRIVATE-SOURCE-TEXT");
  expect(snapshotJson).not.toContain("https://example.com/secret-notes");
  expect(snapshotJson).not.toContain("test-key");
  expect(library.items[0]?.notes).toBe("PRIVATE-NOTES");
});

it("stops after 12 steps without a final answer", async () => {
  const replies = Array.from({ length: 12 }, () =>
    toolStep("sum_reading_minutes", '{"status":"queued"}', "Need the total."),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  await expect(
    runReadingAgent({
      provider: "groq",
      key: "test-key",
      question: "How many queued minutes do I have?",
      library: emptyLibrary(),
    }),
  ).rejects.toThrow(
    "The reading agent stopped after 12 steps without a final answer. Nothing in the library was changed.",
  );
});

it("stops a Find pages run after 12 steps without a final answer", async () => {
  mockDiscoveredMcp();
  const replies = Array.from({ length: 12 }, () =>
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Need more search results.",
    ),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  await expect(
    runReadingAgent({
      provider: "groq",
      key: "test-key",
      question: FIND_PAGES_PROMPT,
      library: emptyLibrary(),
      mode: "find_pages",
      mcpEnabled: true,
      researchMode: "readonly",
    }),
  ).rejects.toThrow(
    "The reading agent stopped after 12 steps without a final answer. Nothing in the library was changed.",
  );
});

it("asks Gemini for 2500 output tokens", async () => {
  const bodies: string[] = [];
  const encoder = new TextEncoder();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  candidates: [
                    {
                      content: {
                        parts: [
                          {
                            text: finalStep(
                              "Queued pages add up from the saved estimates.",
                            ),
                          },
                        ],
                      },
                    },
                  ],
                })}\n\n`,
              ),
            );
            controller.close();
          },
        }),
        { headers: { "Content-Type": "text/event-stream" } },
      );
    }),
  );

  await runReadingAgent({
    provider: "gemini",
    key: "test-key",
    question: "Summarize what I saved.",
    library: emptyLibrary(),
  });

  expect(bodies[0]).toContain('"maxOutputTokens":2500');
});

it("asks the model to retry an MCP tool that omitted required arguments", async () => {
  mockDiscoveredMcp();
  const bodies: string[] = [];
  const replies = [
    toolStep("search_open_library", "{}", "Look up Open Library."),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Retry Open Library with a query.",
    ),
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "research_notes",
      '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
      "Save a research brief.",
    ),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
    finalStep("Open Library lists books about retrieval-augmented generation."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return sse(replies.shift() ?? "");
    }),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(callMcpTool).toHaveBeenCalledWith(
    "search_open_library",
    { query: "retrieval-augmented generation" },
    "write",
  );
  expect(run.steps[0]?.result).toBe(
    "search_open_library needs query. Nothing was run. Call search_open_library with query, then retry.",
  );
  expect(bodies[1]).toContain("search_open_library needs query");
  expect(run.answer).toBe(
    "Open Library lists books about retrieval-augmented generation.",
  );
});

it("does not finish Find pages after a missing-argument Open Library step", async () => {
  mockDiscoveredMcp();
  const bodies: string[] = [];
  const replies = [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep("search_open_library", "{}", "Look up Open Library."),
    toolStep(
      "research_notes",
      '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
      "Save a research brief.",
    ),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
    finalStep("I can finish without a real Open Library call."),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Retry Open Library with a query.",
    ),
    finalStep("Open Library lists books about retrieval-augmented generation."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return sse(replies.shift() ?? "");
    }),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(callMcpTool).not.toHaveBeenCalledWith(
    "search_open_library",
    {},
    expect.anything(),
  );
  expect(run.steps[2]?.result).toBe(
    "search_open_library needs query. Nothing was run. Call search_open_library with query, then retry.",
  );
  expect(bodies[6]).toContain("Do not answer yet. Call these tools first:");
  expect(bodies[6]).toContain("search_open_library");
  expect(callMcpTool).toHaveBeenCalledWith(
    "search_open_library",
    { query: "retrieval-augmented generation" },
    "write",
  );
  expect(run.answer).toBe(
    "Open Library lists books about retrieval-augmented generation.",
  );
});

it("sends model-ranked tool-backed recommendations in the dashboard snapshot", async () => {
  mockDiscoveredMcp();
  vi.mocked(callMcpTool).mockImplementation(async (name) => {
    if (name === "search_web")
      return {
        text: [
          "Title: Search one\nURL: https://example.com/one\nSnippet: First.",
          "Title: Search two\nURL: https://example.com/two\nSnippet: Second.",
          "Title: Search three\nURL: https://example.com/three\nSnippet: Third.",
        ].join("\n"),
        prefab: null,
        isError: false,
      };
    if (name === "search_open_library")
      return {
        text: [
          "Title: Retrieval Book | Author: Ada | Year: 2020 | URL: https://openlibrary.org/works/OL1W",
          "Title: Ranking Notes | Author: Lin | Year: 2021 | URL: https://openlibrary.org/works/OL2W",
        ].join("\n"),
        prefab: null,
        isError: false,
      };
    return {
      text: "Public search results for retrieval-augmented generation.",
      prefab: null,
      isError: false,
    };
  });
  const replies = [
    toolStep(
      "search_web",
      '{"query":"retrieval-augmented generation"}',
      "Search the web.",
    ),
    toolStep(
      "fetch_page",
      '{"url":"https://example.com/rag"}',
      "Fetch a public page.",
    ),
    toolStep(
      "search_open_library",
      '{"query":"retrieval-augmented generation"}',
      "Look up Open Library.",
    ),
    toolStep(
      "research_notes",
      '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
      "Use https://openlibrary.org/works/OL2W, Retrieval Book, and https://example.com/two.",
    ),
    toolStep("show_research_dashboard", "{}", "Show the dashboard."),
    finalStep("The dashboard summary is ready."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(callMcpTool).toHaveBeenCalledWith(
    "show_research_dashboard",
    {
      queueSnapshot: {
        queued: [],
        nextRead: null,
        recommendations: [
          {
            title: "Ranking Notes",
            url: "https://openlibrary.org/works/OL2W",
            reason: "From Open Library",
          },
          {
            title: "Retrieval Book",
            url: "https://openlibrary.org/works/OL1W",
            reason: "From Open Library",
          },
          {
            title: "Search two",
            url: "https://example.com/two",
            reason: "From web search",
          },
        ],
      },
    },
    "write",
  );
});

it("truncates long tool results before sending them back to the model", async () => {
  mockDiscoveredMcp();
  vi.mocked(callMcpTool).mockImplementation(async (name) => {
    if (name === "fetch_page")
      return {
        text: `Public page text ${"RAG ".repeat(2_000)}`,
        prefab: null,
        isError: false,
      };
    return {
      text: "Public search results for retrieval-augmented generation.",
      prefab: null,
      isError: false,
    };
  });
  const bodies: string[] = [];
  const replies = [
    ...findPagesToolSteps(),
    finalStep("The fetched page describes retrieval-augmented generation."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(String(init?.body ?? ""));
      return sse(replies.shift() ?? "");
    }),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(run.steps[1]?.result?.length).toBeGreaterThan(4_000);
  expect(bodies[2]).toContain("[Tool result truncated for the model.]");
  expect(bodies[2]).not.toContain("RAG ".repeat(2_000));
});

it("counts a failed page fetch as called", async () => {
  mockDiscoveredMcp();
  vi.mocked(callMcpTool).mockImplementation(async (name) => {
    if (name === "fetch_page")
      return {
        text: "The page could not be fetched. Nothing was saved. Try another public HTTPS URL from the search results.",
        prefab: null,
        isError: true,
      };
    return {
      text: "Public search results for retrieval-augmented generation.",
      prefab: null,
      isError: false,
    };
  });
  const replies = [
    ...findPagesToolSteps(),
    finalStep("The search results still name pages to read."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  const run = await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(run.steps[1]?.failed).toBe(true);
  expect(run.answer).toBe("The search results still name pages to read.");
});

it("sends tool-backed recommendations in the dashboard snapshot", async () => {
  mockDiscoveredMcp();
  vi.mocked(callMcpTool).mockImplementation(async (name) => {
    if (name === "search_web")
      return {
        text: "Title: RAG intro\nURL: https://example.com/rag-search\nSnippet: Notes.",
        prefab: null,
        isError: false,
      };
    if (name === "search_open_library")
      return {
        text: "Title: Retrieval Book | Author: Ada | Year: 2020 | URL: https://openlibrary.org/works/OL1W",
        prefab: null,
        isError: false,
      };
    return {
      text: "Public search results for retrieval-augmented generation.",
      prefab: null,
      isError: false,
    };
  });
  const replies = [
    ...findPagesToolSteps(),
    finalStep("The dashboard summary is ready."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library: emptyLibrary(),
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(callMcpTool).toHaveBeenCalledWith(
    "show_research_dashboard",
    {
      queueSnapshot: {
        queued: [],
        nextRead: null,
        recommendations: [
          {
            title: "RAG intro",
            url: "https://example.com/rag-search",
            reason: "From web search",
          },
          {
            title: "example.com",
            url: "https://example.com/rag",
            reason: "Fetched page",
          },
          {
            title: "Retrieval Book",
            url: "https://openlibrary.org/works/OL1W",
            reason: "From Open Library",
          },
        ],
      },
    },
    "write",
  );
});

it("fills the dashboard next read from the library before choose_next_read", async () => {
  const library = emptyLibrary();
  addCapture(library, {
    url: "https://example.com/queue-notes",
    title: "Queue notes",
    sourceText: "A short local note.",
  });
  library.items[0]!.estimatedMinutes = 12;
  library.items[0]!.dueAt = "2026-12-20T09:00:00.000Z";
  mockDiscoveredMcp();
  const replies = [
    ...findPagesToolSteps(),
    finalStep("The dashboard summary is ready."),
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => sse(replies.shift() ?? "")),
  );

  await runReadingAgent({
    provider: "groq",
    key: "test-key",
    question: FIND_PAGES_PROMPT,
    library,
    mode: "find_pages",
    mcpEnabled: true,
    researchMode: "write",
    approveWrite: async () => true,
  });

  expect(callMcpTool).toHaveBeenCalledWith(
    "show_research_dashboard",
    {
      queueSnapshot: {
        queued: [
          {
            title: "Queue notes",
            topics: [],
            estimatedMinutes: 12,
            dueAt: "2026-12-20T09:00:00.000Z",
          },
        ],
        nextRead: { title: "Queue notes", estimatedMinutes: 12 },
        recommendations: [
          {
            title: "example.com",
            url: "https://example.com/rag",
            reason: "Fetched page",
          },
        ],
      },
    },
    "write",
  );
});
