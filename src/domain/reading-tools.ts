import { recommend, type Library, type ReadingItem } from "./library";

const statuses = ["queued", "reading", "read", "archived", "all"] as const;

/** One custom reading tool the agent may call. */
export type ReadingTool = {
  name: "list_saved_pages" | "choose_next_read" | "sum_reading_minutes";
  description: string;
  schema: Record<string, unknown>;
};

/** The three local tools. The model cannot see the library without them. */
export const readingTools: ReadingTool[] = [
  {
    name: "list_saved_pages",
    description:
      "List saved pages from this Chrome profile. Use it before naming a page, deadline, or topic. It does not return article text or minute estimates.",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        status: {
          type: "string",
          enum: [...statuses],
          description:
            "Which pages to list. Use all for every status. Defaults to queued.",
        },
      },
    },
  },
  {
    name: "choose_next_read",
    description:
      "Apply ReadSlot's deadline and time rules and return the next page. Use it instead of guessing which page fits.",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        minutes: {
          type: ["integer", "null"],
          description:
            "Minutes available, from 1 to 1440. Use null when the owner did not set a time.",
        },
      },
    },
  },
  {
    name: "sum_reading_minutes",
    description:
      "Add the estimated minutes of saved pages. Use it for any total. Pages with no estimate are counted separately and are not guessed.",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        status: {
          type: "string",
          enum: [...statuses],
          description: "Which pages to add. Defaults to queued.",
        },
        overdueOnly: {
          type: "boolean",
          description:
            "When true, add only queued or reading pages whose deadline is before now.",
        },
      },
    },
  },
];

/** Run one named tool against the local library and return a JSON result. */
export function runReadingTool(
  library: Library,
  name: string,
  rawArguments: unknown,
  now = new Date().toISOString(),
): string {
  const args = asObject(rawArguments, name);
  switch (name) {
    case "list_saved_pages":
      return JSON.stringify(listSavedPages(library, args));
    case "choose_next_read":
      return JSON.stringify(chooseNextRead(library, args));
    case "sum_reading_minutes":
      return JSON.stringify(sumReadingMinutes(library, args, now));
    default:
      throw new Error(
        `Unknown tool "${name}". Use list_saved_pages, choose_next_read, or sum_reading_minutes.`,
      );
  }
}

function listSavedPages(library: Library, args: Record<string, unknown>) {
  const status = readStatus(args.status, "queued");
  const pages = selectPages(library.items, status).slice(0, 40).map(listedPage);
  return { status, count: pages.length, pages };
}

function chooseNextRead(library: Library, args: Record<string, unknown>) {
  const minutes = readMinutes(args.minutes);
  const choice = recommend(library.items, minutes);
  return {
    minutes,
    next: choice.next ? publicPage(choice.next) : null,
    urgent: choice.urgent ? publicPage(choice.urgent) : null,
    nothingFits: choice.nothingFits,
  };
}

function sumReadingMinutes(
  library: Library,
  args: Record<string, unknown>,
  now: string,
) {
  const status = readStatus(args.status, "queued");
  const overdueOnly = readFlag(args.overdueOnly);
  const pages = selectPages(library.items, status).filter((item) => {
    if (!overdueOnly) return true;
    return (
      ["queued", "reading"].includes(item.status) &&
      item.dueAt !== null &&
      item.dueAt < now
    );
  });
  const estimated = pages.filter((item) => item.estimatedMinutes !== null);
  return {
    status,
    overdueOnly,
    pageCount: pages.length,
    estimatedPageCount: estimated.length,
    missingEstimateCount: pages.length - estimated.length,
    totalMinutes: estimated.reduce(
      (total, item) => total + (item.estimatedMinutes ?? 0),
      0,
    ),
  };
}

function selectPages(items: ReadingItem[], status: (typeof statuses)[number]) {
  if (status === "all") return items;
  return items.filter((item) => item.status === status);
}

function listedPage(item: ReadingItem) {
  return {
    id: item.id,
    title: item.title,
    status: item.status,
    dueAt: item.dueAt,
    topics: item.topics,
  };
}

function publicPage(item: ReadingItem) {
  return {
    id: item.id,
    title: item.title,
    url: item.url,
    status: item.status,
    estimatedMinutes: item.estimatedMinutes,
    dueAt: item.dueAt,
    topics: item.topics,
  };
}

function asObject(raw: unknown, name: string): Record<string, unknown> {
  if (raw === undefined || raw === null || raw === "") return {};
  if (typeof raw === "string") {
    try {
      return asObject(JSON.parse(raw) as unknown, name);
    } catch (failure) {
      throw new Error(
        `${name} needs a JSON object of arguments. ${failure instanceof Error ? failure.message : "The arguments were not JSON."}`,
        { cause: failure },
      );
    }
  }
  if (typeof raw !== "object" || Array.isArray(raw))
    throw new Error(
      `${name} needs a JSON object of arguments, for example {"status":"queued"}.`,
    );
  return raw as Record<string, unknown>;
}

function readStatus(
  value: unknown,
  fallback: (typeof statuses)[number],
): (typeof statuses)[number] {
  if (value === undefined) return fallback;
  if (
    typeof value === "string" &&
    (statuses as readonly string[]).includes(value)
  )
    return value as (typeof statuses)[number];
  throw new Error(
    'status must be "queued", "reading", "read", "archived", or "all".',
  );
}

function readMinutes(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 1440
  )
    return value;
  throw new Error(
    "minutes must be a whole number from 1 to 1440, or null when no time was given.",
  );
}

function readFlag(value: unknown): boolean {
  if (value === undefined) return false;
  if (typeof value === "boolean") return value;
  throw new Error("overdueOnly must be true or false.");
}
