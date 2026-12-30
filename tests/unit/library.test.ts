import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addCapture,
  emptyLibrary,
  encodeBackup,
  librarySchema,
  mergeBackup,
  parseBackup,
  recommend,
  reminders,
  removeItem,
  reviewSummary,
  type Summary,
} from "../../src/domain/library";
import { changeLibrary, loadLibrary } from "../../src/storage/library";

afterEach(() => {
  vi.unstubAllGlobals();
});

const early = "2026-12-10T10:00:00.000Z";
const later = "2026-12-12T10:00:00.000Z";
function fixture() {
  const library = emptyLibrary();
  const first = addCapture(
    library,
    {
      url: "https://example.com/long",
      title: "Long urgent page",
      sourceText: "Reading is useful.",
    },
    early,
  );
  const second = addCapture(
    library,
    {
      url: "https://example.com/short",
      title: "Short later page",
      sourceText: "A shorter page.",
    },
    later,
  );
  Object.assign(library.items[0]!, { dueAt: early, estimatedMinutes: 25 });
  Object.assign(library.items[1]!, { dueAt: later, estimatedMinutes: 8 });
  return { library, first, second };
}
function draft(itemId: string): Summary {
  return {
    id: crypto.randomUUID(),
    itemId,
    originalText: "A useful insight.",
    text: "A useful insight.",
    status: "draft",
    sourceKind: "article",
    suggestedTopics: [],
    suggestedActions: [],
    model: "test",
    createdAt: early,
    reviewedAt: null,
  };
}

describe("reading choices", () => {
  it("keeps the urgent item visible when a later read fits ten minutes", () => {
    const { library, first, second } = fixture();
    const result = recommend(library.items, 10);
    expect(result.next?.id).toBe(second);
    expect(result.urgent?.id).toBe(first);
    expect(result.nothingFits).toBe(false);
  });
  it("explains no-fit, orders undated items last, and excludes finished reads", () => {
    const { library, first, second } = fixture();
    expect(recommend(library.items, null).next?.id).toBe(first);
    expect(recommend(library.items, 5)).toMatchObject({
      nothingFits: true,
      next: { id: second },
    });
    library.items[0]!.status = "read";
    library.items[1]!.status = "archived";
    expect(recommend(library.items, null).next).toBeNull();
  });
  it("preserves notes on duplicate capture and rejects executable or credential-bearing URLs", () => {
    const { library, first } = fixture();
    library.items[0]!.notes = "Keep this";
    expect(
      addCapture(library, {
        url: library.items[0]!.url,
        title: "Changed",
        sourceText: "",
      }),
    ).toBe(first);
    expect(library.items).toHaveLength(2);
    expect(library.items[0]!.notes).toBe("Keep this");
    for (const url of ["javascript:alert(1)", "https://user:pass@example.com/"])
      expect(() =>
        addCapture(library, { url, title: "Bad", sourceText: "" }),
      ).toThrow();
  });
  it("adds a link-only recommendation without source text", () => {
    const fetchPage = vi.fn();
    vi.stubGlobal("fetch", fetchPage);
    const library = emptyLibrary();
    addCapture(library, {
      url: "https://example.com/rag",
      title: "RAG intro",
      sourceText: "",
    });
    expect(library.items[0]?.url).toBe("https://example.com/rag");
    expect(library.items[0]?.title).toBe("RAG intro");
    expect(library.items[0]?.sourceText).toBe("");
    expect(library.items[0]?.status).toBe("queued");
    expect(library.items[0]?.sourceKind).toBe("article");
    expect(library.items[0]?.estimatedMinutes).toBeNull();
    expect(fetchPage).not.toHaveBeenCalled();
  });
});

