import { z } from "zod";

/** Bound saved libraries and backups equally so every committed library can be restored. */
export const MAX_BACKUP_BYTES = 20_000_000;

const instant = z.iso.datetime();
const id = z.uuid();
const topic = z.string().trim().min(1).max(60);
const safeUrl = z
  .url()
  .max(8000)
  .refine((value) => {
    const parsed = new URL(value);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
    );
  }, "Use an HTTP(S) URL without embedded credentials.");

/** A saved page; timestamps are UTC instants and estimates are whole minutes. */
export const itemSchema = z
  .object({
    id,
    url: safeUrl,
    title: z.string().trim().min(1).max(500),
    faviconUrl: safeUrl.nullable().default(null),
    sourceText: z.string().max(100_000),
    sourceKind: z.enum(["article", "pasted"]),
    estimatedMinutes: z.number().int().min(1).max(1440).nullable(),
    topics: z.array(topic).max(30),
    dueAt: instant.nullable(),
    remindAt: instant.nullable(),
    status: z.enum(["queued", "reading", "read", "archived"]),
    notes: z.string().max(100_000),
    createdAt: instant,
    updatedAt: instant,
    readAt: instant.nullable(),
  })
  .strict();

/** A generated draft and its retained human decision; original text never changes. */
export const summarySchema = z
  .object({
    id,
    itemId: id,
    originalText: z.string().max(20_000),
    text: z.string().max(20_000),
    status: z.enum(["draft", "approved", "rejected"]),
    sourceKind: z.enum(["article", "pasted", "notes"]),
    suggestedTopics: z.array(topic).max(10),
    suggestedActions: z.array(z.string().max(300)).max(10),
    model: z.string().max(100),
    createdAt: instant,
    reviewedAt: instant.nullable(),
  })
  .strict();

/** One explicitly scheduled next step attached to a saved page. */
export const followupSchema = z
  .object({
    id,
    itemId: id,
    type: z.enum(["reread", "action", "progress"]),
    title: z.string().trim().min(1).max(300),
    dueAt: instant,
    notify: z.boolean(),
    completedAt: instant.nullable(),
  })
  .strict();

/** Versioned local data and backup format. Credentials are deliberately absent. */
export const librarySchema = z
  .object({
    version: z.literal(1),
    items: z.array(itemSchema).max(2000),
    summaries: z.array(summarySchema).max(10_000),
    followups: z.array(followupSchema).max(10_000),
  })
  .strict()
  .superRefine((library, ctx) => {
    const itemIds = new Set(library.items.map((item) => item.id));
    for (const [name, records] of Object.entries({
      items: library.items,
      summaries: library.summaries,
      followups: library.followups,
    })) {
      if (new Set(records.map((record) => record.id)).size !== records.length) {
        ctx.addIssue({ code: "custom", message: `Duplicate IDs in ${name}.` });
      }
    }
    for (const record of [...library.summaries, ...library.followups]) {
      if (!itemIds.has(record.itemId))
        ctx.addIssue({
          code: "custom",
          message: "A record refers to a missing page.",
        });
    }
  });

/** Persisted page type, derived from the validated contract. */
export type ReadingItem = z.infer<typeof itemSchema>;
/** Human-review history record. */
export type Summary = z.infer<typeof summarySchema>;
/** Scheduled next-step record. */
export type Followup = z.infer<typeof followupSchema>;
/** Complete credential-free local data snapshot. */
export type Library = z.infer<typeof librarySchema>;
/** Plain text returned by explicit page capture. */
export type Capture = {
  url: string;
  title: string;
  sourceText: string;
  faviconUrl?: string | null;
};

/** Create a fresh schema-versioned library. */
export function emptyLibrary(): Library {
  return { version: 1, items: [], summaries: [], followups: [] };
}

/** Add a captured page, preserving existing notes when its exact normalized URL exists. */
export function addCapture(
  library: Library,
  capture: Capture,
  now = new Date().toISOString(),
): string {
  const url = new URL(safeUrl.parse(capture.url)).href;
  const existing = library.items.find((item) => item.url === url);
  if (existing) return existing.id;
  const sourceText = capture.sourceText.slice(0, 100_000);
  const item = itemSchema.parse({
    id: crypto.randomUUID(),
    url,
    title: capture.title.slice(0, 500) || new URL(url).hostname,
    faviconUrl: safeUrl.safeParse(capture.faviconUrl).success
      ? capture.faviconUrl
      : null,
    sourceText,
    sourceKind: "article",
    estimatedMinutes: sourceText
      ? Math.max(1, Math.ceil(sourceText.trim().split(/\s+/).length / 220))
      : null,
    topics: [],
    dueAt: null,
    remindAt: null,
    status: "queued",
    notes: "",
    createdAt: now,
    updatedAt: now,
    readAt: null,
  });
  library.items.push(item);
  return item.id;
}

