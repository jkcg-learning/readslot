import {
  insightSystemPrompt,
  insightUserPrompt,
  type RetryHint,
} from "./prompt";
import {
  parseInsights,
  insightsJsonSchema,
  type InsightsDraft,
} from "./schema";
import { OLLAMA_MODEL, streamOllamaChat } from "./ollama";
import { readSse } from "./sse";

/** Supported inference providers for explicit ReadSlot drafts. */
export type InsightProvider = "groq" | "gemini" | "ollama";

/** Token usage reported by a provider when the stream includes it. */
export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

/** Explicit generation request from the trusted extension UI or the local eval harness. */
export type InsightRequest = {
  provider: InsightProvider;
  key: string;
  source: string;
  task: "summary" | "topics";
  signal?: AbortSignal;
  onToken?: (text: string) => void;
};

/** Validated draft plus provider metadata; never an approved summary. */
export type InsightResult = InsightsDraft & {
  partial: boolean;
  model: string;
  retried: boolean;
  latencyMs: number;
  usage: TokenUsage | null;
};

const GROQ_MODEL = "openai/gpt-oss-20b";
const GEMINI_MODEL = "gemini-3.8-flash";

/** Request a streamed, schema-validated draft and retry once after a validation failure. */
export async function generateInsights(
  request: InsightRequest,
): Promise<InsightResult> {
  if (request.provider !== "ollama" && !request.key.trim())
    throw new Error(
      request.provider === "gemini"
        ? "Add your Gemini key in Settings for this browser session."
        : "Add your Groq key in Settings for this browser session.",
    );
  if (!request.source.trim())
    throw new Error(
      "Capture or paste source text, or write notes first. A URL alone is not enough.",
    );
  const started = Date.now();
  try {
    const first = await completeOnce(request);
    return finish(request, first, false, started);
  } catch (failure) {
    if (!isValidationFailure(failure)) throw failure;
    request.onToken?.("");
    try {
      const retry = await completeOnce(request, {
        error: failure instanceof Error ? failure.message : "Invalid JSON.",
        previous: failure instanceof ValidationFailure ? failure.raw : "",
      });
      return finish(request, retry, true, started);
    } catch (retryFailure) {
      if (!isValidationFailure(retryFailure)) throw retryFailure;
      throw new Error(
        "The model returned an unsupported draft. Nothing was approved or changed.",
        { cause: retryFailure },
      );
    }
  }
}

class ValidationFailure extends Error {
  readonly raw: string;
  constructor(raw: string, cause: unknown) {
    super(cause instanceof Error ? cause.message : "Draft failed validation.", {
      cause,
    });
    this.raw = raw;
  }
}

function isValidationFailure(failure: unknown) {
  return (
    failure instanceof ValidationFailure ||
    (failure instanceof Error && failure.message.includes("failed validation"))
  );
}

async function completeOnce(request: InsightRequest, retry?: RetryHint) {
  const streamed = await streamProvider(request, retry);
  try {
    return { ...streamed, draft: parseInsights(streamed.raw) };
  } catch (failure) {
    throw new ValidationFailure(streamed.raw, failure);
  }
}

function finish(
  request: InsightRequest,
  completed: { draft: InsightsDraft; usage: TokenUsage | null },
  retried: boolean,
  started: number,
): InsightResult {
  return {
    ...completed.draft,
    partial: request.source.length > 18_000,
    model: providerModel(request.provider),
    retried,
    latencyMs: Date.now() - started,
    usage: completed.usage,
  };
}

async function streamProvider(request: InsightRequest, retry?: RetryHint) {
  switch (request.provider) {
    case "gemini":
      return streamGemini(request, retry);
    case "ollama":
      return streamOllama(request, retry);
    case "groq":
      return streamGroq(request, retry);
    default: {
      const exhaustive: never = request.provider;
      throw new Error(`Unsupported provider: ${String(exhaustive)}`);
    }
  }
}

function providerModel(provider: InsightProvider) {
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

async function streamOllama(request: InsightRequest, retry?: RetryHint) {
  return streamOllamaChat({
    messages: [
      { role: "system", content: insightSystemPrompt(request.task) },
      { role: "user", content: insightUserPrompt(request.source, retry) },
    ],
    schema: insightsJsonSchema,
    maxTokens: 1800,
    signal: request.signal,
    onToken: request.onToken,
  });
}

async function streamGroq(request: InsightRequest, retry?: RetryHint) {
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
        max_completion_tokens: 1800,
        stream: true,
        stream_options: { include_usage: true },
        messages: [
          { role: "system", content: insightSystemPrompt(request.task) },
          {
            role: "user",
            content: insightUserPrompt(request.source, retry),
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "reading_insights",
            strict: true,
            schema: insightsJsonSchema,
          },
        },
      }),
    },
  );
  if (!response.ok) throw groqHttpError(response.status);
  let raw = "";
  let usage: TokenUsage | null = null;
  await readSse(response, (payload) => {
    if (payload === "[DONE]") return;
    const chunk = JSON.parse(payload) as {
      choices?: { delta?: { content?: string } }[];
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };
    const delta = chunk.choices?.[0]?.delta?.content;
    if (delta) {
      raw += delta;
      request.onToken?.(raw);
    }
    if (chunk.usage)
      usage = {
        promptTokens: chunk.usage.prompt_tokens ?? 0,
        completionTokens: chunk.usage.completion_tokens ?? 0,
        totalTokens: chunk.usage.total_tokens ?? 0,
      };
  });
  return { raw, usage };
}

async function streamGemini(request: InsightRequest, retry?: RetryHint) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?alt=sse`,
    {
      method: "POST",
      signal: request.signal ?? AbortSignal.timeout(90_000),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": request.key.trim(),
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: insightSystemPrompt(request.task) }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: insightUserPrompt(request.source, retry) }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 1800,
          responseMimeType: "application/json",
          responseJsonSchema: insightsJsonSchema,
        },
      }),
    },
  );
  if (!response.ok) throw geminiHttpError(response.status);
  let raw = "";
  let usage: TokenUsage | null = null;
  await readSse(response, (payload) => {
    const chunk = JSON.parse(payload) as {
      candidates?: {
        content?: { parts?: { text?: string; thought?: boolean }[] };
      }[];
      usageMetadata?: {
        promptTokenCount?: number;
        candidatesTokenCount?: number;
        thoughtsTokenCount?: number;
        totalTokenCount?: number;
      };
    };
    for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
      if (!part.text || part.thought) continue;
      raw += part.text;
      request.onToken?.(raw);
    }
    if (chunk.usageMetadata) {
      const completionTokens =
        (chunk.usageMetadata.candidatesTokenCount ?? 0) +
        (chunk.usageMetadata.thoughtsTokenCount ?? 0);
      usage = {
        promptTokens: chunk.usageMetadata.promptTokenCount ?? 0,
        completionTokens,
        totalTokens: chunk.usageMetadata.totalTokenCount ?? 0,
      };
    }
  });
  return { raw, usage };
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

export { insightsSchema } from "./schema";
