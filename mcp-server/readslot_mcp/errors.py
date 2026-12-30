"""Next-step error strings for ReadSlot MCP tools."""

from __future__ import annotations

MISSING_NOTEBOOK_NEXT_STEP = "Call research_notes with create, then retry."

MISSING_NOTEBOOK = (
    "The research notebook file is missing. Nothing was read. "
    + MISSING_NOTEBOOK_NEXT_STEP
)

MISSING_NOTEBOOK_WRITE = (
    "The research notebook file is missing. Nothing was written. "
    + MISSING_NOTEBOOK_NEXT_STEP
)

SANDBOX_REJECTED = (
    "The research_notes path is outside the notebook sandbox for "
    "research-briefs.json. Nothing was read or written. Use a record key "
    "inside the notebook root, then retry."
)

NOTEBOOK_TOO_LARGE = (
    "The research notebook is larger than 1_000_000 bytes. Nothing was read "
    "or written. Reduce the notebook or restore a smaller research-briefs.json, "
    "then retry."
)

WRITE_FAILED = (
    "The research notebook write failed. Prior bytes were left intact. "
    "Check that the notebook root is writable, then retry."
)

INVALID_NOTEBOOK = (
    "The research notebook is not valid JSON. Nothing was overwritten. "
    "Repair or replace research-briefs.json, then retry."
)

MISSING_RECORD = (
    "That research notebook key was not found. Nothing was changed. "
    "Call research_notes with list, then retry with an existing key or create."
)

DUPLICATE_RECORD = (
    "That research notebook key already exists. Nothing was written. "
    "Call research_notes with update, then retry."
)

INVALID_ACTION = (
    "research_notes action must be create, read, update, delete, or list. "
    "Nothing was changed. Call research_notes with one of those actions, then retry."
)

MISSING_KEY = (
    "research_notes needs a key for create, read, update, and delete. "
    "Nothing was changed. Call research_notes with a key, then retry."
)

MISSING_CREATE_FIELDS = (
    "research_notes create needs title and summary. Nothing was written. "
    "Call research_notes with create, a key, title, and summary, then retry."
)

INVALID_SOURCES = (
    "research_notes sources must be a list of strings. Nothing was written. "
    "Call research_notes with a sources list, then retry."
)

READONLY_WRITE = (
    "research_notes write is refused in read-only mode. Nothing was written. "
    "Ask the owner to turn off read-only research, then retry."
)

NEED_PUBLIC_HTTPS = (
    "That URL is not a public HTTPS URL. Nothing was fetched. "
    "Use a public HTTPS URL from the search results, then retry."
)

FETCH_FAILED = (
    "The page could not be fetched. Nothing was saved. "
    "Try another public HTTPS URL from the search results."
)

OPEN_LIBRARY_FAILED = (
    "The Open Library search failed. Nothing was saved. "
    "Continue from the web search results. Do not invent books."
)

SEARCH_FAILED = (
    "The web search failed. No results were returned. "
    "Retry later or use a different public query. Do not invent results."
)

INVALID_QUEUE_SNAPSHOT = (
    "show_research_dashboard needs a queueSnapshot with queued pages and "
    "nextRead. Nothing was shown. Call show_research_dashboard with "
    "queued titles, topics, minutes, due dates, and the next read or null, "
    "then retry."
)
