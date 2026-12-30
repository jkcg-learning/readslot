"""No-LLM contract tests for the ReadSlot Python MCP server."""

from __future__ import annotations

import asyncio
import json
import os
import socket
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import pytest
from fastmcp import Client
from fastmcp.client.transports import StreamableHttpTransport

from readslot_mcp.dashboard import _due_label
from readslot_mcp.internet import set_http_client
from readslot_mcp.notes import notebook_root
from readslot_mcp.server import list_tools, mcp, serve

NOTEBOOK_NAME = "research-briefs.json"
MAX_NOTEBOOK_BYTES = 1_000_000
FIXTURES = Path(__file__).resolve().parent / "fixtures"
PUBLIC_EXAMPLE_IP = "93.184.216.34"


class FakeHttpResponse:
    """In-memory HTTP response used by contract tests."""

    def __init__(
        self,
        status: int,
        body: str,
        headers: dict[str, str] | None = None,
        url: str = "",
    ) -> None:
        self.status = status
        self.body = body
        self.headers = headers or {}
        self.url = url


class FakeHttp:
    """Fixture HTTP client that never opens a live network socket."""

    def __init__(self) -> None:
        self._responses: dict[str, FakeHttpResponse] = {}
        self._hosts: dict[str, list[str]] = {
            "example.com": [PUBLIC_EXAMPLE_IP],
            "api.duckduckgo.com": ["52.142.24.149"],
            "openlibrary.org": ["207.241.224.2"],
        }
        self.requested: list[str] = []
        self.last_timeout: float | None = None
        self._timeouts: set[str] = set()

    def add(
        self,
        url: str,
        status: int = 200,
        body: str = "",
        headers: dict[str, str] | None = None,
    ) -> None:
        """Register a canned response for an exact URL."""
        self._responses[url] = FakeHttpResponse(status, body, headers, url)
        host = urlparse(url).hostname
        if host and host not in self._hosts and not _looks_like_ip(host):
            self._hosts[host] = [PUBLIC_EXAMPLE_IP]

    def timeout(self, url: str) -> None:
        """Raise TimeoutError for requests that match this URL prefix."""
        self._timeouts.add(url)
        host = urlparse(url).hostname
        if host and host not in self._hosts and not _looks_like_ip(host):
            self._hosts[host] = [PUBLIC_EXAMPLE_IP]

    def resolve_as(self, host: str, addresses: list[str]) -> None:
        """Override DNS answers for a hostname."""
        self._hosts[host] = list(addresses)

    def resolve(self, host: str) -> list[str]:
        """Return canned addresses for a hostname."""
        if _looks_like_ip(host):
            return [host]
        if host in self._hosts:
            return list(self._hosts[host])
        raise OSError(f"no fixture DNS for {host}")

    def get(
        self,
        url: str,
        timeout: float,
        addresses: list[str] | None = None,
    ) -> FakeHttpResponse:
        """Return a canned response. Live network is never used."""
        del addresses
        self.last_timeout = timeout
        self.requested.append(url)
        if url in self._timeouts or any(url.startswith(key) for key in self._timeouts):
            raise TimeoutError("fixture timeout")
        if url in self._responses:
            return self._responses[url]
        for key, response in self._responses.items():
            if url.startswith(key):
                return response
        raise OSError(f"no fixture response for {url}")


def _looks_like_ip(host: str) -> bool:
    """Return True when host is an IPv4 or IPv6 literal."""
    if host.count(".") == 3 and all(part.isdigit() for part in host.split(".")):
        return True
    return ":" in host


def _install_fake_http(client: FakeHttp) -> None:
    """Inject the fake client when the internet module exists."""
    try:
        from readslot_mcp import internet
    except ImportError:
        return
    setter = getattr(internet, "set_http_client", None)
    if setter is not None:
        setter(client)


def _clear_fake_http() -> None:
    """Restore the production HTTP client after a test."""
    try:
        from readslot_mcp import internet
    except ImportError:
        return
    setter = getattr(internet, "set_http_client", None)
    if setter is not None:
        setter(None)


@pytest.fixture
def fake_http():
    """Provide a fake HTTP client and inject it into internet tools."""
    client = FakeHttp()
    _install_fake_http(client)
    yield client
    _clear_fake_http()


