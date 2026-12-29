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
