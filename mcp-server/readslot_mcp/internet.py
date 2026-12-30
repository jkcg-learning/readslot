"""Public HTTPS search, page fetch, and Open Library search tools."""

from __future__ import annotations

import http.client
import ipaddress
import json
import socket
import ssl
import urllib.parse
from html.parser import HTMLParser
from typing import Any, Protocol

from readslot_mcp.errors import (
    FETCH_FAILED,
    NEED_PUBLIC_HTTPS,
    OPEN_LIBRARY_FAILED,
    SEARCH_FAILED,
)

TIMEOUT_SECONDS = 15
MAX_BODY_CHARS = 200_000
MAX_REDIRECTS = 5
SEARCH_HOST = "api.duckduckgo.com"
OPEN_LIBRARY_HOST = "openlibrary.org"
OPEN_LIBRARY_LIMIT = 5
USER_AGENT = "ReadSlotMCP/0.1 (local research helper)"
REDIRECT_STATUSES = frozenset({301, 302, 303, 307, 308})
CGNAT_NETWORK = ipaddress.ip_network("100.64.0.0/10")
SKIP_TAGS = frozenset({"script", "style", "noscript"})
BLOCK_TAGS = frozenset(
    {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "section"}
)


class InternetError(Exception):
    """Raised when an internet tool fails with a next-step message."""


class HttpResponse:
    """One HTTP response with status, body text, and headers."""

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


class HttpClient(Protocol):
    """Minimal HTTP and DNS surface used by the internet tools."""

    def get(
        self,
        url: str,
        timeout: float,
        addresses: list[str] | None = None,
    ) -> Any:
        """Return a response for one GET without following redirects."""

    def resolve(self, host: str) -> list[str]:
        """Return IP addresses for a hostname."""


class DefaultHttpClient:
    """Live HTTPS client that does not follow redirects on its own."""

    def resolve(self, host: str) -> list[str]:
        """Resolve a hostname to IP address strings."""
        try:
            infos = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
        except OSError as exc:
            raise InternetError(NEED_PUBLIC_HTTPS) from exc
        addresses: list[str] = []
        for info in infos:
            address = info[4][0]
            if address not in addresses:
                addresses.append(address)
        if not addresses:
            raise InternetError(NEED_PUBLIC_HTTPS)
        return addresses

    def get(
        self,
        url: str,
        timeout: float,
        addresses: list[str] | None = None,
    ) -> HttpResponse:
        """GET one HTTPS URL pinned to checked addresses, without redirects."""
        parsed = urllib.parse.urlparse(url)
        host = parsed.hostname
        if parsed.scheme != "https" or not host:
            raise InternetError(NEED_PUBLIC_HTTPS)
        pinned = list(addresses) if addresses is not None else self.resolve(host)
        if not pinned or any(_is_blocked_ip(address) for address in pinned):
            raise InternetError(NEED_PUBLIC_HTTPS)
        port = parsed.port or 443
        path = parsed.path or "/"
        if parsed.query:
            path = f"{path}?{parsed.query}"
        host_header = host if port == 443 else f"{host}:{port}"
        context = ssl.create_default_context()
        last_error: Exception | None = None
        for address in pinned:
            connection = _PinnedHTTPSConnection(
                host,
                address,
                port,
                timeout,
                context,
            )
            try:
                connection.request(
                    "GET",
                    path,
                    headers={
                        "User-Agent": USER_AGENT,
                        "Accept": "*/*",
                        "Host": host_header,
                    },
                )
                response = connection.getresponse()
                raw = response.read(MAX_BODY_CHARS + 1)
                body = raw.decode("utf-8", errors="replace")[:MAX_BODY_CHARS]
                headers = _normalize_headers(response.headers)
                return HttpResponse(int(response.status), body, headers, url)
            except (
                OSError,
                TimeoutError,
                ssl.SSLError,
                http.client.HTTPException,
            ) as exc:
                last_error = exc
            finally:
                connection.close()
        raise InternetError(FETCH_FAILED) from last_error


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    """HTTPS connection that dials a checked IP and verifies the original host."""

    def __init__(
        self,
        host: str,
        pinned_ip: str,
        port: int,
        timeout: float,
        context: ssl.SSLContext,
    ) -> None:
        super().__init__(host, port=port, timeout=timeout, context=context)
        self._pinned_ip = pinned_ip

    def connect(self) -> None:
        """Connect to the pinned address and verify TLS for the original host."""
        sock = socket.create_connection((self._pinned_ip, self.port), self.timeout)
        if self._context is None:
            raise InternetError(FETCH_FAILED)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


_CLIENT: HttpClient | None = None


def set_http_client(client: HttpClient | None) -> None:
    """Install or clear the HTTP client used by internet tools."""
    global _CLIENT
    _CLIENT = client


def current_http_client() -> HttpClient:
    """Return the injected client, or the live HTTPS client."""
    if _CLIENT is not None:
        return _CLIENT
    return DefaultHttpClient()


