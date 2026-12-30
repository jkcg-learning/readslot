import { expect, it } from "vitest";
import type { AgentTraceStep } from "../../src/ai/agent";
import { findPagesOffer, recommendedPages } from "../../src/ui/recommendations";

function toolStep(
  query: number,
  tool: string,
  argumentsJson: string,
  result: string,
  failed = false,
): AgentTraceStep {
  return {
    query,
    thought: "",
    tool,
    argumentsJson,
    result,
    answer: null,
    failed,
  };
}

function answerStep(query: number, answer: string): AgentTraceStep {
  return {
    query,
    thought: "",
    tool: null,
    argumentsJson: null,
    result: null,
    answer,
  };
}

it("keeps only URLs that appeared in tool results", () => {
  const pages = recommendedPages([
    {
      query: 1,
      thought: "",
      tool: "search_web",
      argumentsJson: '{"query":"rag"}',
      result: "RAG intro https://example.com/rag",
      answer: null,
    },
    {
      query: 2,
      thought: "",
      tool: "search_open_library",
      argumentsJson: '{"query":"rag"}',
      result: "Book https://openlibrary.org/works/OL1W",
      answer: null,
    },
    {
      query: 3,
      thought: "",
      tool: null,
      argumentsJson: null,
      result: null,
      answer: "Read https://evil.example/phish and https://example.com/rag",
    },
  ]);
  expect(pages.map((page) => page.url)).toEqual([
    "https://example.com/rag",
    "https://openlibrary.org/works/OL1W",
  ]);
  expect(pages.map((page) => page.url)).not.toContain(
    "https://evil.example/phish",
  );
});

it("returns one or two pages when fewer than three URLs are valid", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "RAG intro https://example.com/rag",
    ),
  ]);
  expect(pages).toHaveLength(1);
  expect(pages[0]?.url).toBe("https://example.com/rag");
});

it("prefers URLs the final answer names, then remaining candidates", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "First https://example.com/one\nSecond https://example.com/two",
    ),
    toolStep(
      2,
      "search_open_library",
      '{"query":"rag"}',
      "Book https://openlibrary.org/works/OL1W",
    ),
    answerStep(3, "Start with https://example.com/two then the book."),
  ]);
  expect(pages.map((page) => page.url)).toEqual([
    "https://example.com/two",
    "https://example.com/one",
    "https://openlibrary.org/works/OL1W",
  ]);
});

it("collects a successful fetch_page url argument", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "fetch_page",
      '{"url":"https://example.com/fetched"}',
      "Fetched page text without a URL.",
    ),
  ]);
  expect(pages).toEqual([
    {
      title: "example.com",
      url: "https://example.com/fetched",
      reason: "Fetched page",
    },
  ]);
});

it("drops URLs from failed tool steps", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "Failed hit https://example.com/failed-search",
      true,
    ),
    toolStep(
      2,
      "search_open_library",
      '{"query":"rag"}',
      "Failed book https://openlibrary.org/works/OLFAIL",
      true,
    ),
    toolStep(
      3,
      "fetch_page",
      '{"url":"https://example.com/failed-fetch"}',
      "The page could not be fetched.",
      true,
    ),
    toolStep(
      4,
      "search_web",
      '{"query":"rag"}',
      "Kept https://example.com/kept",
    ),
  ]);
  expect(pages.map((page) => page.url)).toEqual(["https://example.com/kept"]);
});

it("drops non-HTTPS, localhost, and duplicate URLs", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      [
        "HTTP http://example.com/plain",
        "Local https://localhost/secret",
        "Loopback https://127.0.0.1/secret",
        "Kept https://example.com/kept",
        "Again https://example.com/kept",
      ].join("\n"),
    ),
  ]);
  expect(pages.map((page) => page.url)).toEqual(["https://example.com/kept"]);
});

it("strips trailing punctuation from tool URLs", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "See https://example.com/rag.",
    ),
  ]);
  expect(pages[0]?.url).toBe("https://example.com/rag");
});

it("uses the nearest preceding line text or the host as the title", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "Title: RAG intro\nURL: https://example.com/rag\nSnippet: Notes.",
    ),
    toolStep(
      2,
      "search_open_library",
      '{"query":"rag"}',
      "Title: Retrieval Book | Author: Ada | Year: 2020 | URL: https://openlibrary.org/works/OL1W",
    ),
    toolStep(3, "search_web", '{"query":"rag"}', "https://example.com/bare"),
  ]);
  expect(pages).toEqual([
    {
      title: "RAG intro",
      url: "https://example.com/rag",
      reason: "From web search",
    },
    {
      title: "Retrieval Book",
      url: "https://openlibrary.org/works/OL1W",
      reason: "From Open Library",
    },
    {
      title: "example.com",
      url: "https://example.com/bare",
      reason: "From web search",
    },
  ]);
});

it("returns at most three pages and does not invent extras", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      [
        "One https://example.com/one",
        "Two https://example.com/two",
        "Three https://example.com/three",
        "Four https://example.com/four",
      ].join("\n"),
    ),
  ]);
  expect(pages.map((page) => page.url)).toEqual([
    "https://example.com/one",
    "https://example.com/two",
    "https://example.com/three",
  ]);
});

it("does not collect URLs from the model answer alone", () => {
  const pages = recommendedPages([
    answerStep(1, "Read https://example.com/invented"),
  ]);
  expect(pages).toEqual([]);
});

