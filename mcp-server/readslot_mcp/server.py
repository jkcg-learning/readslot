"""FastMCP application that lists ReadSlot research tools."""

from __future__ import annotations

import argparse
import asyncio
from typing import Any

from fastmcp import Client, FastMCP
from fastmcp.exceptions import ToolError
from fastmcp.server.dependencies import get_http_headers
from fastmcp.tools import ToolResult
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware

from readslot_mcp.dashboard import DashboardError, build_research_dashboard
from readslot_mcp.internet import (
    InternetError,
    fetch_page as fetch_page_text,
    search_open_library as search_open_library_text,
    search_web as search_web_text,
)
from readslot_mcp.notes import NotesError, run_research_notes

RESEARCH_MODE_HEADERS = (
    "x-readslot-research-mode",
    "readslot_research_mode",
    "readslot-research-mode",
)
BIND_HOST = "127.0.0.1"
BIND_PORT = 8765
MCP_PATH = "/mcp"
CHROME_EXTENSION_ORIGINS = ["chrome-extension://*"]

mcp = FastMCP("ReadSlot")
_server_read_only = False


@mcp.tool
def search_web(query: str) -> str:
    """Search the public web and return titles, URLs, and snippets."""
    try:
        return search_web_text(query)
    except InternetError as exc:
        raise ToolError(str(exc)) from exc


@mcp.tool
def fetch_page(url: str) -> str:
    """Fetch one public HTTPS page and return bounded text."""
    try:
        return fetch_page_text(url)
    except InternetError as exc:
        raise ToolError(str(exc)) from exc


@mcp.tool
def search_open_library(query: str) -> str:
    """Search Open Library and return title, author, year, and public URL."""
    try:
        return search_open_library_text(query)
    except InternetError as exc:
        raise ToolError(str(exc)) from exc


def set_server_read_only(enabled: bool) -> None:
    """Record whether this process was started with ``--read-only``."""
    global _server_read_only
    _server_read_only = enabled


def caller_research_mode() -> str | None:
    """Return the research mode from the start flag or caller header.

    A server started with ``--read-only`` stays read-only. A write header
    cannot override that. A readonly header can still refuse writes when the
    server started writable.
    """
    if _server_read_only:
        return "readonly"
    headers = get_http_headers()
    for name in RESEARCH_MODE_HEADERS:
        value = headers.get(name)
        if value:
            return value
    return None


@mcp.tool
def research_notes(
    action: str,
    key: str | None = None,
    title: str | None = None,
    summary: str | None = None,
    sources: list[str] | None = None,
) -> dict[str, Any]:
    """Create, read, update, delete, or list JSON research notebook records."""
    try:
        return run_research_notes(
            action,
            key,
            title,
            summary,
            sources,
            mode=caller_research_mode(),
        )
    except NotesError as exc:
        raise ToolError(str(exc)) from exc


@mcp.tool(app=True)
def show_research_dashboard(queueSnapshot: dict[str, Any]) -> ToolResult:
    """Return a Prefab dashboard of the reading queue, next read, and recommendations."""
    try:
        app, summary = build_research_dashboard(queueSnapshot)
    except DashboardError as exc:
        raise ToolError(str(exc)) from exc
    return ToolResult(content=summary, structured_content=app)


def cors_middleware() -> Middleware:
    """Allow Chrome extension pages to call the local MCP HTTP endpoint."""
    return Middleware(
        CORSMiddleware,
        allow_origin_regex=r"chrome-extension://.*",
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=["mcp-session-id"],
        allow_private_network=True,
    )


def serve(host: str, port: int) -> None:
    """Listen on localhost HTTP for MCP clients.

    Refuses any host other than ``127.0.0.1``. The MCP path is ``/mcp``.
    """
    if host != BIND_HOST:
        raise ValueError(
            "The ReadSlot MCP server binds 127.0.0.1 only. "
            "Start it on 127.0.0.1, then retry."
        )
    mcp.run(
        transport="http",
        host=host,
        port=port,
        path=MCP_PATH,
        allowed_origins=CHROME_EXTENSION_ORIGINS,
        middleware=[cors_middleware()],
    )


def main(argv: list[str] | None = None) -> None:
    """Parse start flags and run the local HTTP MCP server."""
    parser = argparse.ArgumentParser(description="ReadSlot local MCP server")
    parser.add_argument(
        "--read-only",
        action="store_true",
        help="Refuse research_notes writes for the life of this process.",
    )
    parser.add_argument("--host", default=BIND_HOST)
    parser.add_argument("--port", type=int, default=BIND_PORT)
    args = parser.parse_args(argv)
    if args.read_only:
        set_server_read_only(True)
    serve(args.host, args.port)


def list_tools() -> list[dict[str, Any]]:
    """Return MCP tools/list payloads from the in-process FastMCP app."""

    async def _list() -> list[dict[str, Any]]:
        async with Client(mcp) as client:
            tools = await client.list_tools()
            return [tool.model_dump(by_alias=True) for tool in tools]

    return asyncio.run(_list())


if __name__ == "__main__":
    main()
