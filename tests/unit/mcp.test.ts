import { expect, it, vi } from "vitest";
import {
  callMcpTool,
  listMcpTools,
  mcpUnavailableMessage,
  MCP_URL,
} from "../../src/ai/mcp";

const SERVER_DOWN =
  "The local Python MCP server is not running. Ask the owner to start it, then call tools/list again. Do not invent internet facts, file contents, or a dashboard.";

type JsonRpcBody = {
  jsonrpc?: string;
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
};

function jsonResponse(result: unknown, id: number, sessionId = "session-1") {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
    headers: {
      "Content-Type": "application/json",
      "mcp-session-id": sessionId,
    },
  });
}

function sseResponse(result: unknown, id: number, sessionId = "session-1") {
  const payload = JSON.stringify({ jsonrpc: "2.0", id, result });
  return new Response(`event: message\ndata: ${payload}\n\n`, {
    headers: {
      "Content-Type": "text/event-stream",
      "mcp-session-id": sessionId,
    },
  });
}

function readBody(init?: RequestInit): JsonRpcBody {
  return JSON.parse(String(init?.body ?? "{}")) as JsonRpcBody;
}

function headerValue(init: RequestInit | undefined, name: string) {
  const headers = new Headers(init?.headers);
  return headers.get(name);
}

function mcpFetcher(options: {
  tools?: unknown[];
  callResult?: unknown;
  sse?: boolean;
  onRequest?: (
    url: string,
    init: RequestInit | undefined,
    body: JsonRpcBody,
  ) => void;
}) {
  const respond = options.sse ? sseResponse : jsonResponse;
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = readBody(init);
    options.onRequest?.(url, init, body);
    if (body.method === "initialize") {
      return respond(
        {
          protocolVersion: "2025-11-25",
          capabilities: {},
          serverInfo: { name: "ReadSlot", version: "0" },
        },
        body.id ?? 1,
      );
    }
    if (body.method === "notifications/initialized") {
      return new Response(null, {
        status: 202,
        headers: { "mcp-session-id": "session-1" },
      });
    }
    if (body.method === "tools/list") {
      return respond({ tools: options.tools ?? [] }, body.id ?? 2);
    }
    if (body.method === "tools/call") {
      return respond(options.callResult ?? {}, body.id ?? 3);
    }
    throw new Error(`Unexpected MCP method ${body.method ?? "none"}`);
  }) as unknown as typeof fetch;
}

it("lists discovered MCP tools from the local server", async () => {
  const methods: string[] = [];
  const fetcher = mcpFetcher({
    tools: [
      {
        name: "search_web",
        description: "Search",
        inputSchema: { type: "object" },
      },
    ],
    onRequest: (_url, _init, body) => {
      if (body.method) methods.push(body.method);
    },
  });
  await expect(listMcpTools(fetcher)).resolves.toEqual([
    { name: "search_web", description: "Search", schema: { type: "object" } },
  ]);
  expect(methods).toContain("initialize");
  expect(methods).toContain("tools/list");
});

it("lists tools from a FastMCP event-stream response", async () => {
  const fetcher = mcpFetcher({
    sse: true,
    tools: [
      {
        name: "fetch_page",
        description: "Fetch",
        inputSchema: {
          type: "object",
          properties: { url: { type: "string" } },
        },
      },
    ],
  });
  await expect(listMcpTools(fetcher)).resolves.toEqual([
    {
      name: "fetch_page",
      description: "Fetch",
      schema: { type: "object", properties: { url: { type: "string" } } },
    },
  ]);
});

it("returns a next-step error when the MCP server is down", async () => {
  const fetcher = vi.fn(async () => {
    throw new TypeError("Failed to fetch");
  }) as unknown as typeof fetch;
  const result = await callMcpTool(
    "search_web",
    { query: "RAG" },
    "write",
    fetcher,
  );
  expect(result.isError).toBe(true);
  expect(result.prefab).toBeNull();
  expect(result.text).toBe(
    "The local Python MCP server is not running. Ask the owner to start it, then call search_web again. Do not invent internet facts, file contents, or a dashboard.",
  );
});

it("tells the owner to start the MCP server", () => {
  expect(mcpUnavailableMessage()).toBe(
    "Start the local Python MCP server, then ask again.",
  );
});

it("throws a next-step error when listing tools and the MCP server is down", async () => {
  const fetcher = vi.fn(async () => {
    throw new TypeError("Failed to fetch");
  }) as unknown as typeof fetch;
  await expect(listMcpTools(fetcher)).rejects.toThrow(SERVER_DOWN);
});

it("parses tool text, Prefab structured content, and isError", async () => {
  const prefab = {
    $prefab: { version: "0.3" },
    view: { type: "Div", children: [] },
  };
  const fetcher = mcpFetcher({
    sse: true,
    callResult: {
      content: [{ type: "text", text: "Queued 0 pages (0 min)." }],
      isError: false,
      structuredContent: prefab,
    },
  });
  await expect(
    callMcpTool(
      "show_research_dashboard",
      { queueSnapshot: { queued: [], nextRead: null } },
      "write",
      fetcher,
    ),
  ).resolves.toEqual({
    text: "Queued 0 pages (0 min).",
    prefab,
    isError: false,
  });
});

it("keeps prefab null when structured content is not a Prefab payload", async () => {
  const fetcher = mcpFetcher({
    callResult: {
      content: [{ type: "text", text: "Title: Example" }],
      isError: false,
      structuredContent: { result: "Title: Example" },
    },
  });
  await expect(
    callMcpTool("search_web", { query: "RAG" }, "readonly", fetcher),
  ).resolves.toEqual({
    text: "Title: Example",
    prefab: null,
    isError: false,
  });
});

it("returns a tool error result without treating it as a transport failure", async () => {
  const fetcher = mcpFetcher({
    callResult: {
      content: [
        {
          type: "text",
          text: "research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry.",
        },
      ],
      isError: true,
    },
  });
  await expect(
    callMcpTool(
      "research_notes",
      { action: "create", key: "rag" },
      "readonly",
      fetcher,
    ),
  ).resolves.toEqual({
    text: "research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry.",
    prefab: null,
    isError: true,
  });
});

it("sends X-ReadSlot-Research-Mode on MCP tool calls", async () => {
  const seen: {
    url: string;
    mode: string | null;
    authorization: string | null;
    method?: string;
    body: string;
  }[] = [];
  const fetcher = mcpFetcher({
    callResult: {
      content: [{ type: "text", text: "ok" }],
      isError: false,
    },
    onRequest: (url, init, body) => {
      seen.push({
        url,
        mode: headerValue(init, "X-ReadSlot-Research-Mode"),
        authorization: headerValue(init, "Authorization"),
        method: body.method,
        body: String(init?.body ?? ""),
      });
    },
  });
  await callMcpTool("search_web", { query: "RAG" }, "readonly", fetcher);
  const toolCall = seen.find((entry) => entry.method === "tools/call");
  expect(toolCall?.url).toBe(MCP_URL);
  expect(toolCall?.mode).toBe("readonly");
  expect(seen.every((entry) => entry.url === MCP_URL)).toBe(true);
  expect(seen.every((entry) => entry.authorization === null)).toBe(true);
  expect(seen.every((entry) => !/api[_-]?key|Bearer /i.test(entry.body))).toBe(
    true,
  );
});