def call(name: str, args: dict[str, Any]) -> dict[str, Any]:
    """Invoke a named MCP tool in-process and return a flattened result dict."""

    async def _call() -> dict[str, Any]:
        async with Client(mcp) as client:
            result = await client.call_tool(name, args, raise_on_error=False)
            text_parts = [
                block.text
                for block in result.content
                if getattr(block, "text", None)
            ]
            text = "\n".join(text_parts)
            payload: dict[str, Any] = {
                "ok": not result.is_error,
                "isError": result.is_error,
                "text": text,
            }
            if result.structured_content is not None:
                payload["structuredContent"] = result.structured_content
            data = result.data if isinstance(result.data, dict) else result.structured_content
            if isinstance(data, dict):
                payload.update(data)
                if "ok" not in data:
                    payload["ok"] = not result.is_error
            return payload

    return asyncio.run(_call())


def notebook_path(root: Path) -> Path:
    """Return the JSON notebook path under a sandbox root."""
    return root / NOTEBOOK_NAME


def notebook_bytes(root: Path) -> bytes | None:
    """Return notebook bytes, or None when the file is missing."""
    path = notebook_path(root)
    if not path.exists():
        return None
    return path.read_bytes()


def test_lists_five_tools_with_schemas():
    tools = list_tools()
    names = {tool["name"] for tool in tools}
    assert names == {
        "search_web",
        "fetch_page",
        "search_open_library",
        "research_notes",
        "show_research_dashboard",
    }
    assert "get_wikipedia_summary" not in names
    for tool in tools:
        assert tool["inputSchema"]["type"] == "object"


