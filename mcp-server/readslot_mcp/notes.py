"""Sandboxed JSON CRUD for the ReadSlot research notebook."""

from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from readslot_mcp.errors import (
    DUPLICATE_RECORD,
    INVALID_ACTION,
    INVALID_NOTEBOOK,
    INVALID_SOURCES,
    MISSING_CREATE_FIELDS,
    MISSING_KEY,
    MISSING_NOTEBOOK,
    MISSING_NOTEBOOK_WRITE,
    MISSING_RECORD,
    NOTEBOOK_TOO_LARGE,
    READONLY_WRITE,
    SANDBOX_REJECTED,
    WRITE_FAILED,
)

NOTEBOOK_NAME = "research-briefs.json"
REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ROOT = REPO_ROOT / ".local" / "readslot-mcp"
MAX_NOTEBOOK_BYTES = 1_000_000
RECORD_FIELDS = ("key", "title", "summary", "sources", "updatedAt")
WRITE_ACTIONS = frozenset({"create", "update", "delete"})
RESEARCH_MODE_ENV = "READSLOT_RESEARCH_MODE"


class NotesError(Exception):
    """Raised when a notebook operation fails with a next-step message."""


def notebook_root() -> Path:
    """Return the configured notebook sandbox root.

    Tests override the path with ``READSLOT_MCP_ROOT``. The default is the
    repository ``.local/readslot-mcp/`` directory, not the process cwd.
    """
    configured = os.environ.get("READSLOT_MCP_ROOT")
    if configured:
        return Path(configured)
    return DEFAULT_ROOT


def resolve_research_mode(override: str | None = None) -> str:
    """Return readonly or write. A caller override wins, then env, then write.

    Unknown values fail closed to readonly. Empty values keep the write default.
    """
    candidate = override if override is not None else os.environ.get(RESEARCH_MODE_ENV)
    if candidate is None or candidate.strip() == "":
        return "write"
    normalized = candidate.strip().lower()
    if normalized == "readonly":
        return "readonly"
    if normalized == "write":
        return "write"
    return "readonly"


def run_research_notes(
    action: str,
    key: str | None = None,
    title: str | None = None,
    summary: str | None = None,
    sources: list[str] | None = None,
    mode: str | None = None,
) -> dict[str, Any]:
    """Create, read, update, delete, or list research notebook records."""
    _reject_unsafe_key(key)
    if action in WRITE_ACTIONS and resolve_research_mode(mode) == "readonly":
        raise NotesError(READONLY_WRITE)
    notebook = _resolve_notebook_path(create_root=action == "create")
    match action:
        case "create":
            return _create(notebook, key, title, summary, sources)
        case "read":
            return _read(notebook, key)
        case "update":
            return _update(notebook, key, title, summary, sources)
        case "delete":
            return _delete(notebook, key)
        case "list":
            return _list(notebook)
        case _:
            raise NotesError(INVALID_ACTION)


def _reject_unsafe_key(key: str | None) -> None:
    """Reject keys that look like path escapes or secret files."""
    if key is None:
        return
    if key == "":
        raise NotesError(MISSING_KEY)
    candidate = Path(key)
    if candidate.is_absolute() or ".." in candidate.parts or ".." in key:
        raise NotesError(SANDBOX_REJECTED)
    if "/" in key or "\\" in key:
        raise NotesError(SANDBOX_REJECTED)
    if Path(key).name.startswith(".env") or key.startswith(".env"):
        raise NotesError(SANDBOX_REJECTED)


