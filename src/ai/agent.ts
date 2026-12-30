import { readingTools, runReadingTool } from "../domain/reading-tools";
import type { Library } from "../domain/library";
import {
  agentStepJsonSchema,
  parseAgentStep,
  type AgentStep,
} from "./agent-schema";
import type { InsightProvider } from "./insights";
import {
  callMcpTool,
  listMcpTools,
  type McpTool,
  type ResearchMode,
} from "./mcp";
import { OLLAMA_MODEL, streamOllamaChat } from "./ollama";
import { recommendedPages } from "./recommendations";
import { readSse } from "./sse";

const GROQ_MODEL = "openai/gpt-oss-20b";
const GEMINI_MODEL = "gemini-3.8-flash";
const MAX_STEPS = 12;
const MODEL_TOOL_RESULT_CHARS = 4_000;
const OWNER_REFUSED =
  "The owner refused this research write. Nothing was written. Continue with read tools or answer from what is already saved.";
const FIND_PAGES_TOOLS = [
  "search_web",
  "fetch_page",
  "search_open_library",
  "research_notes",
  "show_research_dashboard",
] as const;

/** Agent loop surface: Ask your library, or Find pages over local MCP. */
export type AgentMode = "library" | "find_pages";

/** One visible step in the reading-agent chain. */
export type AgentTraceStep = {
  query: number;
  thought: string;
  tool: string | null;
  argumentsJson: string | null;
  result: string | null;
  answer: string | null;
  /** True when the tool ran and returned an error instead of a usable result. */
  failed?: boolean;
};

/** Finished agent run. The library is never changed by this result. */
export type AgentRun = {
  answer: string;
  steps: AgentTraceStep[];
  model: string;
};

/** Explicit agent request from the side panel. */
export type AgentRequest = {
  provider: InsightProvider;
  key: string;
  question: string;
  library: Library;
  signal?: AbortSignal;
  onStep?: (steps: AgentTraceStep[]) => void;
  /**
   * Ask your library (`library`) or Find pages (`find_pages`). Defaults to
   * `library`. Library mode never lists MCP tools. Find pages lists MCP tools
   * and does not offer reading tools.
   */
  mode?: AgentMode;
  /** When true, the panel has enabled local MCP. Library mode still ignores MCP. */
  mcpEnabled?: boolean;
  /** Research notebook mode for this Ask session. Defaults to readonly. */
  researchMode?: ResearchMode;
  /** Owner approval for a mutating research_notes write. */
  approveWrite?: (pending: {
    tool: string;
    argumentsJson: string;
  }) => Promise<boolean>;
  /** Receives Prefab UI from show_research_dashboard. */
  onPrefab?: (prefab: unknown) => void;
};

type ChatMessage = { role: "user" | "assistant"; content: string };

type NextReadSnapshot = {
  title: string;
  estimatedMinutes: number | null;
};

type QueueSnapshot = {
  queued: {
    title: string;
    topics: string[];
    estimatedMinutes: number | null;
    dueAt: string | null;
  }[];
  nextRead: NextReadSnapshot | null;
  recommendations: {
    title: string;
    url: string;
    reason: string;
  }[];
};

type AgentSession = {
  request: AgentRequest;
  mode: AgentMode;
  researchMode: ResearchMode;
  mcpTools: McpTool[];
  nextRead: NextReadSnapshot | null;
  steps: AgentTraceStep[];
};

