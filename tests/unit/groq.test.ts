import { afterEach, expect, it, vi } from "vitest";
import { generateInsights } from "../../src/ai/groq";

afterEach(() => vi.unstubAllGlobals());

function sseResponse(content: string) {
  const encoder = new TextEncoder();
  const events = [
    `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`,
    "data: [DONE]\n\n",
  ];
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
      provider: "groq",
      key: "user-key",
      source: "",
      task: "summary",
    }),
  ).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});

it("bounds source input and returns only a validated unapproved draft", async () => {
  const fetcher = vi.fn().mockResolvedValue(
    sseResponse(
      JSON.stringify({
        summary: "A draft",
        topics: ["Focus"],
        actions: [],
      }),
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  const result = await generateInsights({
    provider: "groq",
    key: "user-key",
    source: "a".repeat(20_000),
    task: "summary",
  });
  const request = JSON.parse(fetcher.mock.calls[0]![1].body);
  expect(request.messages[1].content).toHaveLength(18_000);
  expect(result.partial).toBe(true);
  expect(result.summary).toBe("A draft");
  expect(result).not.toHaveProperty("approved");
});

it("rejects quota failures and unvalidated model output", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 429 }))
      .mockResolvedValueOnce(
        sseResponse('{"summary":"bad","unexpected":"action"}'),
      )
      .mockResolvedValueOnce(
        sseResponse('{"summary":"still bad","unexpected":"action"}'),
      ),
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
