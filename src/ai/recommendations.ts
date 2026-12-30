import type { AgentTraceStep } from "./agent";

const MAX_RECOMMENDATIONS = 3;
const MIN_TITLE_MATCH = 8;
const HTTPS_URL = /https:\/\/[^\s<>"'\\]+/gi;

/** One tool-backed page the Find pages panel may recommend. */
export type PageRecommendation = {
  title: string;
  url: string;
  reason: string;
};

type Candidate = PageRecommendation;

type NamedHit = {
  index: number;
  candidate: Candidate;
};

/**
 * Collect at most three HTTPS pages that appeared in successful Find pages tools.
 * Prefer URLs or titles the model named in the final answer or later thoughts,
 * then remaining tool-backed candidates. Search index URLs are dropped.
 */
export function recommendedPages(
  steps: AgentTraceStep[],
): PageRecommendation[] {
  const candidates = collectCandidates(steps);
  const ordered = preferModelPicks(candidates, steps);
  return ordered.slice(0, MAX_RECOMMENDATIONS);
}

function collectCandidates(steps: AgentTraceStep[]): Candidate[] {
  const seen = new Set<string>();
  const candidates: Candidate[] = [];
  for (const step of steps) {
    if (step.failed || !step.tool) continue;
    for (const candidate of candidatesFromStep(step)) {
      if (seen.has(candidate.url)) continue;
      seen.add(candidate.url);
      candidates.push(candidate);
    }
  }
  return candidates;
}

function candidatesFromStep(step: AgentTraceStep): Candidate[] {
  switch (step.tool) {
    case "search_web":
      return candidatesFromText(step.result, "From web search");
    case "search_open_library":
      return candidatesFromText(step.result, "From Open Library");
    case "fetch_page":
      return candidateFromFetch(step);
    case "research_notes":
    case "show_research_dashboard":
    case "list_saved_pages":
    case "choose_next_read":
    case "sum_reading_minutes":
      return [];
    default:
      return [];
  }
}

function candidatesFromText(
  result: string | null,
  reason: string,
): Candidate[] {
  if (!result) return [];
  const candidates: Candidate[] = [];
  for (const match of result.matchAll(HTTPS_URL)) {
    const raw = match[0];
    const url = publicHttpsUrl(raw);
    if (!url) continue;
    candidates.push({
      title: titleNear(result, match.index ?? 0, url),
      url,
      reason,
    });
  }
  return candidates;
}

function candidateFromFetch(step: AgentTraceStep): Candidate[] {
  const url = publicHttpsUrl(fetchUrl(step.argumentsJson));
  if (!url) return [];
  return [
    {
      title: hostTitle(url),
      url,
      reason: "Fetched page",
    },
  ];
}

function fetchUrl(argumentsJson: string | null): string {
  if (!argumentsJson) return "";
  try {
    const parsed: unknown = JSON.parse(argumentsJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return "";
    const url = (parsed as { url?: unknown }).url;
    return typeof url === "string" ? url : "";
  } catch {
    return "";
  }
}

function preferModelPicks(
  candidates: Candidate[],
  steps: AgentTraceStep[],
): Candidate[] {
  const preferred: Candidate[] = [];
  const used = new Set<string>();
  for (const text of preferenceTexts(steps)) {
    for (const candidate of namedCandidates(candidates, text)) {
      if (used.has(candidate.url)) continue;
      used.add(candidate.url);
      preferred.push(candidate);
    }
  }
  const remaining: Candidate[] = [];
  for (const candidate of candidates) {
    if (used.has(candidate.url)) continue;
    remaining.push(candidate);
  }
  return [...preferred, ...remaining];
}

function preferenceTexts(steps: AgentTraceStep[]): string[] {
  const texts: string[] = [];
  const answer = finalAnswer(steps);
  if (answer) texts.push(answer);
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const thought = steps[index]?.thought.trim() ?? "";
    if (thought) texts.push(thought);
  }
  return texts;
}

function namedCandidates(candidates: Candidate[], text: string): Candidate[] {
  const hits: NamedHit[] = [];
  for (const match of text.matchAll(HTTPS_URL)) {
    const url = publicHttpsUrl(match[0]);
    if (!url) continue;
    const candidate = candidates.find((item) => item.url === url);
    if (!candidate) continue;
    hits.push({ index: match.index ?? 0, candidate });
  }
  for (const candidate of candidates) {
    const index = titleIndex(text, candidate.title);
    if (index < 0) continue;
    hits.push({ index, candidate });
  }
  hits.sort((left, right) => left.index - right.index);
  const named: Candidate[] = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    if (seen.has(hit.candidate.url)) continue;
    seen.add(hit.candidate.url);
    named.push(hit.candidate);
  }
  return named;
}

