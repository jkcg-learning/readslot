import { afterEach, expect, it, vi } from "vitest";
import { generateInsights } from "../../src/ai/groq";

afterEach(() => vi.unstubAllGlobals());
it("does not send a request without a key or usable source", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(generateInsights("", "Text", "summary")).rejects.toThrow();
  await expect(generateInsights("user-key", "", "summary")).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
it("bounds source input and returns only a validated unapproved draft", async () => {
  const fetcher = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: "A draft",
                topics: ["Focus"],
                actions: [],
              }),
            },
          },
        ],
      }),
    ),
  );
  vi.stubGlobal("fetch", fetcher);
  const result = await generateInsights(
    "user-key",
    "a".repeat(20_000),
    "summary",
  );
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
        new Response(
          JSON.stringify({
            choices: [
              {
                message: { content: '{"summary":"bad","unexpected":"action"}' },
              },
            ],
          }),
        ),
      ),
  );
  await expect(
    generateInsights("user-key", "Source", "summary"),
  ).rejects.toThrow("quota");
  await expect(
    generateInsights("user-key", "Source", "summary"),
  ).rejects.toThrow("unsupported");
});
