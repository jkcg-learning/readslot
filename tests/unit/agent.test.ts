import { afterEach, expect, it, vi } from "vitest";
import { addCapture, emptyLibrary } from "../../src/domain/library";
import { runReadingAgent } from "../../src/ai/agent";

afterEach(() => vi.unstubAllGlobals());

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