describe("review history and reminders", () => {
  it("preserves original text and earlier approval when another draft is rejected", () => {
    const { library, first } = fixture();
    const original = draft(first);
    const next = draft(first);
    library.summaries.push(original, next);
    reviewSummary(
      library,
      original.id,
      "approved",
      "Edited useful insight.",
      early,
    );
    reviewSummary(library, next.id, "rejected", "Untrusted new draft.", later);
    expect(original.originalText).toBe("A useful insight.");
    expect(original.text).toBe("Edited useful insight.");
    expect(original.status).toBe("approved");
    expect(next.status).toBe("rejected");
    expect(() =>
      reviewSummary(library, original.id, "rejected", "Change"),
    ).toThrow();
  });
  it("excludes finished reads and completed follow-ups and removes attached records on delete", () => {
    const { library, first } = fixture();
    library.items[0]!.remindAt = early;
    library.summaries.push(draft(first));
    library.followups.push({
      id: crypto.randomUUID(),
      itemId: first,
      type: "reread",
      title: "Read again",
      dueAt: later,
      notify: true,
      completedAt: null,
    });
    expect(reminders(library)).toHaveLength(2);
    library.items[0]!.status = "read";
    expect(reminders(library)).toHaveLength(1);
    library.followups[0]!.completedAt = later;
    expect(reminders(library)).toHaveLength(0);
    removeItem(library, first);
    expect(library.summaries).toHaveLength(0);
    expect(library.followups).toHaveLength(0);
  });
});

describe("backup boundary", () => {
  it("refuses a library larger than its own restore limit", () => {
    const { library } = fixture();
    const template = library.items[0]!;
    const content = "x".repeat(100_000);
    library.items = Array.from({ length: 105 }, (_, index) => ({
      ...template,
      id: crypto.randomUUID(),
      url: `https://example.com/${index}`,
      sourceText: content,
      notes: content,
    }));
    expect(() => encodeBackup(library)).toThrow("20 MB backup limit");
  });
  it("round-trips approved history and merges conflicts without replacing notes", () => {
    const { library, first } = fixture();
    library.summaries.push(draft(first));
    reviewSummary(
      library,
      library.summaries[0]!.id,
      "approved",
      "Approved",
      early,
    );
    expect(parseBackup(encodeBackup(library))).toEqual(library);
    expect(mergeBackup(library, parseBackup(JSON.stringify(library)))).toEqual(
      library,
    );
    const incoming = structuredClone(library);
    incoming.items[0]!.notes = "Changed elsewhere";
    const merged = mergeBackup(library, incoming);
    expect(merged.items).toHaveLength(3);
    expect(merged.items[0]!.notes).toBe("");
    const copy = merged.items.find(
      (item) => item.notes === "Changed elsewhere",
    )!;
    expect(merged.summaries.some((entry) => entry.itemId === copy.id)).toBe(
      true,
    );
  });
  it("rejects unknown versions, duplicate IDs, broken references, and secrets", () => {
    const { library } = fixture();
    for (const value of [
      { ...library, version: 2 },
      { ...library, items: [library.items[0], library.items[0]] },
      { ...library, groqKey: "secret" },
      { ...library, geminiKey: "secret" },
      { ...library, summaries: [draft(crypto.randomUUID())] },
    ])
      expect(() => parseBackup(JSON.stringify(value))).toThrow();
    expect(
      librarySchema.safeParse({
        ...library,
        items: [{ ...library.items[0], dueAt: "tomorrow" }],
      }).success,
    ).toBe(false);
  });
});

describe("local transaction durability", () => {
  it("serializes competing writes and preserves data when validation fails", async () => {
    await changeLibrary((library) => Object.assign(library, emptyLibrary()));
    await Promise.all([
      changeLibrary((library) =>
        addCapture(library, {
          url: "https://example.com/one",
          title: "One",
          sourceText: "",
        }),
      ),
      changeLibrary((library) =>
        addCapture(library, {
          url: "https://example.com/two",
          title: "Two",
          sourceText: "",
        }),
      ),
    ]);
    expect((await loadLibrary()).items).toHaveLength(2);
    await expect(
      changeLibrary((library) => {
        library.items[0]!.estimatedMinutes = -1;
      }),
    ).rejects.toThrow();
    expect((await loadLibrary()).items[0]!.estimatedMinutes).toBeNull();
  });
});
