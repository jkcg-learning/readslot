import { readSse } from "./sse";

/** Local FastMCP HTTP endpoint on this computer. */
export const MCP_URL = "http://127.0.0.1:8765/mcp";

/** Host permission needed before the side panel may call the local MCP server. */
export const MCP_ORIGIN = "http://127.0.0.1/*";

/** Owner-facing panel copy when local MCP is enabled and the server is down. */
export function mcpUnavailableMessage() {
  return "Start the local Python MCP server, then ask again.";
}

/** Research notebook access chosen by the side panel for this Ask session. */
export type ResearchMode = "readonly" | "write";

/** One tool discovered from the local MCP server. */
export type McpTool = {
  name: string;
  description: string;
  schema: Record<string, unknown>;
};

/** Flattened MCP tool result for the agent loop and Prefab host. */
export type McpCallResult = {
  text: string;
  prefab: unknown | null;
  isError: boolean;
};

const PROTOCOL_VERSION = "2025-11-25";
const CLIENT_INFO = { name: "readslot", version: "0.1.2" };

type McpSession = {
  id: string | null;
  protocolVersion: string;
  nextId: number;
};

type JsonRpcSuccess = {
  result?: unknown;
  error?: { message?: string };
};

/** Discover tools from the local Python MCP server. */
export async function listMcpTools(
  fetcher: typeof fetch = fetch,
): Promise<McpTool[]> {
  try {
    const session = await openSession(fetcher);
    const result = await rpc(fetcher, session, "tools/list", {});
    return parseTools(result);
  } catch (failure) {
    if (isUnreachable(failure))
      throw new Error(serverDownMessage("tools/list"), { cause: failure });
    throw failure;
  }
}

/** Call one discovered MCP tool and keep Prefab structured content separate. */
export async function callMcpTool(
  name: string,
  args: unknown,
  mode: ResearchMode,
  fetcher: typeof fetch = fetch,
): Promise<McpCallResult> {
  try {
    const session = await openSession(fetcher, mode);
    const result = await rpc(
      fetcher,
      session,
      "tools/call",
      { name, arguments: args ?? {} },
      mode,
    );
    return parseCallResult(result);
  } catch (failure) {
    if (isUnreachable(failure))
      return {
        text: serverDownMessage(name),
        prefab: null,
        isError: true,
      };
    throw failure;
  }
}

function serverDownMessage(tool: string) {
  return `The local Python MCP server is not running. Ask the owner to start it, then call ${tool} again. Do not invent internet facts, file contents, or a dashboard.`;
}

function isUnreachable(failure: unknown) {
  return failure instanceof TypeError;
}

async function openSession(
  fetcher: typeof fetch,
  mode?: ResearchMode,
): Promise<McpSession> {
  const session: McpSession = {
    id: null,
    protocolVersion: PROTOCOL_VERSION,
    nextId: 1,
  };
  const result = await rpc(
    fetcher,
    session,
    "initialize",
    {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: CLIENT_INFO,
    },
    mode,
  );
  const negotiated = readProtocolVersion(result);
  if (negotiated) session.protocolVersion = negotiated;
  await notify(fetcher, session, "notifications/initialized", mode);
  return session;
}

async function rpc(
  fetcher: typeof fetch,
  session: McpSession,
  method: string,
  params: Record<string, unknown>,
  mode?: ResearchMode,
): Promise<unknown> {
  const id = session.nextId;
  session.nextId += 1;
  const response = await fetcher(MCP_URL, {
    method: "POST",
    headers: mcpHeaders(session, mode),
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  rememberSession(session, response);
  const message = await readRpcMessage(response);
  if (message.error)
    throw new Error(
      message.error.message ?? `The MCP server rejected ${method}.`,
    );
  return message.result;
}

async function notify(
  fetcher: typeof fetch,
  session: McpSession,
  method: string,
  mode?: ResearchMode,
) {
  const response = await fetcher(MCP_URL, {
    method: "POST",
    headers: mcpHeaders(session, mode),
    body: JSON.stringify({ jsonrpc: "2.0", method }),
  });
  rememberSession(session, response);
}

function mcpHeaders(session: McpSession, mode?: ResearchMode) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (session.id) headers["mcp-session-id"] = session.id;
  if (session.id) headers["mcp-protocol-version"] = session.protocolVersion;
  if (mode) headers["X-ReadSlot-Research-Mode"] = researchModeHeader(mode);
  return headers;
}

function researchModeHeader(mode: ResearchMode) {
  switch (mode) {
    case "readonly":
      return "readonly";
    case "write":
      return "write";
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

function rememberSession(session: McpSession, response: Response) {
  const sessionId = response.headers.get("mcp-session-id");
  if (sessionId) session.id = sessionId;
}

async function readRpcMessage(response: Response): Promise<JsonRpcSuccess> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    let payload = "";
    await readSse(response, (data) => {
      payload = data;
    });
    return parseRpcPayload(payload);
  }
  if (!response.ok && response.status !== 202)
    throw new Error("The local Python MCP server returned an HTTP error.");
  const text = await response.text();
  if (!text.trim()) return {};
  return parseRpcPayload(text);
}

function parseRpcPayload(payload: string): JsonRpcSuccess {
  const parsed: unknown = JSON.parse(payload);
  if (!parsed || typeof parsed !== "object")
    throw new Error("The MCP server returned a non-object JSON-RPC payload.");
  return parsed as JsonRpcSuccess;
}

function readProtocolVersion(result: unknown) {
  if (!result || typeof result !== "object") return null;
  const version = (result as { protocolVersion?: unknown }).protocolVersion;
  return typeof version === "string" ? version : null;
}

function parseTools(result: unknown): McpTool[] {
  if (!result || typeof result !== "object")
    throw new Error("The MCP server returned no tools list.");
  const tools = (result as { tools?: unknown }).tools;
  if (!Array.isArray(tools))
    throw new Error("The MCP server returned no tools list.");
  return tools.flatMap((tool) => {
    if (!tool || typeof tool !== "object") return [];
    const record = tool as {
      name?: unknown;
      description?: unknown;
      inputSchema?: unknown;
    };
    if (typeof record.name !== "string" || !record.name) return [];
    const schema =
      record.inputSchema && typeof record.inputSchema === "object"
        ? (record.inputSchema as Record<string, unknown>)
        : {};
    return [
      {
        name: record.name,
        description:
          typeof record.description === "string" ? record.description : "",
        schema,
      },
    ];
  });
}

function parseCallResult(result: unknown): McpCallResult {
  if (!result || typeof result !== "object")
    return { text: "", prefab: null, isError: true };
  const record = result as {
    content?: unknown;
    structuredContent?: unknown;
    isError?: unknown;
  };
  return {
    text: readContentText(record.content),
    prefab: readPrefab(record.structuredContent),
    isError: record.isError === true,
  };
}

function readContentText(content: unknown) {
  if (!Array.isArray(content)) return "";
  return content
    .flatMap((block) => {
      if (!block || typeof block !== "object") return [];
      const text = (block as { text?: unknown }).text;
      return typeof text === "string" ? [text] : [];
    })
    .join("\n");
}

function readPrefab(structured: unknown) {
  if (!structured || typeof structured !== "object") return null;
  return "$prefab" in structured ? structured : null;
}
