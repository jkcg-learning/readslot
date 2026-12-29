import { expect, it } from "vitest";
import { addCapture, emptyLibrary } from "../../src/domain/library";
import { runReadingTool } from "../../src/domain/reading-tools";

function shelf() {
  const library = emptyLibrary();
  addCapture(
    library,
    {
      url: "https://example.com/short",
      title: "Short page",
      sourceText: "word ".repeat(220),
    },
    "2026-12-01T00:00:00.000Z",
  );
  addCapture(
    library,
    {
      url: "https://example.com/long",
      title: "Long page",
      sourceText: "word ".repeat(2200),
    },
    "2026-12-02T00:00:00.000Z",
  );
  library.items[0]!.dueAt = "2026-12-10T00:00:00.000Z";
  library.items[0]!.estimatedMinutes = 8;
  library.items[1]!.dueAt = "2026-12-03T00:00:00.000Z";
  library.items[1]!.estimatedMinutes = 25;
  return library;
}

it("lists queued pages without article text", () => {
  const result = JSON.parse(
    runReadingTool(shelf(), "list_saved_pages", { status: "queued" }),
  ) as { count: number; pages: { title: string }[] };
  expect(result.count).toBe(2);
  expect(result.pages.map((page) => page.title)).toEqual([
    "Short page",
    "Long page",
  ]);
  expect(JSON.stringify(result)).not.toContain("word");
  expect(JSON.stringify(result)).not.toContain("estimatedMinutes");
});

it("chooses the next read with the queue rules", () => {
  const library = shelf();
  const result = JSON.parse(
    runReadingTool(library, "choose_next_read", { minutes: 10 }),
  ) as {
    next: { id: string; title: string; url: string };
    urgent: { title: string } | null;
  };
  expect(result.next.title).toBe("Short page");
  expect(result.next.url).toBe("https://example.com/short");
  expect(result.next.id).toBe(library.items[0]!.id);
  expect(result.urgent?.title).toBe("Long page");
});

it("sums estimated minutes and does not guess missing estimates", () => {
  const library = shelf();
  library.items[1]!.estimatedMinutes = null;
  const result = JSON.parse(
    runReadingTool(library, "sum_reading_minutes", { status: "queued" }),
  ) as {
    totalMinutes: number;
    missingEstimateCount: number;
  };
  expect(result.totalMinutes).toBe(8);
  expect(result.missingEstimateCount).toBe(1);
});

it("explains an unknown tool and a bad status", () => {
  expect(() => runReadingTool(shelf(), "delete_page", {})).toThrow(
    "Unknown tool",
  );
  expect(() =>
    runReadingTool(shelf(), "list_saved_pages", { status: "soon" }),
  ).toThrow("status must be");
});
