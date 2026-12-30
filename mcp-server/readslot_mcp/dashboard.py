"""Prefab research dashboard and text summary for the ReadSlot MCP tool."""

from __future__ import annotations

import urllib.parse
from datetime import datetime
from typing import Any

from prefab_ui.app import PrefabApp
from prefab_ui.components import (
    Column,
    Heading,
    Metric,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
    Text,
)
from prefab_ui.components.charts import BarChart, ChartSeries

from readslot_mcp.errors import INVALID_QUEUE_SNAPSHOT

QUEUE_TABLE_ROWS = 5
MAX_RECOMMENDATIONS = 3
_MONTHS = (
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


class DashboardError(Exception):
    """Raised when the dashboard cannot be built from the given snapshot."""


def build_research_dashboard(queue_snapshot: Any) -> tuple[PrefabApp, str]:
    """Return a one-column Prefab app and a model-facing text summary."""
    queued, next_read, recommendations = _parse_queue_snapshot(queue_snapshot)
    app = _prefab_app(queued, next_read, recommendations)
    summary = _text_summary(queued, next_read, recommendations)
    return app, summary


def _parse_queue_snapshot(
    queue_snapshot: Any,
) -> tuple[list[dict[str, Any]], dict[str, Any] | None, list[dict[str, str]]]:
    """Validate the Chrome-supplied queue snapshot."""
    if not isinstance(queue_snapshot, dict):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    queued_raw = queue_snapshot.get("queued")
    if not isinstance(queued_raw, list):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    queued: list[dict[str, Any]] = []
    for item in queued_raw:
        queued.append(_parse_queued_page(item))
    next_read = _parse_next_read(queue_snapshot.get("nextRead"))
    recommendations = _parse_recommendations(queue_snapshot.get("recommendations"))
    return queued, next_read, recommendations


def _parse_queued_page(item: Any) -> dict[str, Any]:
    """Return one queued page with title, topics, minutes, and due date."""
    if not isinstance(item, dict):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    title = item.get("title")
    topics = item.get("topics")
    minutes = item.get("estimatedMinutes")
    due_at = item.get("dueAt")
    if not isinstance(title, str) or title == "":
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    if not isinstance(topics, list) or any(not isinstance(topic, str) for topic in topics):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    if not _is_optional_minutes(minutes):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    if due_at is not None and not isinstance(due_at, str):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    return {
        "title": title,
        "topics": list(topics),
        "estimatedMinutes": minutes,
        "dueAt": due_at,
    }


def _parse_next_read(next_read: Any) -> dict[str, Any] | None:
    """Return the next-read identity, or None when none is known."""
    if next_read is None:
        return None
    if not isinstance(next_read, dict):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    title = next_read.get("title")
    minutes = next_read.get("estimatedMinutes")
    if not isinstance(title, str) or title == "":
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    if not _is_optional_minutes(minutes):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    return {"title": title, "estimatedMinutes": minutes}


def _parse_recommendations(raw: Any) -> list[dict[str, str]]:
    """Return at most three recommendations, or an empty list when omitted."""
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    if len(raw) > MAX_RECOMMENDATIONS:
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    recommendations: list[dict[str, str]] = []
    for item in raw:
        recommendations.append(_parse_recommendation(item))
    return recommendations


def _parse_recommendation(item: Any) -> dict[str, str]:
    """Return one recommendation with title, HTTPS url, and reason."""
    if not isinstance(item, dict):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    title = item.get("title")
    url = item.get("url")
    reason = item.get("reason")
    if not isinstance(title, str) or title == "":
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    if not _is_https_url(url):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    if not isinstance(reason, str):
        raise DashboardError(INVALID_QUEUE_SNAPSHOT)
    return {"title": title, "url": url, "reason": reason}


def _is_https_url(url: Any) -> bool:
    """Return True when url is an HTTPS URL with a hostname."""
    if not isinstance(url, str) or url == "":
        return False
    parsed = urllib.parse.urlparse(url)
    return parsed.scheme == "https" and bool(parsed.hostname)


def _prefab_app(
    queued: list[dict[str, Any]],
    next_read: dict[str, Any] | None,
    recommendations: list[dict[str, str]],
) -> PrefabApp:
    """Build the one-column Prefab dashboard."""
    queued_minutes = _queued_minutes(queued)
    topic_rows = _minutes_by_topic(queued)
    with PrefabApp(title="ReadSlot research", css_class="max-w-md") as app:
        with Column(gap=4):
            Heading("Research dashboard")
            Metric(label="Queued", value=len(queued))
            Metric(label="Queued minutes", value=queued_minutes)
            Metric(label="Recommended", value=len(recommendations))
            Heading("Next read", level=2)
            if next_read is None:
                Text("No next read is known.")
            else:
                Text(_next_read_label(next_read))
            Heading("Queue", level=2)
            _queue_table(queued)
            Heading("Recommended pages", level=2)
            _recommended_pages(recommendations)
            if topic_rows:
                Heading("Queued minutes by topic", level=2)
                BarChart(
                    data=topic_rows,
                    series=[ChartSeries(data_key="minutes", label="Minutes")],
                    x_axis="topic",
                    height=180,
                    show_legend=False,
                )
    return app


def _queue_table(queued: list[dict[str, Any]]) -> None:
    """Render about five queued pages as title, minutes, and due."""
    rows = queued[:QUEUE_TABLE_ROWS]
    with Table(css_class="w-full table-fixed"):
        with TableHeader():
            with TableRow():
                TableHead("Title", css_class="whitespace-normal")
                TableHead("Minutes", css_class="w-16 whitespace-nowrap")
                TableHead("Due", css_class="w-24 whitespace-nowrap")
        with TableBody():
            if not rows:
                with TableRow():
                    TableCell("No queued pages", css_class="whitespace-normal")
                    TableCell("—", css_class="whitespace-nowrap")
                    TableCell("—", css_class="whitespace-nowrap")
            for page in rows:
                with TableRow():
                    TableCell(
                        page["title"],
                        css_class="whitespace-normal break-words",
                    )
                    TableCell(
                        _minutes_label(page["estimatedMinutes"]),
                        css_class="whitespace-nowrap",
                    )
                    TableCell(
                        _due_label(page["dueAt"]),
                        css_class="whitespace-nowrap",
                    )


def _recommended_pages(recommendations: list[dict[str, str]]) -> None:
    """Render recommended titles, or the empty-state sentence."""
    if not recommendations:
        Text("No recommended pages yet.")
        return
    for recommendation in recommendations:
        Text(recommendation["title"])


def _text_summary(
    queued: list[dict[str, Any]],
    next_read: dict[str, Any] | None,
    recommendations: list[dict[str, str]],
) -> str:
    """Return a short text summary for the model."""
    queued_minutes = _queued_minutes(queued)
    titles = [page["title"] for page in queued]
    recommendation_titles = [item["title"] for item in recommendations]
    minute_text = (
        "unknown min"
        if queued and all(page["estimatedMinutes"] is None for page in queued)
        else f"{queued_minutes} min"
    )
    parts = [
        f"Queued {len(queued)} page{'s' if len(queued) != 1 else ''} "
        f"({minute_text}).",
        f"Recommended {len(recommendations)} "
        f"page{'s' if len(recommendations) != 1 else ''}.",
    ]
    if titles:
        parts.append("Queued pages: " + "; ".join(titles) + ".")
    if next_read is None:
        parts.append("Next read: none.")
    else:
        parts.append(f"Next read: {_next_read_label(next_read)}.")
    if recommendation_titles:
        parts.append("Recommendations: " + "; ".join(recommendation_titles) + ".")
    else:
        parts.append("Recommendations: none.")
    return " ".join(parts)


def _queued_minutes(queued: list[dict[str, Any]]) -> int | float:
    """Sum known estimated minutes across queued pages."""
    total: int | float = 0
    for page in queued:
        minutes = page["estimatedMinutes"]
        if minutes is None:
            continue
        total += minutes
    return total


def _minutes_by_topic(queued: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Aggregate known queued minutes by topic for the optional bar chart."""
    totals: dict[str, int | float] = {}
    for page in queued:
        minutes = page["estimatedMinutes"]
        if minutes is None:
            continue
        topics = page["topics"] or ["Untopiced"]
        for topic in topics:
            totals[topic] = totals.get(topic, 0) + minutes
    return [{"topic": topic, "minutes": totals[topic]} for topic in sorted(totals)]


def _is_optional_minutes(minutes: Any) -> bool:
    """Return True when minutes is null or a real number."""
    if minutes is None:
        return True
    return isinstance(minutes, int | float) and not isinstance(minutes, bool)


def _minutes_label(minutes: int | float | None) -> str:
    """Return a minutes cell label, or unknown when minutes are missing."""
    if minutes is None:
        return "unknown"
    return str(minutes)


def _next_read_label(next_read: dict[str, Any]) -> str:
    """Return the next-read title and minutes, or unknown minutes."""
    minutes = next_read["estimatedMinutes"]
    if minutes is None:
        return f"{next_read['title']} · unknown"
    return f"{next_read['title']} · {minutes} min"


def _due_label(due_at: str | None) -> str:
    """Return a due-date cell label in the same style as the Now card."""
    if due_at is None or due_at == "":
        return "—"
    parsed = _parse_due_at(due_at)
    if parsed is None:
        return "—"
    local = parsed.astimezone()
    today = datetime.now().astimezone()
    if local.date() == today.date():
        return "Due today"
    if local < today:
        return "Overdue"
    return f"Due {_MONTHS[local.month - 1]} {local.day}"


def _parse_due_at(due_at: str) -> datetime | None:
    """Parse an ISO due timestamp, or return None when it is unreadable."""
    try:
        parsed = datetime.fromisoformat(due_at.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=datetime.now().astimezone().tzinfo)
    return parsed
