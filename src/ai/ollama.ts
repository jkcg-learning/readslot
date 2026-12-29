/** Local Ollama chat endpoint on this computer. */
export const OLLAMA_CHAT_URL = "http://127.0.0.1:11434/api/chat";

/** Host permission needed before the side panel may call local Ollama. */
export const OLLAMA_ORIGIN = "http://127.0.0.1/*";

/** Default local model already used for the reading-agent JSON turns. */
export const OLLAMA_MODEL = "llama3.2";

type OllamaChunk = {
  message?: { content?: unknown };
  done?: boolean;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
};

/** Stream one local Ollama chat turn and return the assembled text. */
export async function streamOllamaChat(options: {
  messages: { role: "system" | "user" | "assistant"; content: string }[];
  schema: object;
  maxTokens: number;
  signal?: AbortSignal;
  onToken?: (text: string) => void;
}): Promise<{
  raw: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  } | null;
}> {
  let response: Response;
  try {
    response = await fetch(OLLAMA_CHAT_URL, {
      method: "POST",
      signal: options.signal ?? AbortSignal.timeout(180_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        stream: true,
        format: options.schema,
        messages: options.messages,
        options: { temperature: 0, num_predict: options.maxTokens },
      }),
    });
  } catch (failure) {
    if (failure instanceof DOMException && failure.name === "AbortError")
      throw failure;
    throw new Error(
      "Ollama is not running on this computer. Start it, then try again.",
      { cause: failure },
    );
  }
  if (!response.ok) throw ollamaHttpError(response.status);
  return readOllamaStream(response, options.onToken);
}

async function readOllamaStream(
  response: Response,
  onToken?: (text: string) => void,
) {
  if (!response.body) throw new Error("The model returned an empty stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let raw = "";
  let usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  } | null = null;
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const chunk = parseChunk(line);
      if (!chunk) continue;
      if (chunk.error)
        throw new Error(
          chunk.error.includes("not found")
            ? "Ollama does not have llama3.2. Pull that model, then try again."
            : "Ollama could not complete this request. Your local work is safe.",
        );
      const piece = contentText(chunk.message?.content);
      if (piece) {
        raw += piece;
        onToken?.(raw);
      }
      if (chunk.done) {
        const promptTokens = chunk.prompt_eval_count ?? 0;
        const completionTokens = chunk.eval_count ?? 0;
        usage = {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
        };
      }
    }
    if (done) break;
  }
  const tail = parseChunk(buffer);
  if (tail?.error)
    throw new Error(
      "Ollama could not complete this request. Your local work is safe.",
    );
  const piece = contentText(tail?.message?.content);
  if (piece) {
    raw += piece;
    onToken?.(raw);
  }
  return { raw, usage };
}

function parseChunk(line: string): OllamaChunk | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as OllamaChunk;
  } catch {
    return null;
  }
}

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (content && typeof content === "object") return JSON.stringify(content);
  return "";
}

function ollamaHttpError(status: number) {
  if (status === 404)
    return new Error(
      "Ollama does not have llama3.2. Pull that model, then try again.",
    );
  if (status === 403)
    return new Error(
      "Ollama blocked this extension. Restart it with OLLAMA_ORIGINS=chrome-extension://* and try again.",
    );
  return new Error(
    `Ollama could not complete this request (${status}). Your local work is safe.`,
  );
}