function titleIndex(text: string, title: string): number {
  const needle = title.trim();
  if (needle.length < MIN_TITLE_MATCH) return -1;
  const haystack = text.replace(HTTPS_URL, " ").toLowerCase();
  const target = needle.toLowerCase();
  let from = 0;
  while (from <= haystack.length - target.length) {
    const index = haystack.indexOf(target, from);
    if (index < 0) return -1;
    const before = index === 0 ? "" : (haystack[index - 1] ?? "");
    const after = haystack[index + target.length] ?? "";
    if (!isTitleChar(before) && !isTitleChar(after)) return index;
    from = index + 1;
  }
  return -1;
}

function isTitleChar(value: string): boolean {
  return /[a-z0-9]/i.test(value);
}

function finalAnswer(steps: AgentTraceStep[]): string | null {
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const answer = steps[index]?.answer;
    if (answer) return answer;
  }
  return null;
}

function publicHttpsUrl(raw: string): string | null {
  const cleaned = stripTrailingPunctuation(raw.trim());
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:" || !parsed.hostname) return null;
    if (isLocalHost(parsed.hostname)) return null;
    if (isNonPageSearchUrl(parsed)) return null;
    return cleaned;
  } catch {
    return null;
  }
}

function isNonPageSearchUrl(parsed: URL): boolean {
  const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const path = parsed.pathname.toLowerCase();
  if (host === "duckduckgo.com" || host.endsWith(".duckduckgo.com"))
    return true;
  if (
    (host === "google.com" || host.endsWith(".google.com")) &&
    (path === "/search" || path.startsWith("/search/"))
  )
    return true;
  if (
    (host === "bing.com" || host.endsWith(".bing.com")) &&
    (path === "/search" || path.startsWith("/search/"))
  )
    return true;
  if (host === "search.yahoo.com" || host.endsWith(".search.yahoo.com"))
    return true;
  return false;
}

function stripTrailingPunctuation(url: string): string {
  return url.replace(/[),.;:!?]+$/g, "");
}

function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host === "::1"
  );
}

function titleNear(text: string, index: number, url: string): string {
  const before = text.slice(0, index);
  const lines = before.split(/\n/);
  const sameLine = cleanTitle(lines[lines.length - 1] ?? "");
  if (sameLine) return sameLine;
  for (let line = lines.length - 2; line >= 0; line -= 1) {
    const previous = cleanTitle(lines[line] ?? "");
    if (previous) return previous;
  }
  return hostTitle(url);
}

function cleanTitle(line: string): string {
  let text = line.trim();
  text = text.replace(/\|?\s*URL:\s*$/i, "").trim();
  const titled = text.match(/^Title:\s*(.+)$/i);
  if (titled?.[1]) text = titled[1].trim();
  text = text.replace(/\s*\|\s*Author:.*$/i, "").trim();
  text = text.replace(/[|:]+$/g, "").trim();
  if (!text || /^url:?$/i.test(text)) return "";
  return text;
}

function hostTitle(url: string): string {
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}