def _resolve_notebook_path(*, create_root: bool) -> Path:
    """Resolve research-briefs.json and keep it inside the sandbox root."""
    root = notebook_root()
    if ".." in root.parts:
        raise NotesError(SANDBOX_REJECTED)
    if NOTEBOOK_NAME.startswith(".env"):
        raise NotesError(SANDBOX_REJECTED)

    if create_root:
        try:
            root.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            raise NotesError(WRITE_FAILED) from exc

    try:
        resolved_root = root.resolve()
    except OSError as exc:
        raise NotesError(SANDBOX_REJECTED) from exc

    notebook = root / NOTEBOOK_NAME
    if notebook.exists() or notebook.is_symlink():
        try:
            resolved_notebook = notebook.resolve()
        except OSError as exc:
            raise NotesError(SANDBOX_REJECTED) from exc
        if not _is_within(resolved_notebook, resolved_root):
            raise NotesError(SANDBOX_REJECTED)
        if resolved_notebook.name.startswith(".env"):
            raise NotesError(SANDBOX_REJECTED)
        if notebook.is_symlink() and not _is_within(resolved_notebook, resolved_root):
            raise NotesError(SANDBOX_REJECTED)
        return resolved_notebook

    unresolved = (resolved_root / NOTEBOOK_NAME)
    if not _is_within(unresolved, resolved_root):
        raise NotesError(SANDBOX_REJECTED)
    return unresolved


def _is_within(path: Path, root: Path) -> bool:
    """Return True when path is the root or a descendant of root."""
    try:
        path.relative_to(root)
    except ValueError:
        return False
    return True


def _create(
    notebook: Path,
    key: str | None,
    title: str | None,
    summary: str | None,
    sources: list[str] | None,
) -> dict[str, Any]:
    """Insert a new record, creating the notebook when it is missing."""
    record_key = _require_key(key)
    if title is None or summary is None:
        raise NotesError(MISSING_CREATE_FIELDS)
    source_list = _normalize_sources(sources if sources is not None else [])
    records = _load_records(notebook, missing_ok=True)
    if record_key in records:
        raise NotesError(DUPLICATE_RECORD)
    record = _make_record(record_key, title, summary, source_list)
    records[record_key] = record
    _write_records(notebook, records)
    return {"ok": True, **record}


def _read(notebook: Path, key: str | None) -> dict[str, Any]:
    """Return one record from an existing notebook."""
    record_key = _require_key(key)
    if not notebook.exists():
        raise NotesError(MISSING_NOTEBOOK)
    records = _load_records(notebook, missing_ok=False)
    record = records.get(record_key)
    if record is None:
        raise NotesError(MISSING_RECORD)
    return {"ok": True, **record}


def _update(
    notebook: Path,
    key: str | None,
    title: str | None,
    summary: str | None,
    sources: list[str] | None,
) -> dict[str, Any]:
    """Patch fields on an existing record."""
    record_key = _require_key(key)
    if not notebook.exists():
        raise NotesError(MISSING_NOTEBOOK_WRITE)
    records = _load_records(
        notebook, missing_ok=False, missing_error=MISSING_NOTEBOOK_WRITE
    )
    current = records.get(record_key)
    if current is None:
        raise NotesError(MISSING_RECORD)
    next_title = current["title"] if title is None else title
    next_summary = current["summary"] if summary is None else summary
    next_sources = current["sources"] if sources is None else _normalize_sources(sources)
    record = _make_record(record_key, next_title, next_summary, next_sources)
    records[record_key] = record
    _write_records(notebook, records)
    return {"ok": True, **record}


def _delete(notebook: Path, key: str | None) -> dict[str, Any]:
    """Remove one record from the notebook."""
    record_key = _require_key(key)
    if not notebook.exists():
        raise NotesError(MISSING_NOTEBOOK_WRITE)
    records = _load_records(
        notebook, missing_ok=False, missing_error=MISSING_NOTEBOOK_WRITE
    )
    if record_key not in records:
        raise NotesError(MISSING_RECORD)
    del records[record_key]
    _write_records(notebook, records)
    return {"ok": True, "key": record_key}


def _list(notebook: Path) -> dict[str, Any]:
    """Return every record. A missing notebook lists as empty."""
    if not notebook.exists():
        return {"ok": True, "records": []}
    records = _load_records(notebook, missing_ok=False)
    ordered = [records[key] for key in sorted(records)]
    return {"ok": True, "records": ordered}


def _require_key(key: str | None) -> str:
    """Return a non-empty record key."""
    if key is None or key == "":
        raise NotesError(MISSING_KEY)
    return key


def _normalize_sources(sources: list[str]) -> list[str]:
    """Validate that sources is a list of strings."""
    if not isinstance(sources, list) or any(not isinstance(item, str) for item in sources):
        raise NotesError(INVALID_SOURCES)
    return list(sources)