def test_crud_roundtrip(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    create = call("research_notes", {"action": "create", "key": "rag", "title": "RAG", "summary": "Retrieval.", "sources": ["https://en.wikipedia.org/wiki/Retrieval-augmented_generation"]})
    assert create["ok"] is True
    read = call("research_notes", {"action": "read", "key": "rag"})
    assert read["title"] == "RAG"
    update = call("research_notes", {"action": "update", "key": "rag", "summary": "Updated."})
    assert update["ok"] is True
    delete = call("research_notes", {"action": "delete", "key": "rag"})
    assert delete["ok"] is True


def test_missing_file_error_names_next_step(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call("research_notes", {"action": "read", "key": "rag"})
    assert result["isError"] is True
    assert "Nothing was read." in result["text"]
    assert "Call research_notes with create, then retry." in result["text"]


def test_missing_file_write_error_says_nothing_was_written(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    updated = call("research_notes", {"action": "update", "key": "rag", "summary": "Nope."})
    deleted = call("research_notes", {"action": "delete", "key": "rag"})
    for result in (updated, deleted):
        assert result["isError"] is True
        assert "Nothing was written." in result["text"]
        assert "Nothing was read." not in result["text"]
        assert "Call research_notes with create, then retry." in result["text"]
    assert not (tmp_path / NOTEBOOK_NAME).exists()


def test_crud_persists_record_fields(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    created = call(
        "research_notes",
        {
            "action": "create",
            "key": "rag",
            "title": "RAG",
            "summary": "Retrieval.",
            "sources": ["https://en.wikipedia.org/wiki/Retrieval-augmented_generation"],
        },
    )
    assert created["ok"] is True
    listed = call("research_notes", {"action": "list"})
    assert listed["isError"] is False
    assert listed["ok"] is True
    records = listed["records"]
    assert len(records) == 1
    assert records[0]["key"] == "rag"
    assert records[0]["title"] == "RAG"
    assert records[0]["summary"] == "Retrieval."
    assert records[0]["sources"] == [
        "https://en.wikipedia.org/wiki/Retrieval-augmented_generation"
    ]
    assert records[0]["updatedAt"]

    updated = call("research_notes", {"action": "update", "key": "rag", "summary": "Updated."})
    assert updated["ok"] is True
    read = call("research_notes", {"action": "read", "key": "rag"})
    assert read["title"] == "RAG"
    assert read["summary"] == "Updated."
    assert read["updatedAt"]

    deleted = call("research_notes", {"action": "delete", "key": "rag"})
    assert deleted["ok"] is True
    listed_after = call("research_notes", {"action": "list"})
    assert listed_after["records"] == []


def test_rejects_parent_directory_key(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    created = call(
        "research_notes",
        {"action": "create", "key": "rag", "title": "RAG", "summary": "Retrieval.", "sources": []},
    )
    assert created["ok"] is True
    before = notebook_bytes(tmp_path)
    result = call("research_notes", {"action": "read", "key": "../.env.local"})
    assert result["isError"] is True
    assert "research-briefs.json" in result["text"] or "sandbox" in result["text"].lower()
    assert notebook_bytes(tmp_path) == before


def test_rejects_env_key(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call("research_notes", {"action": "read", "key": ".env.local"})
    assert result["isError"] is True
    assert "sandbox" in result["text"].lower() or ".env" in result["text"]


def test_rejects_absolute_path_outside_root(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    outside = Path("/tmp/readslot-mcp-outside-notebook.json")
    result = call("research_notes", {"action": "read", "key": str(outside)})
    assert result["isError"] is True
    assert "sandbox" in result["text"].lower() or "research-briefs.json" in result["text"]


def test_rejects_symlink_escape(tmp_path, monkeypatch):
    root = tmp_path / "root"
    root.mkdir()
    outside = tmp_path / "outside.json"
    outside.write_text('{"records":{}}', encoding="utf-8")
    notebook_path(root).symlink_to(outside)
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(root))
    result = call("research_notes", {"action": "read", "key": "rag"})
    assert result["isError"] is True
    assert "sandbox" in result["text"].lower() or "symlink" in result["text"].lower()
    assert outside.read_text(encoding="utf-8") == '{"records":{}}'


def test_rejects_oversized_notebook(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    notebook_path(tmp_path).write_bytes(b"x" * (MAX_NOTEBOOK_BYTES + 1))
    before = notebook_bytes(tmp_path)
    result = call("research_notes", {"action": "read", "key": "rag"})
    assert result["isError"] is True
    assert "1_000_000" in result["text"] or "too large" in result["text"].lower()
    assert notebook_bytes(tmp_path) == before


def test_failed_write_leaves_prior_bytes(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    created = call(
        "research_notes",
        {"action": "create", "key": "rag", "title": "RAG", "summary": "Retrieval.", "sources": []},
    )
    assert created["ok"] is True
    before = notebook_bytes(tmp_path)
    original_mode = tmp_path.stat().st_mode
    tmp_path.chmod(0o555)
    try:
        result = call("research_notes", {"action": "update", "key": "rag", "summary": "Nope."})
        assert result["isError"] is True
        assert notebook_bytes(tmp_path) == before
    finally:
        tmp_path.chmod(original_mode)
        os.chmod(tmp_path, 0o755)


def test_refuses_write_for_readonly_caller(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    monkeypatch.setenv("READSLOT_RESEARCH_MODE", "readonly")
    before = notebook_bytes(tmp_path)
    result = call("research_notes", {"action": "create", "key": "rag", "title": "RAG", "summary": "x", "sources": []})
    assert result["isError"] is True
    assert result["text"] == "research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry."
    assert notebook_bytes(tmp_path) == before
    listed = call("research_notes", {"action": "list"})
    assert listed["isError"] is False


def test_readonly_search_web_still_returns_results(fake_http, tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    monkeypatch.setenv("READSLOT_RESEARCH_MODE", "readonly")
    fake_http.add(
        "https://api.duckduckgo.com/",
        status=200,
        body=(FIXTURES / "search.json").read_text(encoding="utf-8"),
    )
    before = notebook_bytes(tmp_path)
    result = call("search_web", {"query": "retrieval-augmented generation"})
    assert result["isError"] is False
    assert "https://example.com/rag" in result["text"]
    assert notebook_bytes(tmp_path) == before


def test_rejects_parent_path(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call("research_notes", {"action": "read", "key": "../.env.local"})
    assert result["isError"] is True
    assert "research-briefs.json" in result["text"] or "sandbox" in result["text"].lower()


READONLY_WRITE_ERROR = (
    "research_notes write is refused in read-only mode. Nothing was written. "
    "Ask the owner to turn off read-only research, then retry."
)


def test_refuses_update_and_delete_in_readonly(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    created = call(
        "research_notes",
        {"action": "create", "key": "rag", "title": "RAG", "summary": "Retrieval.", "sources": []},
    )
    assert created["ok"] is True
    before = notebook_bytes(tmp_path)
    monkeypatch.setenv("READSLOT_RESEARCH_MODE", "readonly")
    updated = call("research_notes", {"action": "update", "key": "rag", "summary": "Nope."})
    assert updated["isError"] is True
    assert updated["text"] == READONLY_WRITE_ERROR
    deleted = call("research_notes", {"action": "delete", "key": "rag"})
    assert deleted["isError"] is True
    assert deleted["text"] == READONLY_WRITE_ERROR
    assert notebook_bytes(tmp_path) == before
    read = call("research_notes", {"action": "read", "key": "rag"})
    assert read["isError"] is False
    assert read["title"] == "RAG"


def test_default_research_mode_allows_write(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    monkeypatch.delenv("READSLOT_RESEARCH_MODE", raising=False)
    created = call(
        "research_notes",
        {"action": "create", "key": "rag", "title": "RAG", "summary": "x", "sources": []},
    )
    assert created["ok"] is True
    assert created["isError"] is False


def test_unknown_research_mode_fails_closed_to_readonly(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    monkeypatch.setenv("READSLOT_RESEARCH_MODE", "admin")
    before = notebook_bytes(tmp_path)
    result = call(
        "research_notes",
        {"action": "create", "key": "rag", "title": "RAG", "summary": "x", "sources": []},
    )
    assert result["isError"] is True
    assert result["text"] == READONLY_WRITE_ERROR
    assert notebook_bytes(tmp_path) == before


def test_fetch_uses_fixture_not_live_net(fake_http):
    fake_http.add("https://example.com/rag", status=200, body="<html><p>RAG retrieves documents.</p></html>")
    result = call("fetch_page", {"url": "https://example.com/rag"})
    assert "RAG retrieves documents." in result["text"]
    assert fake_http.last_timeout == 15
    assert fake_http.requested == ["https://example.com/rag"]


def test_fetch_404_names_next_step(fake_http):
    fake_http.add("https://example.com/missing", status=404, body="")
    result = call("fetch_page", {"url": "https://example.com/missing"})
    assert result["isError"] is True
    assert "Try another public HTTPS URL from the search results." in result["text"]


def test_rejects_loopback_and_http():
    loopback = call("fetch_page", {"url": "https://127.0.0.1/"})
    plain = call("fetch_page", {"url": "http://example.com/"})
    assert loopback["isError"] is True
    assert plain["isError"] is True
    assert "public HTTPS URL" in loopback["text"]
    assert "public HTTPS URL" in plain["text"]


def test_search_uses_fixture_not_live_net(fake_http):
    fake_http.add(
        "https://api.duckduckgo.com/",
        status=200,
        body=(FIXTURES / "search.json").read_text(encoding="utf-8"),
    )
    result = call("search_web", {"query": "retrieval-augmented generation"})
    assert result["isError"] is False
    assert "https://example.com/rag" in result["text"]
    assert "RAG retrieves documents before a model writes an answer." in result["text"]
    assert fake_http.requested
    assert fake_http.requested[0].startswith("https://api.duckduckgo.com/")


def test_open_library_uses_fixture_not_live_net(fake_http):
    fake_http.add(
        "https://openlibrary.org/search.json",
        body=(FIXTURES / "openlibrary.json").read_text(encoding="utf-8"),
    )
    text = call("search_open_library", {"query": "retrieval augmented generation"})["text"]
    assert "Retrieval-Augmented Generation" in text
    assert "https://openlibrary.org/" in text
    assert fake_http.requested
    assert fake_http.requested[0].startswith("https://openlibrary.org/search.json")


def test_fetch_strips_html_from_page_fixture(fake_http):
    fake_http.add(
        "https://example.com/rag",
        status=200,
        body=(FIXTURES / "page.html").read_text(encoding="utf-8"),
    )
    result = call("fetch_page", {"url": "https://example.com/rag"})
    assert result["isError"] is False
    assert "RAG retrieves documents." in result["text"]
    assert "<p>" not in result["text"]
    assert "alert(" not in result["text"]


def test_rejects_file_chrome_and_private_urls():
    file_url = call("fetch_page", {"url": "file:///etc/passwd"})
    chrome_url = call("fetch_page", {"url": "chrome://settings"})
    private_url = call("fetch_page", {"url": "https://192.168.0.10/"})
    cgnat_url = call("fetch_page", {"url": "https://100.64.0.10/"})
    link_local = call("fetch_page", {"url": "https://169.254.1.1/"})
    localhost = call("fetch_page", {"url": "https://localhost/"})
    for result in (file_url, chrome_url, private_url, cgnat_url, link_local, localhost):
        assert result["isError"] is True
        assert "public HTTPS URL" in result["text"]


def test_rejects_redirect_onto_loopback(fake_http):
    fake_http.add(
        "https://example.com/redirect",
        status=302,
        body="",
        headers={"Location": "https://127.0.0.1/secret"},
    )
    result = call("fetch_page", {"url": "https://example.com/redirect"})
    assert result["isError"] is True
    assert "public HTTPS URL" in result["text"]
    assert "secret" not in result["text"]


def test_rejects_hostname_that_resolves_to_loopback(fake_http):
    fake_http.resolve_as("evil.example", ["127.0.0.1"])
    fake_http.add("https://evil.example/", status=200, body="internal secret")
    result = call("fetch_page", {"url": "https://evil.example/"})
    assert result["isError"] is True
    assert "public HTTPS URL" in result["text"]
    assert "internal secret" not in result["text"]
    assert fake_http.requested == []


def test_rejects_hostname_that_resolves_to_cgnat(fake_http):
    fake_http.resolve_as("shared.example", ["100.64.1.20"])
    fake_http.add("https://shared.example/", status=200, body="cgnat secret")
    result = call("fetch_page", {"url": "https://shared.example/"})
    assert result["isError"] is True
    assert "public HTTPS URL" in result["text"]
    assert "cgnat secret" not in result["text"]
    assert fake_http.requested == []


def test_search_failure_names_next_step(fake_http):
    fake_http.add("https://api.duckduckgo.com/", status=503, body="")
    result = call("search_web", {"query": "retrieval-augmented generation"})
    assert result["isError"] is True
    assert "Retry later or use a different public query." in result["text"]
    assert "Do not invent results." in result["text"]


def test_open_library_404_names_next_step(fake_http):
    fake_http.add("https://openlibrary.org/search.json", status=404, body="missing")
    result = call("search_open_library", {"query": "missing topic"})
    assert result["isError"] is True
    assert "Continue from the web search results. Do not invent books." in result["text"]


def test_open_library_timeout_names_next_step(fake_http):
    fake_http.timeout("https://openlibrary.org/search.json")
    result = call("search_open_library", {"query": "missing topic"})
    assert result["isError"] is True
    assert "Continue from the web search results. Do not invent books." in result["text"]
    assert fake_http.requested
    assert fake_http.requested[0].startswith("https://openlibrary.org/search.json")


def test_fetch_bounds_body_to_200000_characters(fake_http):
    fake_http.add(
        "https://example.com/long",
        status=200,
        body=("word " * 50_000) + "TAIL_SHOULD_DROP",
    )
    result = call("fetch_page", {"url": "https://example.com/long"})
    assert result["isError"] is False
    assert "TAIL_SHOULD_DROP" not in result["text"]
    assert len(result["text"]) <= 200_000


def test_default_http_client_connects_only_to_checked_addresses(monkeypatch):
    lookups = {"count": 0}
    connected: list[str] = []
    checked_public = "93.184.216.34"

    def rebinding_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
        del family, type, proto, flags
        lookups["count"] += 1
        address = checked_public if lookups["count"] == 1 else "127.0.0.1"
        return [
            (
                socket.AF_INET,
                socket.SOCK_STREAM,
                6,
                "",
                (address, port),
            )
        ]

    def record_connect(address, timeout=None, source_address=None):
        del timeout, source_address
        connected.append(address[0])
        raise OSError("stop after recording the connect target")

    monkeypatch.setattr(socket, "getaddrinfo", rebinding_getaddrinfo)
    monkeypatch.setattr(socket, "create_connection", record_connect)
    set_http_client(None)
    try:
        result = call("fetch_page", {"url": "https://rebind.example/rag"})
    finally:
        set_http_client(None)

    assert result["isError"] is True
    assert connected
    assert connected == [checked_public]
    assert "127.0.0.1" not in connected


def test_due_label_matches_now_card_style():
    today = datetime.now().astimezone().replace(hour=12, minute=0, second=0, microsecond=0)
    future = today + timedelta(days=10)
    overdue = today - timedelta(days=3)
    months = (
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
    )
    assert _due_label(None) == "—"
    assert _due_label("") == "—"
    assert _due_label(today.isoformat()) == "Due today"
    assert _due_label(future.isoformat()) == f"Due {months[future.month - 1]} {future.day}"
    assert _due_label(overdue.isoformat()) == "Overdue"
    assert "2026-" not in _due_label(future.isoformat())


def test_prefab_dashboard_shows_readable_due_labels(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    today = datetime.now().astimezone().replace(hour=12, minute=0, second=0, microsecond=0)
    future = today + timedelta(days=10)
    months = (
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
    )
    result = call(
        "show_research_dashboard",
        {
            "queueSnapshot": {
                "queued": [
                    {
                        "title": "Due today page",
                        "topics": ["RAG"],
                        "estimatedMinutes": 8,
                        "dueAt": today.isoformat(),
                    },
                    {
                        "title": "Later page",
                        "topics": ["RAG"],
                        "estimatedMinutes": 12,
                        "dueAt": future.isoformat(),
                    },
                    {
                        "title": "No deadline page",
                        "topics": ["RAG"],
                        "estimatedMinutes": 5,
                        "dueAt": None,
                    },
                ],
                "nextRead": {"title": "Due today page", "estimatedMinutes": 8},
            }
        },
    )
    assert result["isError"] is False
    blob = str(result["structuredContent"])
    assert "Due today" in blob
    assert f"Due {months[future.month - 1]} {future.day}" in blob
    assert "—" in blob
    assert "whitespace-nowrap" in blob
    assert "w-24" in blob
    assert today.date().isoformat() not in blob
    assert future.isoformat() not in blob


def test_prefab_tool_returns_ui_payload(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    call("research_notes", {"action": "create", "key": "rag", "title": "RAG brief", "summary": "Retrieval.", "sources": ["https://en.wikipedia.org/wiki/Retrieval-augmented_generation"]})
    result = call("show_research_dashboard", {"queueSnapshot": {"queued": [{"title": "Why Retrieval Systems Rot", "topics": ["RAG"], "estimatedMinutes": 66, "dueAt": None}], "nextRead": {"title": "RAG vs. Graph RAG vs. Agentic RAG", "estimatedMinutes": 8}}})
    assert result["isError"] is False
    payload = result["structuredContent"]
    blob = str(payload)
    assert "RAG brief" not in blob
    assert "Saved briefs" not in blob
    assert "Saved research" not in blob
    assert "Why Retrieval Systems Rot" in blob
    assert "RAG vs. Graph RAG vs. Agentic RAG" in blob
    assert "No recommended pages yet." in blob
    assert "Queued" in result["text"]
    assert "brief" not in result["text"].lower()


def test_prefab_tool_accepts_null_estimated_minutes(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    call("research_notes", {"action": "create", "key": "rag", "title": "RAG brief", "summary": "Retrieval.", "sources": ["https://en.wikipedia.org/wiki/Retrieval-augmented_generation"]})
    result = call(
        "show_research_dashboard",
        {
            "queueSnapshot": {
                "queued": [
                    {
                        "title": "Why Retrieval Systems Rot",
                        "topics": ["RAG"],
                        "estimatedMinutes": None,
                        "dueAt": None,
                    }
                ],
                "nextRead": {
                    "title": "RAG vs. Graph RAG vs. Agentic RAG",
                    "estimatedMinutes": None,
                },
            }
        },
    )
    assert result["isError"] is False
    payload = result["structuredContent"]
    blob = str(payload)
    assert "RAG brief" not in blob
    assert "Why Retrieval Systems Rot" in blob
    assert "RAG vs. Graph RAG vs. Agentic RAG" in blob
    assert "unknown" in blob
    assert "No recommended pages yet." in blob
    assert "$prefab" in payload


def test_prefab_dashboard_lists_recommendation_titles(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    snapshot = {
        "queued": [{"title": "Why Retrieval Systems Rot", "topics": ["RAG"], "estimatedMinutes": 66, "dueAt": None}],
        "nextRead": {"title": "Why Retrieval Systems Rot", "estimatedMinutes": 66},
        "recommendations": [
            {"title": "RAG paper notes", "url": "https://example.com/rag", "reason": "Clear intro"}
        ],
    }
    result = call("show_research_dashboard", {"queueSnapshot": snapshot})
    assert result["isError"] is False
    assert "RAG paper notes" in result["text"]
    blob = str(result.get("structuredContent") or result)
    assert "RAG paper notes" in blob
    assert "Recommended" in blob
    assert "$prefab" in json.dumps(result.get("structuredContent") or result)


def test_prefab_dashboard_missing_recommendations_shows_empty_state(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call(
        "show_research_dashboard",
        {
            "queueSnapshot": {
                "queued": [],
                "nextRead": None,
            }
        },
    )
    assert result["isError"] is False
    blob = str(result["structuredContent"])
    assert "No recommended pages yet." in blob
    assert "No queued pages" in blob
    assert "No next read is known." in blob
    assert "Recommended" in blob
    assert "RAG brief" not in blob


def test_prefab_dashboard_empty_recommendations_shows_empty_state(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call(
        "show_research_dashboard",
        {
            "queueSnapshot": {
                "queued": [
                    {
                        "title": "Why Retrieval Systems Rot",
                        "topics": ["RAG"],
                        "estimatedMinutes": 66,
                        "dueAt": None,
                    }
                ],
                "nextRead": {"title": "Why Retrieval Systems Rot", "estimatedMinutes": 66},
                "recommendations": [],
            }
        },
    )
    assert result["isError"] is False
    blob = str(result["structuredContent"])
    assert "No recommended pages yet." in blob
    assert "Why Retrieval Systems Rot" in blob


def test_prefab_dashboard_lists_up_to_three_recommendation_titles(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call(
        "show_research_dashboard",
        {
            "queueSnapshot": {
                "queued": [
                    {
                        "title": "Why Retrieval Systems Rot",
                        "topics": ["RAG"],
                        "estimatedMinutes": 66,
                        "dueAt": None,
                    }
                ],
                "nextRead": {"title": "Why Retrieval Systems Rot", "estimatedMinutes": 66},
                "recommendations": [
                    {
                        "title": "RAG paper notes",
                        "url": "https://example.com/rag",
                        "reason": "Clear intro",
                    },
                    {
                        "title": "Retrieval-Augmented Generation",
                        "url": "https://openlibrary.org/works/OL123W",
                        "reason": "Book overview",
                    },
                    {
                        "title": "Vector search primer",
                        "url": "https://example.com/vectors",
                        "reason": "Background",
                    },
                ],
            }
        },
    )
    assert result["isError"] is False
    blob = str(result["structuredContent"])
    assert "RAG paper notes" in blob
    assert "Retrieval-Augmented Generation" in blob
    assert "Vector search primer" in blob
    assert "RAG paper notes" in result["text"]
    assert "Retrieval-Augmented Generation" in result["text"]
    assert "Vector search primer" in result["text"]
    assert "No recommended pages yet." not in blob


INVALID_SNAPSHOT_NEXT_STEP = (
    "Call show_research_dashboard with queued titles, topics, minutes, "
    "due dates, and the next read or null, then retry."
)


@pytest.mark.parametrize(
    "recommendations",
    [
        "RAG paper notes",
        [
            {"title": "One", "url": "https://example.com/1", "reason": "A"},
            {"title": "Two", "url": "https://example.com/2", "reason": "B"},
            {"title": "Three", "url": "https://example.com/3", "reason": "C"},
            {"title": "Four", "url": "https://example.com/4", "reason": "D"},
        ],
        [{"title": "HTTP page", "url": "http://example.com/rag", "reason": "Clear intro"}],
        [{"title": "Missing url", "reason": "Clear intro"}],
        [{"url": "https://example.com/rag", "reason": "Clear intro"}],
        [{"title": "Missing reason", "url": "https://example.com/rag"}],
    ],
)
def test_prefab_dashboard_rejects_invalid_recommendations(
    tmp_path, monkeypatch, recommendations
):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    result = call(
        "show_research_dashboard",
        {
            "queueSnapshot": {
                "queued": [
                    {
                        "title": "Why Retrieval Systems Rot",
                        "topics": ["RAG"],
                        "estimatedMinutes": 66,
                        "dueAt": None,
                    }
                ],
                "nextRead": {"title": "Why Retrieval Systems Rot", "estimatedMinutes": 66},
                "recommendations": recommendations,
            }
        },
    )
    assert result["isError"] is True
    assert INVALID_SNAPSHOT_NEXT_STEP in result["text"]
    assert "Four" not in result["text"]
    assert "HTTP page" not in result["text"]


def test_prefab_dashboard_ignores_notebook_briefs(tmp_path, monkeypatch):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    call(
        "research_notes",
        {
            "action": "create",
            "key": "rag",
            "title": "RAG brief",
            "summary": "Retrieval.",
            "sources": ["https://example.com/rag"],
        },
    )
    result = call(
        "show_research_dashboard",
        {
            "queueSnapshot": {
                "queued": [
                    {
                        "title": "Why Retrieval Systems Rot",
                        "topics": ["RAG"],
                        "estimatedMinutes": 66,
                        "dueAt": None,
                    }
                ],
                "nextRead": {"title": "Why Retrieval Systems Rot", "estimatedMinutes": 66},
                "recommendations": [
                    {
                        "title": "RAG paper notes",
                        "url": "https://example.com/rag",
                        "reason": "Clear intro",
                    }
                ],
            }
        },
    )
    assert result["isError"] is False
    blob = str(result["structuredContent"])
    assert "RAG paper notes" in blob
    assert "RAG brief" not in blob
    assert "RAG brief" not in result["text"]
    listed = call("research_notes", {"action": "list"})
    assert listed["records"][0]["title"] == "RAG brief"


MCP_HTTP_URL = "http://127.0.0.1:8765/mcp"
EXTENSION_ORIGIN = "chrome-extension://readslottestoriginid"
REPO_ROOT = Path(__file__).resolve().parents[2]


def test_refuses_non_localhost_bind():
    with pytest.raises(ValueError, match="127.0.0.1"):
        serve(host="0.0.0.0", port=8765)


def test_refuses_localhost_hostname_bind():
    with pytest.raises(ValueError, match="127.0.0.1"):
        serve(host="localhost", port=8765)


def test_default_notebook_root_is_repository_local(tmp_path, monkeypatch):
    monkeypatch.delenv("READSLOT_MCP_ROOT", raising=False)
    monkeypatch.chdir(tmp_path)
    root = notebook_root()
    assert root.is_absolute()
    assert root == REPO_ROOT / ".local" / "readslot-mcp"


def test_documented_venv_start_command_prints_help():
    venv_python = REPO_ROOT / "mcp-server" / ".venv" / "bin" / "python"
    result = subprocess.run(
        [str(venv_python), "-m", "readslot_mcp.server", "--help"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0
    assert "read-only" in result.stdout
    assert "ReadSlot local MCP server" in result.stdout


def _wait_for_mcp_port(timeout: float = 10.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", 8765), timeout=0.2):
                return
        except OSError:
            time.sleep(0.05)
    raise TimeoutError("127.0.0.1:8765 did not start")


@pytest.fixture
def mcp_http_server(tmp_path, monkeypatch, request):
    monkeypatch.setenv("READSLOT_MCP_ROOT", str(tmp_path))
    monkeypatch.delenv("READSLOT_RESEARCH_MODE", raising=False)
    env = os.environ.copy()
    extra_args = list(getattr(request, "param", ()))
    proc = subprocess.Popen(
        [sys.executable, "-m", "readslot_mcp.server", *extra_args],
        cwd=str(REPO_ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    try:
        try:
            _wait_for_mcp_port()
        except TimeoutError as exc:
            stderr = ""
            if proc.stderr is not None:
                proc.terminate()
                stderr = proc.stderr.read().decode("utf-8", errors="replace")
            raise TimeoutError(f"{exc}. Server stderr: {stderr}") from exc
        yield proc
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)


def test_http_server_lists_tools(mcp_http_server):
    async def _list() -> set[str]:
        async with Client(MCP_HTTP_URL) as client:
            tools = await client.list_tools()
            return {tool.name for tool in tools}

    names = asyncio.run(_list())
    assert names == {
        "search_web",
        "fetch_page",
        "search_open_library",
        "research_notes",
        "show_research_dashboard",
    }
    assert "get_wikipedia_summary" not in names


def test_allows_chrome_extension_origin(mcp_http_server):
    request = urllib.request.Request(
        MCP_HTTP_URL,
        method="OPTIONS",
        headers={
            "Origin": EXTENSION_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": (
                "content-type,x-readslot-research-mode,mcp-protocol-version"
            ),
        },
    )
    with urllib.request.urlopen(request) as response:
        assert response.headers.get("Access-Control-Allow-Origin") == EXTENSION_ORIGIN


def _http_call(name: str, args: dict[str, Any], mode: str | None = None) -> dict[str, Any]:
    headers = {}
    if mode is not None:
        headers["X-ReadSlot-Research-Mode"] = mode

    async def _call() -> dict[str, Any]:
        transport = StreamableHttpTransport(MCP_HTTP_URL, headers=headers or None)
        async with Client(transport) as client:
            result = await client.call_tool(name, args, raise_on_error=False)
            text_parts = [
                block.text
                for block in result.content
                if getattr(block, "text", None)
            ]
            return {
                "ok": not result.is_error,
                "isError": result.is_error,
                "text": "\n".join(text_parts),
            }

    return asyncio.run(_call())


@pytest.mark.parametrize("mcp_http_server", [("--read-only",)], indirect=True)
def test_read_only_flag_ignores_write_header(mcp_http_server, tmp_path):
    before = notebook_bytes(tmp_path)
    result = _http_call(
        "research_notes",
        {
            "action": "create",
            "key": "rag",
            "title": "RAG",
            "summary": "x",
            "sources": [],
        },
        mode="write",
    )
    assert result["isError"] is True
    assert result["text"] == READONLY_WRITE_ERROR
    assert notebook_bytes(tmp_path) == before


def test_readonly_header_refuses_write_when_server_started_writable(
    mcp_http_server, tmp_path
):
    before = notebook_bytes(tmp_path)
    result = _http_call(
        "research_notes",
        {
            "action": "create",
            "key": "rag",
            "title": "RAG",
            "summary": "x",
            "sources": [],
        },
        mode="readonly",
    )
    assert result["isError"] is True
    assert result["text"] == READONLY_WRITE_ERROR
    assert notebook_bytes(tmp_path) == before


def test_setup_and_ci_install_from_lockfile():
    lockfile = REPO_ROOT / "mcp-server" / "requirements.lock"
    setup = (REPO_ROOT / "scripts" / "setup-mcp.mjs").read_text(encoding="utf-8")
    ci = (REPO_ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    text = lockfile.read_text(encoding="utf-8")
    assert lockfile.is_file()
    assert "fastmcp==4.2.12" in text
    assert "prefab-ui==0.22.0" in text
    assert "pytest==9.2.0" in text
    assert "mcp-server/requirements.lock" in setup
    assert "./mcp-server[dev]" not in setup
    assert "npm run setup:mcp" in ci



