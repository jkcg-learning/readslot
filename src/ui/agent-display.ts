const toolLabels = {
  list_saved_pages: "Pages",
  choose_next_read: "Next read",
  sum_reading_minutes: "Total time",
  search_web: "Search",
  fetch_page: "Fetch page",
  search_open_library: "Open Library",
  research_notes: "Notes",
  show_research_dashboard: "Dashboard",
} as const;

type ToolName = keyof typeof toolLabels;

/** Readable chip text for one agent tool call. */
export type ToolCallDisplay = {
  label: string;
  details: string[];
};

/** Turn a tool name and argument JSON into button-style labels. */
export function describeToolCall(
  tool: string,
  argumentsJson: string | null,
): ToolCallDisplay {
  const args = parseObject(argumentsJson);
  return {
    label: toolLabel(tool),
    details: argumentDetails(tool, args),
  };
}

/** A saved page the agent recommended, ready to open in a new tab. */
export type RecommendedRead = {
  id: string;
  title: string;
  url: string;
  estimatedMinutes: number | null;
};

/** Match the last next-read tool result to a saved library page. */
export function recommendedRead(
  steps: { tool: string | null; result: string | null }[],
  items: {
    id: string;
    title: string;
    url: string;
    estimatedMinutes: number | null;
  }[],
): RecommendedRead | null {
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const step = steps[index]!;
    if (step.tool !== "choose_next_read" || !step.result) continue;
    const parsed = parseJson(step.result);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return null;
    const next = (parsed as { next?: unknown }).next;
    if (!next || typeof next !== "object" || Array.isArray(next)) return null;
    const record = next as { id?: unknown; title?: unknown };
    const item =
      typeof record.id === "string"
        ? items.find((entry) => entry.id === record.id)
        : typeof record.title === "string"
          ? items.find((entry) => entry.title === record.title)
          : undefined;
    if (!item || !isOpenableUrl(item.url)) return null;
    return {
      id: item.id,
      title: item.title,
      url: item.url,
      estimatedMinutes: item.estimatedMinutes,
    };
  }
  return null;
}

const CHIP_RESULT_CHARS = 4_000;

/** Turn a tool result into a short sentence, or keep a tool error as written. */
export function describeToolResult(
  tool: string,
  result: string | null,
): string {
  if (!result) return "";
  if (tool === "show_research_dashboard")
    return truncateChipText(dashboardChipText(result));
  const parsed = parseJson(result);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return truncateChipText(result);
  switch (tool) {
    case "list_saved_pages":
      return describeListResult(parsed as ListResult);
    case "choose_next_read":
      return describeChoiceResult(parsed as ChoiceResult);
    case "sum_reading_minutes":
      return describeSumResult(parsed as SumResult);
    case "search_web":
    case "fetch_page":
    case "search_open_library":
    case "research_notes":
      return truncateChipText(result);
    default:
      return truncateChipText(result);
  }
}

function toolLabel(tool: string): string {
  if (tool in toolLabels) return toolLabels[tool as ToolName];
  return tool;
}

function argumentDetails(
  tool: string,
  args: Record<string, unknown> | null,
): string[] {
  if (!args) return [];
  const details: string[] = [];
  switch (tool) {
    case "list_saved_pages":
    case "sum_reading_minutes":
      if (typeof args.status === "string")
        details.push(statusLabel(args.status));
      if (tool === "sum_reading_minutes" && args.overdueOnly === true)
        details.push("Overdue only");
      return details;
    case "choose_next_read":
      if (typeof args.minutes === "number") details.push(`${args.minutes} min`);
      else if (args.minutes === null) details.push("Any time");
      return details;
    default:
      return details;
  }
}

function describeSumResult(result: SumResult): string {
  const status = statusPhrase(result.status);
  const pages = `${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"}`;
  const missing =
    result.missingEstimateCount > 0
      ? ` ${result.missingEstimateCount} without an estimate.`
      : "";
  return `${result.totalMinutes} ${status} minutes across ${pages}.${missing}`;
}

function describeChoiceResult(result: ChoiceResult): string {
  if (result.nothingFits || !result.next)
    return result.urgent
      ? `No page fits this time. More urgent, needs longer: ${result.urgent.title}.`
      : "No queued page fits this time.";
  const minutes =
    result.next.estimatedMinutes !== null
      ? ` · ${result.next.estimatedMinutes} min`
      : "";
  const urgent =
    result.urgent && result.urgent.title !== result.next.title
      ? ` More urgent, needs longer: ${result.urgent.title}.`
      : "";
  return `${result.next.title}${minutes}.${urgent}`;
}

function describeListResult(result: ListResult): string {
  if (!result.pages.length) return "No saved pages matched.";
  return result.pages
    .map((page) =>
      page.topics?.length
        ? `${page.title} (${page.topics.join(" / ")})`
        : page.title,
    )
    .join(" · ");
}

function statusLabel(status: string): string {
  switch (status) {
    case "queued":
      return "Queued pages";
    case "reading":
      return "Pages in progress";
    case "read":
      return "Finished pages";
    case "archived":
      return "Archived pages";
    case "all":
      return "All pages";
    default:
      return status;
  }
}

function statusPhrase(status: string): string {
  switch (status) {
    case "queued":
      return "queued";
    case "reading":
      return "in-progress";
    case "read":
      return "finished";
    case "archived":
      return "archived";
    case "all":
      return "saved";
    default:
      return status;
  }
}

function truncateChipText(text: string): string {
  if (text.length <= CHIP_RESULT_CHARS) return text;
  return `${text.slice(0, CHIP_RESULT_CHARS)}\n[Chip text truncated.]`;
}

function dashboardChipText(result: string): string {
  const parsed = parseJson(result);
  if (
    parsed &&
    typeof parsed === "object" &&
    !Array.isArray(parsed) &&
    "$prefab" in parsed
  )
    return "";
  return result;
}

function parseObject(raw: string | null): Record<string, unknown> | null {
  const parsed = parseJson(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return null;
  return parsed as Record<string, unknown>;
}

function parseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isOpenableUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      ["http:", "https:"].includes(parsed.protocol) &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

type SumResult = {
  status: string;
  pageCount: number;
  missingEstimateCount: number;
  totalMinutes: number;
};

type ChoiceResult = {
  next: { title: string; estimatedMinutes: number | null } | null;
  urgent: { title: string } | null;
  nothingFits: boolean;
};

type ListResult = {
  pages: { title: string; topics?: string[] }[];
};