def _make_record(
    key: str,
    title: str,
    summary: str,
    sources: list[str],
) -> dict[str, Any]:
    """Build a notebook record with an updatedAt timestamp."""
    return {
        "key": key,
        "title": title,
        "summary": summary,
        "sources": sources,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
    }


def _load_records(
    notebook: Path,
    *,
    missing_ok: bool,
    missing_error: str = MISSING_NOTEBOOK,
) -> dict[str, dict[str, Any]]:
    """Read and validate notebook records without resetting invalid data."""
    if not notebook.exists():
        if missing_ok:
            return {}
        raise NotesError(missing_error)
    _reject_oversized(notebook)
    try:
        raw = notebook.read_text(encoding="utf-8")
        payload = json.loads(raw)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise NotesError(INVALID_NOTEBOOK) from exc
    return _validate_payload(payload)


def _validate_payload(payload: Any) -> dict[str, dict[str, Any]]:
    """Return the records map from a notebook payload."""
    if not isinstance(payload, dict) or "records" not in payload:
        raise NotesError(INVALID_NOTEBOOK)
    records = payload["records"]
    if not isinstance(records, dict):
        raise NotesError(INVALID_NOTEBOOK)
    validated: dict[str, dict[str, Any]] = {}
    for key, value in records.items():
        if not isinstance(key, str) or not isinstance(value, dict):
            raise NotesError(INVALID_NOTEBOOK)
        if any(field not in value for field in RECORD_FIELDS):
            raise NotesError(INVALID_NOTEBOOK)
        if value["key"] != key:
            raise NotesError(INVALID_NOTEBOOK)
        if not isinstance(value["title"], str) or not isinstance(value["summary"], str):
            raise NotesError(INVALID_NOTEBOOK)
        if not isinstance(value["updatedAt"], str):
            raise NotesError(INVALID_NOTEBOOK)
        sources = value["sources"]
        if not isinstance(sources, list) or any(not isinstance(item, str) for item in sources):
            raise NotesError(INVALID_NOTEBOOK)
        validated[key] = {
            "key": key,
            "title": value["title"],
            "summary": value["summary"],
            "sources": list(sources),
            "updatedAt": value["updatedAt"],
        }
    return validated


def _write_records(notebook: Path, records: dict[str, dict[str, Any]]) -> None:
    """Atomically replace the notebook, leaving prior bytes on failure."""
    payload = {"records": records}
    encoded = json.dumps(payload, indent=2, sort_keys=True).encode("utf-8")
    if len(encoded) > MAX_NOTEBOOK_BYTES:
        raise NotesError(NOTEBOOK_TOO_LARGE)
    _reject_write_target(notebook)
    directory = notebook.parent
    tmp_name: str | None = None
    try:
        fd, tmp_name = tempfile.mkstemp(
            prefix=".research-briefs.",
            suffix=".tmp",
            dir=directory,
        )
        with os.fdopen(fd, "wb") as handle:
            handle.write(encoded)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_name, notebook)
        tmp_name = None
    except OSError as exc:
        raise NotesError(WRITE_FAILED) from exc
    finally:
        if tmp_name is not None:
            try:
                os.unlink(tmp_name)
            except OSError:
                pass


def _reject_oversized(notebook: Path) -> None:
    """Reject notebook files larger than the byte cap."""
    try:
        size = notebook.stat().st_size
    except OSError as exc:
        raise NotesError(SANDBOX_REJECTED) from exc
    if size > MAX_NOTEBOOK_BYTES:
        raise NotesError(NOTEBOOK_TOO_LARGE)


def _reject_write_target(notebook: Path) -> None:
    """Re-check the write target against the sandbox before replacing it."""
    root = notebook_root().resolve()
    parent = notebook.parent.resolve()
    if not _is_within(parent, root) and parent != root:
        raise NotesError(SANDBOX_REJECTED)
    if notebook.exists() or notebook.is_symlink():
        resolved = notebook.resolve()
        if not _is_within(resolved, root):
            raise NotesError(SANDBOX_REJECTED)
        _reject_oversized(notebook)