def search_web(query: str) -> str:
    """Search DuckDuckGo Instant Answer and return titles, URLs, and snippets."""
    cleaned = query.strip()
    if not cleaned:
        raise InternetError(SEARCH_FAILED)
    params = urllib.parse.urlencode(
        {
            "q": cleaned,
            "format": "json",
            "no_html": "1",
            "skip_disambig": "1",
        }
    )
    url = f"https://{SEARCH_HOST}/?{params}"
    try:
        response = _get_checked(url, allowed_hosts={SEARCH_HOST}, failure=SEARCH_FAILED)
    except InternetError as exc:
        raise InternetError(SEARCH_FAILED) from exc
    if response.status != 200:
        raise InternetError(SEARCH_FAILED)
    try:
        payload = json.loads(response.body)
    except json.JSONDecodeError as exc:
        raise InternetError(SEARCH_FAILED) from exc
    lines = _search_lines(payload)
    if not lines:
        raise InternetError(SEARCH_FAILED)
    return "\n".join(lines)


def fetch_page(url: str) -> str:
    """Fetch one public HTTPS page and return bounded plain text."""
    try:
        response = _get_checked(url, allowed_hosts=None, failure=FETCH_FAILED)
    except InternetError:
        raise
    except Exception as exc:
        raise InternetError(FETCH_FAILED) from exc
    if response.status != 200:
        raise InternetError(FETCH_FAILED)
    text = strip_html(response.body[:MAX_BODY_CHARS])
    return text[:MAX_BODY_CHARS]


def search_open_library(query: str) -> str:
    """Search Open Library and return title, author, year, and public URL lines."""
    cleaned = query.strip()
    if not cleaned:
        raise InternetError(OPEN_LIBRARY_FAILED)
    params = urllib.parse.urlencode({"q": cleaned, "limit": str(OPEN_LIBRARY_LIMIT)})
    url = f"https://{OPEN_LIBRARY_HOST}/search.json?{params}"
    try:
        response = _get_checked(
            url,
            allowed_hosts={OPEN_LIBRARY_HOST},
            failure=OPEN_LIBRARY_FAILED,
        )
    except InternetError as exc:
        raise InternetError(OPEN_LIBRARY_FAILED) from exc
    if response.status != 200:
        raise InternetError(OPEN_LIBRARY_FAILED)
    try:
        payload = json.loads(response.body)
    except json.JSONDecodeError as exc:
        raise InternetError(OPEN_LIBRARY_FAILED) from exc
    docs = payload.get("docs") if isinstance(payload, dict) else None
    if not isinstance(docs, list) or not docs:
        raise InternetError(OPEN_LIBRARY_FAILED)
    lines: list[str] = []
    for doc in docs[:OPEN_LIBRARY_LIMIT]:
        line = _open_library_line(doc)
        if line:
            lines.append(line)
    if not lines:
        raise InternetError(OPEN_LIBRARY_FAILED)
    return "\n".join(lines)


def strip_html(raw: str) -> str:
    """Strip tags and skipped elements, returning collapsed plain text."""
    parser = _HtmlTextExtractor()
    parser.feed(raw)
    parser.close()
    text = "".join(parser.parts)
    lines = [" ".join(line.split()) for line in text.splitlines()]
    collapsed = "\n".join(line for line in lines if line)
    return collapsed.strip()


def assert_public_https_url(
    url: str,
    *,
    allowed_hosts: set[str] | None = None,
) -> list[str]:
    """Reject non-HTTPS, local, and private targets after DNS resolution."""
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or not parsed.hostname:
        raise InternetError(NEED_PUBLIC_HTTPS)
    host = parsed.hostname.rstrip(".").lower()
    if allowed_hosts is not None and host not in allowed_hosts:
        raise InternetError(NEED_PUBLIC_HTTPS)
    if _is_blocked_hostname(host):
        raise InternetError(NEED_PUBLIC_HTTPS)
    addresses = _addresses_for_host(host)
    if not addresses:
        raise InternetError(NEED_PUBLIC_HTTPS)
    for address in addresses:
        if _is_blocked_ip(address):
            raise InternetError(NEED_PUBLIC_HTTPS)
    return addresses


def _get_checked(
    url: str,
    *,
    allowed_hosts: set[str] | None,
    failure: str,
) -> Any:
    """GET a URL, following only redirects that stay on public HTTPS."""
    current = url
    client = current_http_client()
    for _ in range(MAX_REDIRECTS + 1):
        addresses = assert_public_https_url(current, allowed_hosts=allowed_hosts)
        try:
            response = client.get(current, TIMEOUT_SECONDS, addresses)
        except InternetError:
            raise
        except Exception as exc:
            raise InternetError(failure) from exc
        status = int(getattr(response, "status", 0))
        body = str(getattr(response, "body", ""))[:MAX_BODY_CHARS]
        headers = _normalize_headers(getattr(response, "headers", {}))
        wrapped = HttpResponse(status, body, headers, current)
        if status not in REDIRECT_STATUSES:
            return wrapped
        location = headers.get("location")
        if not location:
            raise InternetError(failure)
        current = urllib.parse.urljoin(current, location)
        if allowed_hosts is not None:
            next_host = urllib.parse.urlparse(current).hostname
            if next_host is None or next_host.rstrip(".").lower() not in allowed_hosts:
                raise InternetError(NEED_PUBLIC_HTTPS)
    raise InternetError(failure)