/** Ask the model in a loop, running local tools until it returns a final answer. */
export async function runReadingAgent(
  request: AgentRequest,
): Promise<AgentRun> {
  if (request.provider !== "ollama" && !request.key.trim())
    throw new Error(
      "Add a Groq or Gemini key in Settings for this browser session.",
    );
  if (!request.question.trim())
    throw new Error("Ask a question about the local library first.");

  const mode = request.mode ?? "library";
  const mcpTools = await discoverMcpTools(mode);
  const session: AgentSession = {
    request,
    mode,
    researchMode: request.researchMode ?? "readonly",
    mcpTools,
    nextRead: null,
    steps: [],
  };

  const messages: ChatMessage[] = [
    { role: "user", content: request.question.trim() },
  ];
  const steps = session.steps;

  for (let query = 1; query <= MAX_STEPS; query += 1) {
    const raw = await completeAgentTurn(session, messages);
    const step = await readStep(session, messages, raw);
    messages.push({ role: "assistant", content: JSON.stringify(step) });

    if (step.action === "final") {
      const missing = missingTools(mode, request.question, steps);
      if (missing.length) {
        messages.push({
          role: "user",
          content: `Do not answer yet. Call these tools first: ${missing.join(", ")}. Do not invent those facts.`,
        });
        continue;
      }
      if (/^[[{]/.test(step.answer.trim())) {
        messages.push({
          role: "user",
          content:
            "Write the final answer in plain sentences from the tool results. Do not return JSON.",
        });
        continue;
      }
      steps.push({
        query,
        thought: step.thought,
        tool: null,
        argumentsJson: null,
        result: null,
        answer: step.answer,
      });
      request.onStep?.([...steps]);
      return {
        answer: step.answer,
        steps,
        model: agentModel(request.provider),
      };
    }

    const outcome = await callTool(session, step);
    steps.push({
      query,
      thought: step.thought,
      tool: step.tool,
      argumentsJson: step.argumentsJson,
      result: outcome.text,
      answer: null,
      failed: outcome.failed,
    });
    request.onStep?.([...steps]);
    messages.push({
      role: "user",
      content: `Tool ${step.tool} returned:\n${modelToolResult(outcome.text)}`,
    });
  }

  throw new Error(
    "The reading agent stopped after 12 steps without a final answer. Nothing in the library was changed.",
  );
}

async function readStep(
  session: AgentSession,
  messages: ChatMessage[],
  raw: string,
): Promise<AgentStep> {
  try {
    return parseAgentStep(raw);
  } catch (failure) {
    const retryMessages = [
      ...messages,
      {
        role: "user" as const,
        content: raw.trim()
          ? `The previous reply failed validation: ${failure instanceof Error ? failure.message : "Invalid JSON."}\nPrevious reply:\n${raw.slice(0, 2_000)}\nReturn only valid JSON for the agent step.`
          : "The previous reply was empty. Return only valid JSON for the agent step.",
      },
    ];
    const retry = await completeAgentTurn(session, retryMessages);
    try {
      return parseAgentStep(retry);
    } catch (retryFailure) {
      throw new Error(
        "The model returned an unsupported agent step. Nothing in the library was changed.",
        { cause: retryFailure },
      );
    }
  }
}

async function discoverMcpTools(mode: AgentMode): Promise<McpTool[]> {
  switch (mode) {
    case "library":
      return [];
    case "find_pages":
      return listMcpTools();
    default: {
      const exhaustive: never = mode;
      throw new Error(`Unsupported agent mode: ${String(exhaustive)}`);
    }
  }
}

function missingTools(
  mode: AgentMode,
  question: string,
  steps: AgentTraceStep[],
): string[] {
  switch (mode) {
    case "library":
      return missingLibraryTools(question, steps);
    case "find_pages":
      return missingFindPagesTools(steps);
    default: {
      const exhaustive: never = mode;
      throw new Error(`Unsupported agent mode: ${String(exhaustive)}`);
    }
  }
}

function missingLibraryTools(question: string, steps: AgentTraceStep[]) {
  const asked = question.toLowerCase();
  const used = new Set(
    steps
      .filter((step) => step.tool && toolCallSucceeded(step))
      .map((step) => step.tool),
  );
  const missing: string[] = [];
  if (/\b(list|queued pages)\b/.test(asked) && !used.has("list_saved_pages"))
    missing.push("list_saved_pages");
  if (/\b(minutes|total)\b/.test(asked) && !used.has("sum_reading_minutes"))
    missing.push("sum_reading_minutes");
  if (
    /\b(next read|read next|what should i read)\b/.test(asked) &&
    !used.has("choose_next_read")
  )
    missing.push("choose_next_read");
  return missing;
}

function missingFindPagesTools(steps: AgentTraceStep[]) {
  const called = new Set<string>();
  for (const step of steps) {
    if (step.tool && findPagesToolWasCalled(step)) called.add(step.tool);
  }
  return FIND_PAGES_TOOLS.filter((name) => !called.has(name));
}

function findPagesToolWasCalled(step: AgentTraceStep) {
  if (writeWasBlocked(step.result)) return true;
  return !toolNeverRan(step.result);
}

function toolNeverRan(result: string | null) {
  if (!result) return true;
  return (
    result.includes("Nothing was run") ||
    result.includes("Missing required argument") ||
    result.includes("missing_argument") ||
    / needs .+\. Nothing was run\. Call /.test(result) ||
    result.startsWith("Unknown tool ")
  );
}

type ToolOutcome = {
  text: string;
  failed: boolean;
};

async function callTool(
  session: AgentSession,
  step: AgentStep,
): Promise<ToolOutcome> {
  switch (session.mode) {
    case "library": {
      const text = runLocalTool(session.request.library, step);
      if (step.tool === "choose_next_read")
        session.nextRead = readNextReadSnapshot(text);
      return { text, failed: localToolFailed(text) };
    }
    case "find_pages":
      break;
    default: {
      const exhaustive: never = session.mode;
      throw new Error(`Unsupported agent mode: ${String(exhaustive)}`);
    }
  }

  const discovered = session.mcpTools.find((tool) => tool.name === step.tool);
  if (!discovered)
    return {
      text: unknownToolMessage(step.tool, session.mcpTools),
      failed: true,
    };

  const missingArgs = missingRequiredArguments(discovered, step);
  if (missingArgs)
    return {
      text: missingArgumentMessage(step.tool, missingArgs),
      failed: true,
    };

  if (needsWriteApproval(step, session.researchMode)) {
    const allowed = session.request.approveWrite
      ? await session.request.approveWrite({
          tool: step.tool,
          argumentsJson: step.argumentsJson,
        })
      : false;
    if (!allowed) return { text: OWNER_REFUSED, failed: true };
  }

  try {
    const result = await callMcpTool(
      step.tool,
      mcpToolArguments(session, step),
      session.researchMode,
    );
    if (step.tool === "show_research_dashboard" && result.prefab != null)
      session.request.onPrefab?.(result.prefab);
    return { text: result.text, failed: result.isError };
  } catch (failure) {
    return {
      text:
        failure instanceof Error
          ? failure.message
          : "The tool could not run. Check the tool name and arguments.",
      failed: true,
    };
  }
}

function runLocalTool(library: Library, step: AgentStep): string {
  try {
    return runReadingTool(library, step.tool, step.argumentsJson);
  } catch (failure) {
    return failure instanceof Error
      ? failure.message
      : "The tool could not run. Check the tool name and arguments.";
  }
}

function localToolFailed(result: string) {
  return (
    result.startsWith("Unknown tool ") ||
    result.startsWith("The tool could not run.")
  );
}

function unknownToolMessage(name: string, mcpTools: McpTool[]) {
  const allowed = mcpTools.map((tool) => tool.name).join(", ");
  return `Unknown tool "${name}". Use ${allowed}.`;
}

function needsWriteApproval(step: AgentStep, mode: ResearchMode) {
  if (step.tool !== "research_notes") return false;
  switch (mode) {
    case "readonly":
      return false;
    case "write":
      return isMutatingNotesAction(readNotesAction(step.argumentsJson));
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

function readNotesAction(argumentsJson: string) {
  const parsed = parseToolArguments(argumentsJson);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "";
  const action = (parsed as { action?: unknown }).action;
  return typeof action === "string" ? action : "";
}

function isMutatingNotesAction(action: string) {
  switch (action) {
    case "read":
    case "list":
      return false;
    case "create":
    case "update":
    case "delete":
    case "":
      return true;
    default:
      return true;
  }
}

function parseToolArguments(argumentsJson: string): unknown {
  if (!argumentsJson.trim()) return {};
  try {
    return JSON.parse(argumentsJson) as unknown;
  } catch {
    return {};
  }
}

function missingRequiredArguments(tool: McpTool, step: AgentStep) {
  if (tool.name === "show_research_dashboard") return "";
  const required = Array.isArray(tool.schema.required)
    ? tool.schema.required.filter((name) => typeof name === "string")
    : [];
  if (!required.length) return "";
  const parsed = parseToolArguments(step.argumentsJson);
  const record =
    parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  const missing = required.filter((name) => {
    const value = record[name];
    return value === undefined || value === null || value === "";
  });
  return missing.join(", ");
}

function missingArgumentMessage(tool: string, missing: string) {
  return `${tool} needs ${missing}. Nothing was run. Call ${tool} with ${missing}, then retry.`;
}

function toolCallSucceeded(step: AgentTraceStep) {
  if (!step.result || step.failed) return writeWasBlocked(step.result);
  return !(
    step.result.includes("Missing required argument") ||
    step.result.includes("missing_argument") ||
    / needs .+\. Nothing was run\. Call /.test(step.result)
  );
}

function writeWasBlocked(result: string | null) {
  return (
    result === OWNER_REFUSED ||
    Boolean(
      result?.includes(
        "research_notes write is refused in read-only mode. Nothing was written.",
      ),
    )
  );
}

function modelToolResult(result: string) {
  if (result.length <= MODEL_TOOL_RESULT_CHARS) return result;
  return `${result.slice(0, MODEL_TOOL_RESULT_CHARS)}\n[Tool result truncated for the model.]`;
}

function mcpToolArguments(session: AgentSession, step: AgentStep): unknown {
  if (step.tool === "show_research_dashboard") {
    ensureNextRead(session);
    return { queueSnapshot: queueSnapshot(session) };
  }
  return parseToolArguments(step.argumentsJson);
}

function queueSnapshot(session: AgentSession): QueueSnapshot {
  return {
    queued: session.request.library.items
      .filter((item) => item.status === "queued")
      .map((item) => ({
        title: item.title,
        topics: item.topics,
        estimatedMinutes: item.estimatedMinutes,
        dueAt: item.dueAt,
      })),
    nextRead: session.nextRead,
    recommendations: recommendedPages(session.steps),
  };
}

function ensureNextRead(session: AgentSession) {
  if (session.nextRead) return;
  const result = runReadingTool(
    session.request.library,
    "choose_next_read",
    JSON.stringify({ minutes: null }),
  );
  session.nextRead = readNextReadSnapshot(result);
}

function readNextReadSnapshot(result: string): NextReadSnapshot | null {
  try {
    const parsed: unknown = JSON.parse(result);
    if (!parsed || typeof parsed !== "object") return null;
    const next = (parsed as { next?: unknown }).next;
    if (!next || typeof next !== "object") return null;
    const title = (next as { title?: unknown }).title;
    if (typeof title !== "string" || !title) return null;
    const minutes = (next as { estimatedMinutes?: unknown }).estimatedMinutes;
    return {
      title,
      estimatedMinutes:
        typeof minutes === "number" && Number.isFinite(minutes)
          ? minutes
          : null,
    };
  } catch {
    return null;
  }
}

function systemPrompt(session: AgentSession) {
  switch (session.mode) {
    case "library":
      return librarySystemPrompt();
    case "find_pages":
      return findPagesSystemPrompt(session.mcpTools);
    default: {
      const exhaustive: never = session.mode;
      throw new Error(`Unsupported agent mode: ${String(exhaustive)}`);
    }
  }
}

function librarySystemPrompt() {
  const tools = readingTools
    .map(
      (tool) =>
        `${tool.name}: ${tool.description} Schema: ${JSON.stringify(tool.schema)}`,
    )
    .join("\n");
  return `You are ReadSlot's reading agent. The local library is private and you cannot see it unless a tool returns it. Do not invent page titles, counts, deadlines, or minute totals. Never add minutes yourself. Call a tool when you need a local fact. If the owner asks to list pages, for a minute total, or for the next read, call the matching tools before the final answer. You may call tools across several turns. Each reply is one JSON object with thought, action, tool, argumentsJson, and answer. For a tool call, set action to tool, name the tool, put its arguments in argumentsJson as a JSON object string, and leave answer empty. For the final reply, set action to final, leave tool empty, set argumentsJson to {}, and write the answer from the tool results in plain text. Do not use HTML or Markdown links. Never claim a page was saved, approved, or scheduled.

Tools:
${tools}`;
}

function findPagesSystemPrompt(mcpTools: McpTool[]) {
  const tools = mcpTools
    .map(
      (tool) =>
        `${tool.name}: ${tool.description} Schema: ${JSON.stringify(tool.schema)}`,
    )
    .join("\n");
  return `You are ReadSlot's Find pages agent. Search a topic, fetch one public page, look up Open Library, save a research brief, and show a dashboard. Call search_web, fetch_page, search_open_library, research_notes, and show_research_dashboard before the final answer. Put every required argument in argumentsJson. search_web needs query. fetch_page needs a public HTTPS url. search_open_library needs query. research_notes needs action, and create needs key, title, and summary. If create says the key already exists, call research_notes with update, the same key, title, and summary. If Open Library fails, continue from the web search results. Do not invent books. Do not invent internet facts, file contents, or a dashboard. You may call tools across several turns. Each reply is one JSON object with thought, action, tool, argumentsJson, and answer. For a tool call, set action to tool, name the tool, put its arguments in argumentsJson as a JSON object string, and leave answer empty. For the final reply, set action to final, leave tool empty, set argumentsJson to {}, and write the answer from the tool results in plain text. Do not use HTML or Markdown links. Never claim a page was saved, approved, or scheduled.

Tools:
${tools}`;
}

async function completeAgentTurn(
  session: AgentSession,
  messages: ChatMessage[],
): Promise<string> {
  const raw = await streamAgentTurn(session, messages);
  if (raw.trim() || session.request.provider !== "groq") return raw;
  return streamGroq(session, messages);
}

function agentModel(provider: InsightProvider) {
  switch (provider) {
    case "gemini":
      return GEMINI_MODEL;
    case "ollama":
      return OLLAMA_MODEL;
    case "groq":
      return GROQ_MODEL;
    default: {
      const exhaustive: never = provider;
      throw new Error(`Unsupported provider: ${String(exhaustive)}`);
    }
  }
}

async function streamAgentTurn(session: AgentSession, messages: ChatMessage[]) {
  switch (session.request.provider) {
    case "gemini":
      return streamGemini(session, messages);
    case "ollama":
      return streamOllama(session, messages);
    case "groq":
      return streamGroq(session, messages);
    default: {
      const exhaustive: never = session.request.provider;
      throw new Error(`Unsupported provider: ${String(exhaustive)}`);
    }
  }
}

async function streamOllama(session: AgentSession, messages: ChatMessage[]) {
  const streamed = await streamOllamaChat({
    messages: [{ role: "system", content: systemPrompt(session) }, ...messages],
    schema: agentStepJsonSchema,
    maxTokens: 2500,
    signal: session.request.signal,
  });
  return streamed.raw;
}

async function streamGroq(session: AgentSession, messages: ChatMessage[]) {
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      signal: session.request.signal ?? AbortSignal.timeout(45_000),
      headers: {
        Authorization: `Bearer ${session.request.key.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        max_completion_tokens: 2500,
        reasoning_effort: "low",
        include_reasoning: false,
        stream: true,
        messages: [
          { role: "system", content: systemPrompt(session) },
          ...messages,
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "reading_agent_step",
            strict: true,
            schema: agentStepJsonSchema,
          },
        },
      }),
    },
  );
  if (!response.ok) throw groqHttpError(response.status);
  let raw = "";
  let reasoning = "";
  await readSse(response, (payload) => {
    if (payload === "[DONE]") return;
    const chunk = JSON.parse(payload) as {
      choices?: { delta?: { content?: string; reasoning?: string } }[];
    };
    const delta = chunk.choices?.[0]?.delta;
    if (delta?.content) raw += delta.content;
    if (delta?.reasoning) reasoning += delta.reasoning;
  });
  return raw.trim() ? raw : jsonFromReasoning(reasoning);
}

function jsonFromReasoning(reasoning: string): string {
  const start = reasoning.indexOf("{");
  const end = reasoning.lastIndexOf("}");
  if (start === -1 || end <= start) return reasoning;
  return reasoning.slice(start, end + 1);
}

async function streamGemini(session: AgentSession, messages: ChatMessage[]) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?alt=sse`,
    {
      method: "POST",
      signal: session.request.signal ?? AbortSignal.timeout(180_000),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": session.request.key.trim(),
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt(session) }],
        },
        contents: messages.map((message) => ({
          role: message.role === "assistant" ? "model" : "user",
          parts: [{ text: message.content }],
        })),
        generationConfig: {
          maxOutputTokens: 2500,
          responseMimeType: "application/json",
          responseJsonSchema: agentStepJsonSchema,
        },
      }),
    },
  );
  if (!response.ok) throw geminiHttpError(response.status);
  let raw = "";
  await readSse(response, (payload) => {
    const chunk = JSON.parse(payload) as {
      candidates?: {
        content?: { parts?: { text?: string; thought?: boolean }[] };
      }[];
    };
    for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
      if (!part.text || part.thought) continue;
      raw += part.text;
    }
  });
  return raw;
}

function groqHttpError(status: number) {
  if (status === 401)
    return new Error("Groq rejected this key. Update it in Settings.");
  if (status === 429)
    return new Error(
      "Groq quota reached. Your local work is safe; try again later.",
    );
  return new Error(
    `Groq could not complete this request (${status}). Try again when ready.`,
  );
}

function geminiHttpError(status: number) {
  if (status === 400 || status === 401 || status === 403)
    return new Error("Gemini rejected this key. Update it in Settings.");
  if (status === 429)
    return new Error(
      "Gemini quota reached. Your local work is safe; try again later.",
    );
  if (status === 503)
    return new Error(
      "Gemini Flash is busy. Your local work is safe; try again later.",
    );
  return new Error(
    `Gemini could not complete this request (${status}). Try again when ready.`,
  );
}