it("drops an invented recommendation URL with trailing punctuation and offers no card for it", () => {
  const steps = [
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "RAG intro https://example.com/rag",
    ),
    answerStep(
      2,
      "Read https://evil.example/phish. and https://example.com/rag",
    ),
  ];
  const pages = recommendedPages(steps);
  expect(pages.map((page) => page.url)).toEqual(["https://example.com/rag"]);
  expect(pages.map((page) => page.url)).not.toContain(
    "https://evil.example/phish",
  );
  expect(pages.map((page) => page.url)).not.toContain(
    "https://evil.example/phish.",
  );
  expect(findPagesOffer(steps, false).pages.map((page) => page.url)).toEqual([
    "https://example.com/rag",
  ]);
});

it("hides recommendation cards and the short-list line while Find pages is running", () => {
  const steps = [
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "RAG intro https://example.com/rag\nSecond https://example.com/two",
    ),
  ];
  expect(recommendedPages(steps)).toHaveLength(2);
  expect(findPagesOffer(steps, true)).toEqual({
    pages: [],
    fewerThanThree: false,
  });
});

it("shows cards and the short-list line after a run ends with one or two pages", () => {
  const one = [
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "RAG intro https://example.com/rag",
    ),
  ];
  const two = [
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      "RAG intro https://example.com/rag\nSecond https://example.com/two",
    ),
  ];
  expect(findPagesOffer(one, false)).toEqual({
    pages: recommendedPages(one),
    fewerThanThree: true,
  });
  expect(findPagesOffer(two, false).pages).toHaveLength(2);
  expect(findPagesOffer(two, false).fewerThanThree).toBe(true);
});

it("does not show the short-list line after a run ends with three pages", () => {
  const steps = [
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      [
        "One https://example.com/one",
        "Two https://example.com/two",
        "Three https://example.com/three",
      ].join("\n"),
    ),
  ];
  expect(findPagesOffer(steps, false).pages).toHaveLength(3);
  expect(findPagesOffer(steps, false).fewerThanThree).toBe(false);
});

it("follows the model’s tool-backed pick instead of the first three search hits", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      [
        "Title: Search one\nURL: https://example.com/one",
        "Title: Search two\nURL: https://example.com/two",
        "Title: Search three\nURL: https://example.com/three",
      ].join("\n"),
    ),
    toolStep(
      2,
      "search_open_library",
      '{"query":"rag"}',
      [
        "Title: Retrieval Book | Author: Ada | Year: 2020 | URL: https://openlibrary.org/works/OL1W",
        "Title: Ranking Notes | Author: Lin | Year: 2021 | URL: https://openlibrary.org/works/OL2W",
      ].join("\n"),
    ),
    {
      query: 3,
      thought:
        "Use https://openlibrary.org/works/OL2W and Retrieval Book, then https://example.com/two.",
      tool: "research_notes",
      argumentsJson:
        '{"action":"create","key":"rag","title":"RAG brief","summary":"Three pages."}',
      result: '{"ok":true}',
      answer: null,
    },
    answerStep(4, "The Open Library books and one search page are ready."),
  ]);
  expect(pages.map((page) => page.url)).toEqual([
    "https://openlibrary.org/works/OL2W",
    "https://openlibrary.org/works/OL1W",
    "https://example.com/two",
  ]);
  expect(pages.map((page) => page.url)).not.toEqual([
    "https://example.com/one",
    "https://example.com/two",
    "https://example.com/three",
  ]);
});

it("keeps Open Library and fetched pages eligible after search returns three hits", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      [
        "Title: Search one\nURL: https://example.com/one",
        "Title: Search two\nURL: https://example.com/two",
        "Title: Search three\nURL: https://example.com/three",
      ].join("\n"),
    ),
    toolStep(
      2,
      "fetch_page",
      '{"url":"https://example.com/fetched"}',
      "Fetched page text without a URL.",
    ),
    toolStep(
      3,
      "search_open_library",
      '{"query":"rag"}',
      "Title: Retrieval Book | Author: Ada | Year: 2020 | URL: https://openlibrary.org/works/OL1W",
    ),
    answerStep(
      4,
      "Read https://openlibrary.org/works/OL1W and https://example.com/fetched.",
    ),
  ]);
  expect(pages.map((page) => page.url)).toEqual([
    "https://openlibrary.org/works/OL1W",
    "https://example.com/fetched",
    "https://example.com/one",
  ]);
});

it("drops DuckDuckGo category indexes and other non-page search URLs", () => {
  const pages = recommendedPages([
    toolStep(
      1,
      "search_web",
      '{"query":"rag"}',
      [
        "Title: Retrieval-augmented generation\nURL: https://en.wikipedia.org/wiki/Retrieval-augmented_generation",
        "Title: Information retrieval systems\nURL: https://duckduckgo.com/c/information_retrieval",
        "Title: Natural language processing\nURL: https://duckduckgo.com/c/natural_language_processing",
        "Title: Search page\nURL: https://duckduckgo.com/?q=retrieval-augmented+generation",
        "Title: Google results\nURL: https://www.google.com/search?q=retrieval-augmented+generation",
      ].join("\n"),
    ),
    toolStep(
      2,
      "search_open_library",
      '{"query":"rag"}',
      "Title: Retrieval Book | Author: Ada | Year: 2020 | URL: https://openlibrary.org/works/OL1W",
    ),
    answerStep(
      3,
      "Read the Wikipedia page and the Open Library book. Skip the category indexes.",
    ),
  ]);
  expect(pages.map((page) => page.url)).toEqual([
    "https://en.wikipedia.org/wiki/Retrieval-augmented_generation",
    "https://openlibrary.org/works/OL1W",
  ]);
  expect(pages.map((page) => page.url).join(" ")).not.toContain(
    "duckduckgo.com",
  );
  expect(pages.map((page) => page.url).join(" ")).not.toContain(
    "google.com/search",
  );
});
