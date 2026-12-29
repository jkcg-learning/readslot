import { readingTools, runReadingTool } from "../domain/reading-tools";
import type { Library } from "../domain/library";
import {
  agentStepJsonSchema,
  parseAgentStep,
  type AgentStep,
} from "./agent-schema";
import type { InsightProvider } from "./insights";
import { OLLAMA_MODEL, streamOllamaChat } from "./ollama";
import { readSse } from "./sse";

const GROQ_MODEL = "openai/gpt-oss-20b";
const GEMINI_MODEL = "gemini-3.8-flash";
const MAX_STEPS = 6;

/** One visible step in the reading-agent chain. */
export type AgentTraceStep = {
  query: number;
  thought: string;
  tool: string | null;
  argumentsJson: string | null;
  result: string | null;
  answer: string | null;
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
};

type ChatMessage = { role: "user" | "assistant"; content: string };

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

  const messages: ChatMessage[] = [
    { role: "user", content: request.question.trim() },
  ];
  const steps: AgentTraceStep[] = [];

  for (let query = 1; query <= MAX_STEPS; query += 1) {
    const raw = await completeAgentTurn(request, messages);
    const step = await readStep(request, messages, raw);
    messages.push({ role: "assistant", content: JSON.stringify(step) });

    if (step.action === "final") {
      const missing = missingTools(request.question, steps);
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

    const result = callTool(request.library, step);
    steps.push({
      query,
      thought: step.thought,
      tool: step.tool,
      argumentsJson: step.argumentsJson,
      result,
      answer: null,
    });
    request.onStep?.([...steps]);
    messages.push({
      role: "user",
      content: `Tool ${step.tool} returned:\n${result}`,
    });
  }

  throw new Error(
    "The reading agent stopped after 6 steps without a final answer. Nothing in the library was changed.",
  );
}

async function readStep(
  request: AgentRequest,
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
    const retry = await completeAgentTurn(request, retryMessages);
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

function missingTools(question: string, steps: AgentTraceStep[]): string[] {
  const asked = question.toLowerCase();
  const used = new Set(steps.map((step) => step.tool).filter(Boolean));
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

function callTool(library: Library, step: AgentStep): string {
  try {
    return runReadingTool(library, step.tool, step.argumentsJson);
  } catch (failure) {
    return failure instanceof Error
      ? failure.message
      : "The tool could not run. Check the tool name and arguments.";
  }
}

function systemPrompt() {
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

async function completeAgentTurn(
  request: AgentRequest,
  messages: ChatMessage[],
): Promise<string> {
  const raw = await streamAgentTurn(request, messages);
  if (raw.trim() || request.provider !== "groq") return raw;
  return streamGroq(request, messages);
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

async function streamAgentTurn(
  request: AgentRequest,
  messages: ChatMessage[],
) {
  switch (request.provider) {
    case "gemini":
      return streamGemini(request, messages);
    case "ollama":
      return streamOllama(request, messages);
    case "groq":
      return streamGroq(request, messages);
    default: {
      const exhaustive: never = request.provider;
      throw new Error(`Unsupported provider: ${String(exhaustive)}`);
    }
  }
}

async function streamOllama(request: AgentRequest, messages: ChatMessage[]) {
  const streamed = await streamOllamaChat({
    messages: [{ role: "system", content: systemPrompt() }, ...messages],
    schema: agentStepJsonSchema,
    maxTokens: 2500,
    signal: request.signal,
  });
  return streamed.raw;
}

async function streamGroq(request: AgentRequest, messages: ChatMessage[]) {
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      signal: request.signal ?? AbortSignal.timeout(45_000),
      headers: {
        Authorization: `Bearer ${request.key.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        max_completion_tokens: 2500,
        reasoning_effort: "low",
        include_reasoning: false,
        stream: true,
        messages: [{ role: "system", content: systemPrompt() }, ...messages],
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

async function streamGemini(request: AgentRequest, messages: ChatMessage[]) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?alt=sse`,
    {
      method: "POST",
      signal: request.signal ?? AbortSignal.timeout(180_000),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": request.key.trim(),
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt() }] },
        contents: messages.map((message) => ({
          role: message.role === "assistant" ? "model" : "user",
          parts: [{ text: message.content }],
        })),
        generationConfig: {
          maxOutputTokens: 800,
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
