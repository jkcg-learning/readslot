import { expect, it } from "vitest";
import {
  describeToolCall,
  describeToolResult,
  recommendedRead,
} from "../../src/ui/agent-display";

it("labels a minute-total tool call without function syntax", () => {
  expect(
    describeToolCall("sum_reading_minutes", '{"status":"queued"}'),
  ).toEqual({
    label: "Total time",
    details: ["Queued pages"],
  });
});

it("labels a next-read tool call with the available minutes", () => {
  expect(describeToolCall("choose_next_read", '{"minutes":10}')).toEqual({
    label: "Next read",
    details: ["10 min"],
  });
});

it("summarizes a minute-total result in plain language", () => {
  expect(
    describeToolResult(
      "sum_reading_minutes",
      '{"status":"queued","overdueOnly":false,"pageCount":4,"estimatedPageCount":4,"missingEstimateCount":0,"totalMinutes":145}',
    ),
  ).toBe("145 queued minutes across 4 pages.");
});

it("summarizes a next-read result with the chosen page", () => {
  expect(
    describeToolResult(
      "choose_next_read",
      '{"minutes":10,"next":{"title":"RAG vs. Graph RAG vs. Agentic RAG","status":"queued","estimatedMinutes":8,"dueAt":null,"topics":["RAG"]},"urgent":{"title":"Why Retrieval Systems Rot","status":"queued","estimatedMinutes":66,"dueAt":null,"topics":["RAG"]},"nothingFits":false}',
    ),
  ).toBe(
    "RAG vs. Graph RAG vs. Agentic RAG · 8 min. More urgent, needs longer: Why Retrieval Systems Rot.",
  );
});

it("labels a saved-page list without function syntax", () => {
  expect(describeToolCall("list_saved_pages", '{"status":"queued"}')).toEqual({
    label: "Pages",
    details: ["Queued pages"],
  });
});

it("lists saved page titles without a JSON dump", () => {
  expect(
    describeToolResult(
      "list_saved_pages",
      '{"status":"queued","count":2,"pages":[{"title":"Short page","topics":["RAG","Chunking"]},{"title":"Long page","topics":["Agents"]}]}',
    ),
  ).toBe("Short page (RAG / Chunking) · Long page (Agents)");
});

it("matches the next-read tool result to a saved page that can open", () => {
  expect(
    recommendedRead(
      [
        {
          tool: "choose_next_read",
          result:
            '{"minutes":10,"next":{"id":"11111111-1111-4111-8111-111111111111","title":"RAG vs. Graph RAG vs. Agentic RAG","url":"https://blog.dailydoseofds.com/p/rag-vs-graph-rag-vs-agentic-rag","status":"queued","estimatedMinutes":8,"dueAt":null,"topics":["RAG"]},"urgent":null,"nothingFits":false}',
        },
      ],
      [
        {
          id: "11111111-1111-4111-8111-111111111111",
          title: "RAG vs. Graph RAG vs. Agentic RAG",
          url: "https://blog.dailydoseofds.com/p/rag-vs-graph-rag-vs-agentic-rag",
          estimatedMinutes: 8,
        },
      ],
    ),
  ).toEqual({
    id: "11111111-1111-4111-8111-111111111111",
    title: "RAG vs. Graph RAG vs. Agentic RAG",
    url: "https://blog.dailydoseofds.com/p/rag-vs-graph-rag-vs-agentic-rag",
    estimatedMinutes: 8,
  });
});

it("does not invent a recommendation when the next-read result has no page", () => {
  expect(
    recommendedRead(
      [
        {
          tool: "choose_next_read",
          result: '{"minutes":10,"next":null,"urgent":null,"nothingFits":true}',
        },
      ],
      [
        {
          id: "11111111-1111-4111-8111-111111111111",
          title: "RAG vs. Graph RAG vs. Agentic RAG",
          url: "https://blog.dailydoseofds.com/p/rag-vs-graph-rag-vs-agentic-rag",
          estimatedMinutes: 8,
        },
      ],
    ),
  ).toBeNull();
});

it("keeps a tool error readable when the result is not JSON", () => {
  expect(
    describeToolResult(
      "sum_reading_minutes",
      'status must be "queued", "reading", "read", "archived", or "all".',
    ),
  ).toBe('status must be "queued", "reading", "read", "archived", or "all".');
});