def _addresses_for_host(host: str) -> list[str]:
    """Return literal IPs or DNS answers for a host."""
    if _literal_ip(host) is not None:
        return [host]
    try:
        return list(current_http_client().resolve(host))
    except InternetError:
        raise
    except Exception as exc:
        raise InternetError(NEED_PUBLIC_HTTPS) from exc


def _literal_ip(host: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    """Parse host as an IP literal, including IPv6 without brackets."""
    try:
        return ipaddress.ip_address(host)
    except ValueError:
        return None


def _is_blocked_hostname(host: str) -> bool:
    """Return True for localhost names and other local host labels."""
    if host == "localhost" or host.endswith(".localhost"):
        return True
    if host.endswith(".local") or host.endswith(".internal"):
        return True
    return False


def _is_blocked_ip(address: str) -> bool:
    """Return True for loopback, link-local, private, and other non-public IPs."""
    try:
        parsed = ipaddress.ip_address(address.split("%", 1)[0])
    except ValueError:
        return True
    if parsed.version == 6 and parsed.ipv4_mapped is not None:
        parsed = parsed.ipv4_mapped
    if parsed.version == 4 and parsed in CGNAT_NETWORK:
        return True
    return bool(
        parsed.is_loopback
        or parsed.is_private
        or parsed.is_link_local
        or parsed.is_multicast
        or parsed.is_reserved
        or parsed.is_unspecified
    )


def _normalize_headers(headers: Any) -> dict[str, str]:
    """Return lower-cased header names."""
    if headers is None:
        return {}
    items = headers.items() if hasattr(headers, "items") else []
    return {str(key).lower(): str(value) for key, value in items}


def _search_lines(payload: Any) -> list[str]:
    """Flatten DuckDuckGo Instant Answer JSON into result lines."""
    if not isinstance(payload, dict):
        return []
    lines: list[str] = []
    abstract = payload.get("AbstractText")
    abstract_url = payload.get("AbstractURL")
    heading = payload.get("Heading")
    if isinstance(abstract, str) and abstract.strip():
        title = heading if isinstance(heading, str) and heading else "Abstract"
        lines.append(_format_hit(title, abstract_url, abstract))
    for item in payload.get("Results") or []:
        line = _line_from_topic(item)
        if line:
            lines.append(line)
    for item in _related_topics(payload.get("RelatedTopics") or []):
        line = _line_from_topic(item)
        if line:
            lines.append(line)
    return lines


def _related_topics(items: Any) -> list[Any]:
    """Yield RelatedTopics entries, including nested topic groups."""
    flat: list[Any] = []
    if not isinstance(items, list):
        return flat
    for item in items:
        if isinstance(item, dict) and isinstance(item.get("Topics"), list):
            flat.extend(_related_topics(item["Topics"]))
        else:
            flat.append(item)
    return flat


def _line_from_topic(item: Any) -> str | None:
    """Format one DuckDuckGo result or related topic."""
    if not isinstance(item, dict):
        return None
    url = item.get("FirstURL")
    text = item.get("Text")
    if not isinstance(url, str) or not url or not isinstance(text, str) or not text:
        return None
    title = text.split(" - ", 1)[0]
    return _format_hit(title, url, text)


def _format_hit(title: str, url: Any, snippet: str) -> str:
    """Format one search hit as title, URL, and snippet lines."""
    url_text = url if isinstance(url, str) else ""
    return f"Title: {title}\nURL: {url_text}\nSnippet: {snippet}"


def _open_library_line(doc: Any) -> str | None:
    """Format one Open Library doc as title, author, year, and public URL."""
    if not isinstance(doc, dict):
        return None
    title = doc.get("title")
    key = doc.get("key")
    if not isinstance(title, str) or not title.strip():
        return None
    if not isinstance(key, str) or not key.strip():
        return None
    authors = doc.get("author_name")
    author = "unknown"
    if isinstance(authors, list) and authors:
        first = authors[0]
        if isinstance(first, str) and first.strip():
            author = first.strip()
    year_value = doc.get("first_publish_year")
    year = "unknown"
    if isinstance(year_value, int):
        year = str(year_value)
    elif isinstance(year_value, str) and year_value.strip():
        year = year_value.strip()
    page_url = f"https://{OPEN_LIBRARY_HOST}{key if key.startswith('/') else '/' + key}"
    return (
        f"Title: {title.strip()} | Author: {author} | Year: {year} | URL: {page_url}"
    )


class _HtmlTextExtractor(HTMLParser):
    """Collect visible text while dropping tags and script/style bodies."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        del attrs
        if tag in SKIP_TAGS:
            self._skip += 1
            return
        if self._skip == 0 and tag in BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in SKIP_TAGS and self._skip:
            self._skip -= 1
            return
        if self._skip == 0 and tag in BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip == 0:
            self.parts.append(data)
