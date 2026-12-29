import { afterEach, expect, it, vi } from "vitest";
import { generateInsights } from "../../src/ai/insights";

afterEach(() => vi.unstubAllGlobals());

const validDraft = {
  summary: "A draft",
  topics: ["Focus"],
  actions: ["Schedule a short reread"],
};

function sseResponse(events: string[]) {
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const event of events) controller.enqueue(encoder.encode(event));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}

function groqEvents(content: string, splitAt = 12) {
  const first = content.slice(0, splitAt);
  const rest = content.slice(splitAt);
  return [
    `data: ${JSON.stringify({ choices: [{ delta: { content: first } }] })}\n\n`,
    `data: ${JSON.stringify({ choices: [{ delta: { content: rest } }] })}\n\n`,
    "data: [DONE]\n\n",
  ];
}

function geminiEvents(content: string, splitAt = 12) {
  const first = content.slice(0, splitAt);
  const rest = content.slice(splitAt);
  return [
    `data: ${JSON.stringify({
      candidates: [{ content: { parts: [{ text: first }] } }],
    })}\n\n`,
    `data: ${JSON.stringify({
      candidates: [
        { content: { parts: [{ text: "thinking", thought: true }] } },
      ],
    })}\n\n`,
    `data: ${JSON.stringify({
      candidates: [{ content: { parts: [{ text: rest }] } }],
      usageMetadata: {
        promptTokenCount: 20,
        candidatesTokenCount: 12,
        thoughtsTokenCount: 8,
        totalTokenCount: 40,
      },
    })}\n\n`,
  ];
}

it("does not send a request without a key or usable source", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(
    generateInsights({
      provider: "groq",
      key: "",
      source: "Text",
      task: "summary",
    }),
  ).rejects.toThrow();
  await expect(
    generateInsights({
      provider: "gemini",
      key: "user-key",
      source: "",
      task: "summary",
    }),
  ).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});

it("streams Groq tokens and returns only a validated unapproved draft", async () => {
  const payload = JSON.stringify(validDraft);
  const fetcher = vi.fn().mockResolvedValue(sseResponse(groqEvents(payload)));
  vi.stubGlobal("fetch", fetcher);
  const seen: string[] = [];
  const result = await generateInsights({
    provider: "groq",
    key: "user-key",
    source: "a".repeat(20_000),
    task: "summary",
    onToken: (text) => seen.push(text),
  });
  const request = JSON.parse(fetcher.mock.calls[0]![1].body);
  expect(fetcher.mock.calls[0]![0]).toBe(
    "https://api.groq.com/openai/v1/chat/completions",
  );
  expect(request.stream).toBe(true);
  expect(request.messages[1].content).toHaveLength(18_000);
  expect(seen[0]).toBe(payload.slice(0, 12));
  expect(seen.at(-1)).toBe(payload);
  expect(result.partial).toBe(true);
  expect(result.summary).toBe("A draft");
  expect(result.model).toBe("openai/gpt-oss-20b");
  expect(result).not.toHaveProperty("approved");
});

it("streams Gemini Flash tokens from the generateContent endpoint", async () => {
  const payload = JSON.stringify(validDraft);
  const fetcher = vi.fn().mockResolvedValue(sseResponse(geminiEvents(payload)));
  vi.stubGlobal("fetch", fetcher);
  const seen: string[] = [];
  const result = await generateInsights({
    provider: "gemini",
    key: "gemini-key",
    source: "Source text",
    task: "summary",
    onToken: (text) => seen.push(text),
  });
  expect(String(fetcher.mock.calls[0]![0])).toContain(
    "gemini-3.8-flash:streamGenerateContent",
  );
  expect(fetcher.mock.calls[0]![1].headers["x-goog-api-key"]).toBe(
    "gemini-key",
  );
  expect(seen.at(-1)).toBe(payload);
  expect(result.model).toBe("gemini-3.8-flash");
  expect(result.usage?.completionTokens).toBe(20);
  expect(result.usage?.totalTokens).toBe(40);
});

it("retries once with the validation error, then accepts a valid reply", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      sseResponse(groqEvents('{"summary":"bad","unexpected":"action"}')),
    )
    .mockResolvedValueOnce(sseResponse(groqEvents(JSON.stringify(validDraft))));
  vi.stubGlobal("fetch", fetcher);
  const result = await generateInsights({
    provider: "groq",
    key: "user-key",
    source: "Source",
    task: "summary",
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
  const retry = JSON.parse(fetcher.mock.calls[1]![1].body);
  const retryText = JSON.stringify(retry.messages);
  expect(retryText).toMatch(/validation/i);
  expect(retryText).toContain("unexpected");
  expect(result.summary).toBe("A draft");
  expect(result.retried).toBe(true);
});

function ollamaStream(content: string, splitAt = 12) {
  const first = content.slice(0, splitAt);
  const rest = content.slice(splitAt);
  const encoder = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({ message: { content: first }, done: false })}\n`,
          ),
        );
        controller.enqueue(
          encoder.encode(
            `${JSON.stringify({
              message: { content: rest },
              done: true,
              prompt_eval_count: 11,
              eval_count: 9,
            })}\n`,
          ),
        );
        controller.close();
      },
    }),
    { headers: { "Content-Type": "application/x-ndjson" } },
  );
}

it("streams local Ollama tokens without an API key", async () => {
  const payload = JSON.stringify(validDraft);
  const fetcher = vi.fn().mockResolvedValue(ollamaStream(payload));
  vi.stubGlobal("fetch", fetcher);
  const seen: string[] = [];
  const result = await generateInsights({
    provider: "ollama",
    key: "",
    source: "Source text",
    task: "summary",
    onToken: (text) => seen.push(text),
  });
  const request = JSON.parse(fetcher.mock.calls[0]![1].body);
  expect(fetcher.mock.calls[0]![0]).toBe("http://127.0.0.1:11434/api/chat");
  expect(request.model).toBe("llama3.2");
  expect(request.stream).toBe(true);
  expect(seen.at(-1)).toBe(payload);
  expect(result.model).toBe("llama3.2");
  expect(result.summary).toBe("A draft");
  expect(result.usage?.totalTokens).toBe(20);
});

it("fails closed after a second invalid reply and does not retry quota errors", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(sseResponse(groqEvents('{"summary":1}')))
      .mockResolvedValueOnce(sseResponse(groqEvents('{"topics":[]}'))),
  );
  await expect(
    generateInsights({
      provider: "groq",
      key: "user-key",
      source: "Source",
      task: "summary",
    }),
  ).rejects.toThrow("quota");
  await expect(
    generateInsights({
      provider: "groq",
      key: "user-key",
      source: "Source",
      task: "summary",
    }),
  ).rejects.toThrow("unsupported");
});