/** Select a deterministic next read and expose any earlier-deadline item that did not fit. */
export function recommend(items: ReadingItem[], minutes: number | null) {
  const pending = items
    .filter((item) => ["queued", "reading"].includes(item.status))
    .sort(
      (a, b) =>
        (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999") ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );
  const first = pending[0] ?? null;
  if (minutes === null)
    return { next: first, urgent: null, nothingFits: false };
  const fitting = pending.find(
    (item) =>
      item.estimatedMinutes !== null && item.estimatedMinutes <= minutes,
  );
  const shortest =
    [...pending].sort(
      (a, b) =>
        (a.estimatedMinutes ?? Infinity) - (b.estimatedMinutes ?? Infinity),
    )[0] ?? null;
  const next = fitting ?? shortest;
  return {
    next,
    urgent: next && first && next.id !== first.id ? first : null,
    nothingFits: pending.length > 0 && !fitting,
  };
}

/** Record an explicit review; rejected drafts do not alter any earlier approved revision. */
export function reviewSummary(
  library: Library,
  summaryId: string,
  decision: "approved" | "rejected",
  text: string,
  now = new Date().toISOString(),
) {
  const summary = library.summaries.find((entry) => entry.id === summaryId);
  if (!summary || summary.status !== "draft")
    throw new Error("This draft has already been reviewed.");
  if (decision === "approved" && !text.trim())
    throw new Error("An approved summary cannot be empty.");
  summary.text = text.trim();
  summary.status = decision;
  summary.reviewedAt = now;
}

/** Remove a page and all locally attached knowledge and next steps. */
export function removeItem(library: Library, itemId: string) {
  library.items = library.items.filter((item) => item.id !== itemId);
  library.summaries = library.summaries.filter(
    (summary) => summary.itemId !== itemId,
  );
  library.followups = library.followups.filter(
    (followup) => followup.itemId !== itemId,
  );
}

/** Validate an entire backup before any storage mutation. */
export function parseBackup(text: string): Library {
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES)
    throw new Error("Backup exceeds the 20 MB import limit.");
  try {
    return librarySchema.parse(JSON.parse(text));
  } catch {
    throw new Error(
      "This is not a supported ReadSlot backup. Your library has not changed.",
    );
  }
}

/** Serialize validated data within the same byte limit used by import. */
export function encodeBackup(library: Library): string {
  const text = JSON.stringify(library);
  if (new TextEncoder().encode(text).length > MAX_BACKUP_BYTES) {
    throw new Error(
      "The local library has reached its 20 MB backup limit. Export your saved library, then remove unneeded pages or source text before adding more.",
    );
  }
  return text;
}

/** Merge a backup by ID, keeping divergent records and remapping their relationships. */
export function mergeBackup(local: Library, incoming: Library): Library {
  const result = structuredClone(local);
  const remap = new Map<string, string>();
  for (const item of incoming.items) {
    const existing = result.items.find((entry) => entry.id === item.id);
    if (existing && JSON.stringify(existing) === JSON.stringify(item)) {
      remap.set(item.id, item.id);
      continue;
    }
    const imported = structuredClone(item);
    if (existing) imported.id = crypto.randomUUID();
    remap.set(item.id, imported.id);
    result.items.push(imported);
  }
  for (const name of ["summaries", "followups"] as const) {
    for (const record of incoming[name]) {
      const imported = {
        ...structuredClone(record),
        itemId: remap.get(record.itemId) ?? record.itemId,
      };
      const existing = result[name].find((entry) => entry.id === imported.id);
      if (existing && JSON.stringify(existing) === JSON.stringify(imported))
        continue;
      if (existing) imported.id = crypto.randomUUID();
      if (name === "summaries")
        result.summaries.push(summarySchema.parse(imported));
      else result.followups.push(followupSchema.parse(imported));
    }
  }
  return librarySchema.parse(result);
}

/** A deduplicated reminder candidate with its original scheduled instant. */
export type Reminder = {
  key: string;
  title: string;
  at: number;
  itemId: string;
};

/** Derive reminders from current domain state; completed/archived records never notify. */
export function reminders(library: Library): Reminder[] {
  return [
    ...library.items
      .filter(
        (item) => ["queued", "reading"].includes(item.status) && item.remindAt,
      )
      .map((item) => ({
        key: `${item.id}@${item.remindAt}`,
        title: item.title,
        at: Date.parse(item.remindAt!),
        itemId: item.id,
      })),
    ...library.followups
      .filter(
        (followup) =>
          followup.notify &&
          !followup.completedAt &&
          library.items.some(
            (item) => item.id === followup.itemId && item.status !== "archived",
          ),
      )
      .map((followup) => ({
        key: `${followup.id}@${followup.dueAt}`,
        title: followup.title,
        at: Date.parse(followup.dueAt),
        itemId: followup.itemId,
      })),
  ].sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}
