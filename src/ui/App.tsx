import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { browser } from "wxt/browser";
import {
  addCapture,
  emptyLibrary,
  encodeBackup,
  MAX_BACKUP_BYTES,
  mergeBackup,
  parseBackup,
  recommend,
  removeItem,
  reviewSummary,
  type Followup,
  type Library,
  type ReadingItem,
  type Summary,
} from "../domain/library";
import { loadLibrary, changeLibrary } from "../storage/library";
import {
  captureCurrentPage,
  observeActivePage,
  type CaptureTarget,
} from "../browser/capture";
import { generateInsights, type InsightProvider } from "../ai/insights";
import { OLLAMA_ORIGIN } from "../ai/ollama";
import { runReadingAgent, type AgentTraceStep } from "../ai/agent";
import {
  MCP_ORIGIN,
  mcpUnavailableMessage,
  type ResearchMode,
} from "../ai/mcp";
import {
  describeToolCall,
  describeToolResult,
  recommendedRead,
} from "./agent-display";
import { PrefabHost } from "./PrefabHost";
import { findPagesOffer, type PageRecommendation } from "./recommendations";

type Save = (update: (library: Library) => void) => Promise<void>;
type IconName =
  | "book"
  | "clock"
  | "plus"
  | "arrow"
  | "check"
  | "back"
  | "settings"
  | "download"
  | "close";
const paths: Record<IconName, ReactNode> = {
  book: (
    <>
      <path d="M3 5.5c3-1 6-.6 9 1.5 3-2.1 6-2.5 9-1.5v13c-3-1-6-.6-9 1.5-3-2.1-6-2.5-9-1.5z" />
      <path d="M12 7v13" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  arrow: <path d="M5 12h14m-5-5 5 5-5 5" />,
  check: <path d="m5 12 4 4L19 6" />,
  back: <path d="M19 12H5m5-5-5 5 5 5" />,
  settings: (
    <>
      <path d="m9 3-.8 2.4-2.5.5-.8 2.4L6.5 10v4l-1.6 1.7.8 2.4 2.5.5L9 21h6l.8-2.4 2.5-.5.8-2.4-1.6-1.7v-4l1.6-1.7-.8-2.4-2.5-.5L15 3z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  download: <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />,
  close: <path d="m6 6 12 12M6 18 18 6" />,
};
function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
function host(url: string) {
  return new URL(url).hostname.replace(/^www\./, "");
}
function dateLabel(iso: string | null) {
  if (!iso) return "No deadline yet";
  const date = new Date(iso);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) return "Due today";
  if (date < today) return "Overdue";
  return `Due ${date.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}
function localInput(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}
function instant(value: FormDataEntryValue | null) {
  return value ? new Date(String(value)).toISOString() : null;
}
function message(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Your saved library is still here.";
}

/** Local reading workspace. All writes are explicit and AI is called only from user actions. */
export function App() {
  const [library, setLibrary] = useState<Library>(emptyLibrary);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<"now" | "library" | "settings">("now");
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [captureTarget, setCaptureTarget] = useState<CaptureTarget | null>(
    null,
  );
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => observeActivePage(setCaptureTarget), []);
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void loadLibrary()
        .then((value) => {
          if (active) {
            setLibrary(value);
            setLoaded(true);
          }
        })
        .catch((failure) => {
          if (active) setError(message(failure));
        });
    };
    refresh();
    channel.current = new BroadcastChannel("readslot-library");
    channel.current.onmessage = refresh;
    void browser.runtime
      .sendMessage({ type: "library-changed" })
      .catch(() => undefined);
    return () => {
      active = false;
      channel.current?.close();
    };
  }, []);
  const save: Save = async (update) => {
    try {
      const next = await changeLibrary(update);
      setLibrary(next);
      channel.current?.postMessage("changed");
      void browser.runtime
        .sendMessage({ type: "library-changed" })
        .catch(() => undefined);
    } catch (failure) {
      setError(message(failure));
      throw failure;
    }
  };
  async function capture() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const page = await captureCurrentPage(captureTarget);
      let itemId = "";
      await save((data) => {
        itemId = addCapture(data, page);
      });
      setSelected(itemId);
      setNotice(
        page.sourceText
          ? "Page saved on this computer."
          : "Link saved. Add source text or notes if the page could not be captured.",
      );
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  const item = library.items.find((entry) => entry.id === selected);
  const pending = library.items.filter((entry) =>
    ["queued", "reading"].includes(entry.status),
  );
  const next = recommend(library.items, minutes);
  const open = (id: string) => {
    setSelected(id);
    setError("");
    setNotice("");
  };
  return (
    <div className="app-shell">
      <header className="app-header">
        <button
          className="brand"
          onClick={() => {
            setSelected(null);
            setView("now");
          }}
          aria-label="ReadSlot home"
        >
          <span className="brand-mark">
            <Icon name="book" />
          </span>
          <span>
            ReadSlot<span className="brand-dot">.</span>
          </span>
        </button>
        <span className="local-label">
          <span />
          LOCAL
        </span>
        <button
          className={`icon-button ${view === "settings" ? "active" : ""}`}
          aria-label="Settings"
          onClick={() => {
            setSelected(null);
            setView("settings");
          }}
        >
          <Icon name="settings" />
        </button>
      </header>
      {!item && (
        <nav className="tabs" aria-label="Workspace">
          <button
            className={view === "now" ? "selected" : ""}
            onClick={() => setView("now")}
          >
            Now
          </button>
          <button
            className={view === "library" ? "selected" : ""}
            onClick={() => setView("library")}
          >
            Library{" "}
            <span>
              {
                library.items.filter((entry) => entry.status !== "archived")
                  .length
              }
            </span>
          </button>
        </nav>
      )}
      {error && (
        <div className="banner error" role="alert">
          <span>{error}</span>
          <button aria-label="Dismiss error" onClick={() => setError("")}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {notice && (
        <div className="banner success" role="status">
          {notice}
        </div>
      )}
      {!loaded ? (
        <main>
          <p className="muted" role="status">
            Opening your local library…
          </p>
        </main>
      ) : item ? (
        <ItemDetail
          key={item.id}
          item={item}
          library={library}
          save={save}
          back={() => setSelected(null)}
          onError={(failure) => setError(message(failure))}
          onNotice={setNotice}
        />
      ) : view === "settings" ? (
        <Settings
          library={library}
          save={save}
          onError={(failure) => setError(message(failure))}
          onNotice={setNotice}
        />
      ) : view === "library" ? (
        <LibraryView
          library={library}
          open={open}
          capture={capture}
          busy={busy}
        />
      ) : (
        <main>
          <div className="eyebrow">
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </div>
          <h1>
            A little time.
            <br />
            <span>A clear next step.</span>
          </h1>
          <p className="intro">
            You don’t have to read everything. Start with one worthwhile page.
          </p>
          <button
            className="save-page"
            onClick={() => void capture()}
            disabled={busy}
          >
            <span className="circle-plus">
              <Icon name="plus" />
            </span>
            <span>
              {busy ? "Saving page…" : "Save this page"}
              <small>
                {captureTarget
                  ? `Save from ${host(captureTarget.url)}`
                  : "Choose a webpage to save"}
              </small>
            </span>
            <Icon name="arrow" />
          </button>
          <section className="time-picker" aria-label="Available reading time">
            <div className="section-label">
              <Icon name="clock" />
              <span>How much time do you have?</span>
            </div>
            <div className="time-options">
              {[5, 10, 20, 30].map((value) => (
                <button
                  key={value}
                  aria-pressed={minutes === value}
                  onClick={() => setMinutes(value)}
                >
                  {value}
                  <small> min</small>
                </button>
              ))}
              <button
                aria-pressed={minutes === null}
                onClick={() => setMinutes(null)}
              >
                Any
              </button>
            </div>
          </section>
          <div className="section-heading">
            <h2>Your next read</h2>
            <span>One page at a time</span>
          </div>
          {next.nothingFits && (
            <p className="callout">
              Nothing fits that time yet. Here’s the shortest option—choose it
              or give yourself a little longer.
            </p>
          )}
          {next.next ? (
            <article className="next-card">
              <div className="card-kicker">
                <span>
                  <span className="glow-dot" />
                  PICKED FOR YOU
                </span>
                <span>
                  {next.next.estimatedMinutes
                    ? `${next.next.estimatedMinutes} min`
                    : "Time unknown"}
                </span>
              </div>
              <h2>{next.next.title}</h2>
              <p>{host(next.next.url)}</p>
              <div className="next-meta">
                <span>{dateLabel(next.next.dueAt)}</span>
                {next.next.topics.length > 0 && (
                  <span>{next.next.topics.join(" / ")}</span>
                )}
              </div>
              <button
                className="light-button"
                onClick={() => open(next.next!.id)}
              >
                Make room for this <Icon name="arrow" />
              </button>
            </article>
          ) : (
            <div className="empty-card">
              <span className="empty-icon">
                <Icon name="book" />
              </span>
              <h3>
                {library.items.length
                  ? "A little breathing room."
                  : "Your next good read starts here."}
              </h3>
              <p>
                {library.items.length
                  ? "Your reading queue is clear. Follow-ups are waiting below if you have any."
                  : "Save a page you care about. We’ll help you give it a moment."}
              </p>
            </div>
          )}
          {next.urgent && (
            <button
              className="urgent-callout"
              onClick={() => open(next.urgent!.id)}
            >
              <Icon name="clock" />
              <span>
                More urgent, needs longer
                <strong>
                  {next.urgent.title} · {next.urgent.estimatedMinutes ?? "?"}{" "}
                  min
                </strong>
              </span>
              <Icon name="arrow" />
            </button>
          )}
          <div className="shelf-stats">
            <div>
              <strong>{pending.length}</strong>
              <span>saved</span>
            </div>
            <div>
              <strong>
                {pending.reduce(
                  (total, entry) => total + (entry.estimatedMinutes ?? 0),
                  0,
                )}
                <small> min</small>
              </strong>
              <span>estimated reading</span>
            </div>
            <div>
              <strong>
                {
                  library.items.filter((entry) => entry.status === "read")
                    .length
                }
              </strong>
              <span>finished</span>
            </div>
          </div>
          <ResearchPanels
            library={library}
            save={save}
            onError={(failure) => setError(message(failure))}
            onNotice={setNotice}
          />
          <FollowupList
            library={library}
            save={save}
            open={open}
            onError={(failure) => setError(message(failure))}
          />
          <footer className="app-footer">
            <span className="tiny-dot" /> Your library stays on this computer.
          </footer>
        </main>
      )}
    </div>
  );
}

function LibraryView({
  library,
  open,
  capture,
  busy,
}: {
  library: Library;
  open: (id: string) => void;
  capture: () => Promise<void>;
  busy: boolean;
}) {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("All topics");
  const [status, setStatus] = useState("active");
  const topics = [
    ...new Set(library.items.flatMap((item) => item.topics)),
  ].sort();
  const items = library.items
    .filter(
      (item) =>
        (status === "all" ||
          (status === "active"
            ? ["queued", "reading"].includes(item.status)
            : item.status === status)) &&
        (topic === "All topics" || item.topics.includes(topic)) &&
        `${item.title} ${item.url} ${item.topics.join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999") ||
        b.createdAt.localeCompare(a.createdAt),
    );
  return (
    <main>
      <div className="eyebrow">A PLACE FOR WHAT MATTERS</div>
      <h1>
        Your reading library<span className="brand-dot">.</span>
      </h1>
      <p className="intro">Give each page a purpose. Let the rest go.</p>
      <button
        className="primary wide"
        onClick={() => void capture()}
        disabled={busy}
      >
        <Icon name="plus" />
        Save this page
      </button>
      <label className="search-field">
        <span className="sr-only">Search saved pages</span>
        <input
          type="search"
          placeholder="Find a page or topic…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div className="filter-row">
        <label>
          <span className="sr-only">Filter by topic</span>
          <select
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
          >
            <option>All topics</option>
            {topics.map((entry) => (
              <option key={entry}>{entry}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Filter by reading status</span>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="active">To read</option>
            <option value="read">Finished</option>
            <option value="archived">Archived</option>
            <option value="all">All pages</option>
          </select>
        </label>
      </div>
      <div className="section-heading">
        <h2>
          {items.length} {items.length === 1 ? "page" : "pages"}
        </h2>
      </div>
      <div className="page-list">
        {items.map((item) => (
          <button
            key={item.id}
            className="page-row"
            onClick={() => open(item.id)}
          >
            <span className="page-monogram">
              {host(item.url).slice(0, 1).toUpperCase()}
            </span>
            <span className="page-row-body">
              <small>{host(item.url)}</small>
              <strong>{item.title}</strong>
              <span>
                {item.estimatedMinutes
                  ? `${item.estimatedMinutes} min`
                  : "Time unknown"}{" "}
                <span className="separator">·</span>{" "}
                {item.status === "read" ? "Finished" : dateLabel(item.dueAt)}
              </span>
              {item.topics.length > 0 && (
                <span className="topic-text">{item.topics.join(" / ")}</span>
              )}
            </span>
            <Icon name="arrow" />
          </button>
        ))}
      </div>
      {!items.length && (
        <div className="empty-card">
          <Icon name="book" />
          <h3>A little space in your library.</h3>
          <p>Save a page or change the filters to find your reads.</p>
        </div>
      )}
    </main>
  );
}

function ItemDetail({
  item,
  library,
  save,
  back,
  onError,
  onNotice,
}: {
  item: ReadingItem;
  library: Library;
  save: Save;
  back: () => void;
  onError: (failure: unknown) => void;
  onNotice: (text: string) => void;
}) {
  const [notes, setNotes] = useState(item.notes);
  const [noteStatus, setNoteStatus] = useState("Saved locally");
  const [busy, setBusy] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [actionTitle, setActionTitle] = useState("");
  const [source, setSource] = useState<"text" | "notes">(
    item.sourceText ? "text" : "notes",
  );
  const [provider, setProvider] = useState<InsightProvider>("groq");
  const [stream, setStream] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    void browser.storage.local.get("aiProvider").then((value) => {
      if (isInsightProvider(value.aiProvider)) setProvider(value.aiProvider);
    });
  }, []);
  useEffect(() => () => controller.current?.abort(), []);
  const patch = async (update: Partial<ReadingItem>) =>
    save((data) => {
      const current = data.items.find((entry) => entry.id === item.id);
      if (!current) throw new Error("This page has been removed.");
      Object.assign(current, update, { updatedAt: new Date().toISOString() });
    });
  async function runAI(task: "summary" | "topics") {
    setBusy(true);
    setStream("");
    try {
      const stored = await browser.storage.session.get([
        "groqKey",
        "geminiKey",
      ]);
      const groqKey = typeof stored.groqKey === "string" ? stored.groqKey : "";
      const geminiKey =
        typeof stored.geminiKey === "string" ? stored.geminiKey : "";
      const selected = resolveProvider(provider, groqKey, geminiKey);
      const key = selected === "gemini" ? geminiKey : groqKey;
      if (selected !== "ollama" && !key)
        throw new Error(
          "Add a Groq or Gemini key in Settings for this browser session.",
        );
      const permitted = await browser.permissions.contains({
        origins: [providerOrigin(selected)],
      });
      if (!permitted) throw new Error(providerAccessError(selected));
      controller.current = new AbortController();
      const timer = setTimeout(() => controller.current?.abort(), 180_000);
      let result;
      try {
        result = await generateInsights({
          provider: selected,
          key,
          source: source === "text" ? item.sourceText : notes,
          task,
          signal: controller.current.signal,
          onToken: setStream,
        });
      } finally {
        clearTimeout(timer);
      }
      const streamHoldMs = 700;
      await new Promise((resolve) => setTimeout(resolve, streamHoldMs));
      if (task === "topics") setSuggestions(result.topics);
      else {
        if (!result.summary.trim())
          throw new Error(
            "The model returned an empty summary. No draft was saved.",
          );
        await save((data) => {
          if (!data.items.some((entry) => entry.id === item.id))
            throw new Error("This page has been removed.");
          data.summaries.push({
            id: crypto.randomUUID(),
            itemId: item.id,
            originalText: result.summary,
            text: result.summary,
            status: "draft",
            sourceKind: source === "notes" ? "notes" : item.sourceKind,
            suggestedTopics: result.topics,
            suggestedActions: result.actions,
            model: result.model,
            createdAt: new Date().toISOString(),
            reviewedAt: null,
          });
        });
      }
      onNotice(
        result.partial
          ? "Draft uses the first 18,000 characters only. Review it against the complete page."
          : result.retried
            ? "The first reply failed validation. A retry produced this draft for your review."
            : task === "topics"
              ? "Topic suggestions are ready for your review."
              : "A draft is ready. Your approval makes it part of your notes.",
      );
    } catch (failure) {
      onError(
        failure instanceof DOMException && failure.name === "AbortError"
          ? new Error(
              "Generation stopped or timed out. Your local work is safe.",
            )
          : failure,
      );
    } finally {
      setBusy(false);
    }
  }
  async function updateMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await patch({
        title: String(data.get("title")).trim(),
        estimatedMinutes: data.get("estimate")
          ? Number(data.get("estimate"))
          : null,
        topics: [
          ...new Set(
            String(data.get("topics"))
              .split(",")
              .map((entry) => entry.trim())
              .filter(Boolean),
          ),
        ],
        dueAt: instant(data.get("dueAt")),
        remindAt: instant(data.get("remindAt")),
      });
      onNotice("Reading details saved locally.");
    } catch (failure) {
      onError(failure);
    }
  }
  const summaries = library.summaries
    .filter((summary) => summary.itemId === item.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <main className="detail-view">
      <button className="text-button back" onClick={back}>
        <Icon name="back" />
        Back to your library
      </button>
      <div className="eyebrow">{host(item.url)}</div>
      <h1 className="detail-title">{item.title}</h1>
      <div className="detail-meta">
        <span className={`pill ${item.status === "read" ? "green" : ""}`}>
          {item.status === "read"
            ? "Finished"
            : item.status === "archived"
              ? "Archived"
              : "In your library"}
        </span>
        <span>
          {item.estimatedMinutes
            ? `${item.estimatedMinutes} min read`
            : "Reading time unknown"}
        </span>
      </div>
      <div className="action-row">
        <button
          className="primary"
          onClick={() => {
            void browser.tabs.create({ url: item.url }).catch(onError);
          }}
        >
          Open page <Icon name="arrow" />
        </button>
        <button
          className="secondary"
          onClick={() =>
            void patch(
              item.status === "read"
                ? { status: "queued", readAt: null }
                : { status: "read", readAt: new Date().toISOString() },
            ).catch(onError)
          }
        >
          <Icon name="check" />
          {item.status === "read" ? "Read again" : "Mark as read"}
        </button>
      </div>
      <details className="disclosure">
        <summary>
          Reading details <span>Deadline, topic & reminder</span>
        </summary>
        <form
          onSubmit={(event) => void updateMetadata(event)}
          className="form-stack"
        >
          <label>
            Page title
            <input
              name="title"
              defaultValue={item.title}
              maxLength={500}
              required
            />
          </label>
          <div className="two-columns">
            <label>
              Estimated minutes
              <input
                type="number"
                name="estimate"
                min="1"
                max="1440"
                defaultValue={item.estimatedMinutes ?? ""}
                placeholder="Unknown"
              />
            </label>
            <label>
              Topics, comma separated
              <input
                name="topics"
                defaultValue={item.topics.join(", ")}
                maxLength={1000}
                placeholder="Design, engineering…"
              />
            </label>
          </div>
          <label>
            Read by
            <input
              type="datetime-local"
              name="dueAt"
              defaultValue={localInput(item.dueAt)}
            />
          </label>
          <label>
            Remind me
            <input
              type="datetime-local"
              name="remindAt"
              defaultValue={localInput(item.remindAt)}
            />
          </label>
          <p className="field-help">
            Times use {Intl.DateTimeFormat().resolvedOptions().timeZone}. Chrome
            and your OS must allow notifications.
          </p>
          <button className="secondary" type="submit">
            Save reading details
          </button>
        </form>
      </details>
      <section className="notes-section">
        <div className="section-heading">
          <h2>Your notes</h2>
          <span role="status">{noteStatus}</span>
        </div>
        <textarea
          className="notes-input"
          aria-label="Your notes"
          value={notes}
          placeholder="What is worth keeping? A thought, a quote, a question…"
          maxLength={100_000}
          onChange={(event) => {
            const value = event.target.value;
            setNotes(value);
            setNoteStatus("Saving…");
            void patch({ notes: value })
              .then(() => setNoteStatus("Saved locally"))
              .catch(() =>
                setNoteStatus("Not saved — keep this text and retry"),
              );
          }}
        />
      </section>
      <details className="disclosure">
        <summary>
          Saved source text{" "}
          <span>
            {item.sourceText
              ? `${item.sourceText.length.toLocaleString()} characters`
              : "Link only"}
          </span>
        </summary>
        <p className="field-help">
          Best-effort capture. Paste the article text here if capture missed the
          content you need.
        </p>
        <textarea
          aria-label="Source text"
          defaultValue={item.sourceText}
          maxLength={100_000}
          rows={7}
          onBlur={(event) => {
            if (event.target.value !== item.sourceText)
              void patch({
                sourceText: event.target.value,
                sourceKind: "pasted",
              }).catch(onError);
          }}
        />
      </details>
      <section className="ai-section">
        <div className="section-heading">
          <h2>Keep the useful parts</h2>
          <span className="pill">OPTIONAL AI</span>
        </div>
        <p className="field-help">
          Groq, Gemini, or local Ollama drafts. You decide what stays.
        </p>
        <label className="source-select">
          Model for this request
          <select
            aria-label="AI model"
            value={provider}
            onChange={(event) => {
              const next = event.target.value as InsightProvider;
              setProvider(next);
              void browser.storage.local.set({ aiProvider: next });
            }}
          >
            <option value="groq">Groq · openai/gpt-oss-20b</option>
            <option value="gemini">Gemini Flash · gemini-3.8-flash</option>
            <option value="ollama">Ollama · llama3.2</option>
          </select>
        </label>
        <label className="source-select">
          Source for this request
          <select
            aria-label="AI source"
            value={source}
            onChange={(event) =>
              setSource(event.target.value as "text" | "notes")
            }
          >
            <option value="text">
              Saved article text{item.sourceText ? "" : " (not available)"}
            </option>
            <option value="notes">My notes only</option>
          </select>
        </label>
        <p className="field-help">
          Only this source goes to the selected model when you choose an AI
          action. Requests use up to 18,000 characters. The reply streams here,
          then ReadSlot validates the JSON before saving a draft.
        </p>
        <div className="action-row">
          <button
            className="secondary"
            disabled={busy || item.status !== "read"}
            onClick={() => void runAI("summary")}
          >
            {busy ? "Drafting…" : "Draft summary"}
          </button>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => void runAI("topics")}
          >
            Suggest topics
          </button>
        </div>
        {busy && (
          <pre className="stream-preview" aria-live="polite">
            {stream || "Waiting for the first tokens…"}
          </pre>
        )}
        {item.status !== "read" && (
          <p className="field-help">
            Mark the page as read to draft a summary.
          </p>
        )}
        {suggestions.length > 0 && (
          <div className="suggestions">
            {suggestions
              .filter((entry) => !item.topics.includes(entry))
              .map((entry) => (
                <button
                  className="chip"
                  key={entry}
                  onClick={() =>
                    void patch({ topics: [...item.topics, entry] }).catch(
                      onError,
                    )
                  }
                >
                  + {entry}
                </button>
              ))}
            <button className="text-button" onClick={() => setSuggestions([])}>
              Dismiss suggestions
            </button>
          </div>
        )}
        {summaries.map((summary) => (
          <SummaryCard
            key={summary.id}
            summary={summary}
            save={save}
            onError={onError}
            acceptTopic={(value) =>
              void patch({
                topics: [...new Set([...item.topics, value])],
              }).catch(onError)
            }
            proposeAction={setActionTitle}
          />
        ))}
      </section>
      <section className="followup-section">
        <div className="section-heading">
          <h2>Make it useful later</h2>
        </div>
        <p className="field-help">
          A re-read, a next action, or a check-in. Your call.
        </p>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            void save((current) => {
              current.followups.push({
                id: crypto.randomUUID(),
                itemId: item.id,
                type: String(data.get("type")) as Followup["type"],
                title: String(data.get("title")).trim(),
                dueAt: instant(data.get("date"))!,
                notify: data.get("notify") === "on",
                completedAt: null,
              });
            })
              .then(() => {
                form.reset();
                setActionTitle("");
                onNotice("Follow-up scheduled on this computer.");
              })
              .catch(onError);
          }}
        >
          <label>
            Follow-up title
            <input
              name="title"
              value={actionTitle}
              onChange={(event) => setActionTitle(event.target.value)}
              placeholder="Try the idea in my own project"
              maxLength={300}
              required
            />
          </label>
          <div className="two-columns">
            <label>
              Type
              <select name="type">
                <option value="action">Action item</option>
                <option value="reread">Re-read</option>
                <option value="progress">Progress check</option>
              </select>
            </label>
            <label>
              When
              <input type="datetime-local" name="date" required />
            </label>
          </div>
          <label className="check-label">
            <input type="checkbox" name="notify" defaultChecked />
            Remind me in Chrome
          </label>
          <button className="secondary" type="submit">
            <Icon name="plus" />
            Add follow-up
          </button>
        </form>
        <FollowupList
          library={library}
          itemId={item.id}
          save={save}
          onError={onError}
        />
      </section>
      <div className="danger-row">
        <button
          className="text-button"
          onClick={() =>
            void patch({
              status: item.status === "archived" ? "queued" : "archived",
            }).catch(onError)
          }
        >
          {item.status === "archived" ? "Return to library" : "Archive page"}
        </button>
        <button
          className="text-button danger"
          onClick={() => {
            if (
              window.confirm(
                "Delete this page, its notes, summary history, and follow-ups from this local library?",
              )
            )
              void save((data) => removeItem(data, item.id))
                .then(back)
                .catch(onError);
          }}
        >
          Delete page
        </button>
      </div>
    </main>
  );
}

function SummaryCard({
  summary,
  save,
  onError,
  acceptTopic,
  proposeAction,
}: {
  summary: Summary;
  save: Save;
  onError: (failure: unknown) => void;
  acceptTopic: (value: string) => void;
  proposeAction: (value: string) => void;
}) {
  const [text, setText] = useState(summary.text);
  return (
    <article className={`summary-card ${summary.status}`}>
      <div className="section-heading">
        <strong>
          {summary.status === "draft"
            ? "For your review"
            : summary.status === "approved"
              ? "Approved summary"
              : "Rejected draft"}
        </strong>
        <span className="pill">{summary.status}</span>
      </div>
      <p className="field-help">
        Source:{" "}
        {summary.sourceKind === "notes"
          ? "your notes"
          : summary.sourceKind === "pasted"
            ? "pasted text"
            : "saved article"}{" "}
        · {new Date(summary.createdAt).toLocaleDateString()}
      </p>
      {summary.status === "draft" ? (
        <>
          <textarea
            aria-label="Summary draft"
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={7}
            maxLength={20_000}
          />
          <div className="action-row">
            <button
              className="primary"
              onClick={() =>
                void save((data) =>
                  reviewSummary(data, summary.id, "approved", text),
                ).catch(onError)
              }
            >
              <Icon name="check" />
              Approve{text !== summary.originalText ? " edited" : ""}
            </button>
            <button
              className="text-button"
              onClick={() =>
                void save((data) =>
                  reviewSummary(data, summary.id, "rejected", text),
                ).catch(onError)
              }
            >
              Reject
            </button>
          </div>
        </>
      ) : (
        <p className="summary-text">{summary.text}</p>
      )}
      {summary.text !== summary.originalText && (
        <details>
          <summary>Original generated draft</summary>
          <p className="summary-text">{summary.originalText}</p>
        </details>
      )}
      {summary.suggestedTopics.length > 0 && (
        <div className="suggestions">
          <p className="field-help">Accept a suggested topic</p>
          {summary.suggestedTopics.map((entry) => (
            <button
              key={entry}
              className="chip"
              onClick={() => acceptTopic(entry)}
            >
              + {entry}
            </button>
          ))}
        </div>
      )}
      {summary.suggestedActions.length > 0 && (
        <details>
          <summary>Suggested next steps</summary>
          {summary.suggestedActions.map((entry) => (
            <button
              key={entry}
              className="proposed-action"
              onClick={() => proposeAction(entry)}
            >
              + {entry}
              <small>
                Fills the follow-up form; you choose when to schedule it.
              </small>
            </button>
          ))}
        </details>
      )}
    </article>
  );
}

function ResearchPanels({
  library,
  save,
  onError,
  onNotice,
}: {
  library: Library;
  save: Save;
  onError: (failure: unknown) => void;
  onNotice: (text: string) => void;
}) {
  const [provider, setProvider] = useState<InsightProvider>("groq");
  const [mcpEnabled, setMcpEnabled] = useState(false);
  useEffect(() => {
    void browser.storage.local
      .get(["aiProvider", "mcpEnabled"])
      .then((value) => {
        if (isInsightProvider(value.aiProvider)) setProvider(value.aiProvider);
        setMcpEnabled(value.mcpEnabled === true);
      });
  }, []);
  return (
    <>
      <ReadingAgent
        library={library}
        provider={provider}
        onProvider={setProvider}
        onError={onError}
      />
      <FindPages
        library={library}
        save={save}
        provider={provider}
        onProvider={setProvider}
        mcpEnabled={mcpEnabled}
        onError={onError}
        onNotice={onNotice}
      />
    </>
  );
}

function AgentModelSelect({
  provider,
  onProvider,
  label,
}: {
  provider: InsightProvider;
  onProvider: (provider: InsightProvider) => void;
  label: string;
}) {
  return (
    <label className="source-select">
      Model for this question
      <select
        aria-label={label}
        value={provider}
        onChange={(event) => onProvider(event.target.value as InsightProvider)}
      >
        <option value="groq">Groq · openai/gpt-oss-20b</option>
        <option value="gemini">Gemini Flash · gemini-3.8-flash</option>
        <option value="ollama">Ollama · llama3.2</option>
      </select>
    </label>
  );
}

function ReadingAgent({
  library,
  provider,
  onProvider,
  onError,
}: {
  library: Library;
  provider: InsightProvider;
  onProvider: (provider: InsightProvider) => void;
  onError: (failure: unknown) => void;
}) {
  const [question, setQuestion] = useState(
    "List my queued pages, how many queued minutes are in my library, and what should I read next if I have 10 minutes?",
  );
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<AgentTraceStep[]>([]);
  const [answer, setAnswer] = useState("");
  async function ask() {
    setBusy(true);
    setSteps([]);
    setAnswer("");
    try {
      const stored = await browser.storage.session.get([
        "groqKey",
        "geminiKey",
      ]);
      const groqKey = typeof stored.groqKey === "string" ? stored.groqKey : "";
      const geminiKey =
        typeof stored.geminiKey === "string" ? stored.geminiKey : "";
      const selected = resolveProvider(provider, groqKey, geminiKey);
      const key = selected === "gemini" ? geminiKey : groqKey;
      if (selected !== "ollama" && !key)
        throw new Error(
          "Add a Groq or Gemini key in Settings for this browser session.",
        );
      if (
        !(await browser.permissions.contains({
          origins: [providerOrigin(selected)],
        }))
      )
        throw new Error(providerAccessError(selected));
      const result = await runReadingAgent({
        provider: selected,
        key,
        question,
        library,
        onStep: setSteps,
      });
      setAnswer(result.answer);
      setSteps(result.steps);
    } catch (failure) {
      onError(failure);
    } finally {
      setBusy(false);
    }
  }
  const suggestion = answer ? recommendedRead(steps, library.items) : null;
  return (
    <section className="agent-panel" aria-label="Reading agent">
      <div className="section-heading">
        <h2>Ask your library</h2>
        <span className="pill">OPTIONAL AI</span>
      </div>
      <p className="field-help">
        The agent looks up this local library with tools. It does not change
        saved pages.
      </p>
      <AgentModelSelect
        provider={provider}
        onProvider={onProvider}
        label="Agent model"
      />
      <textarea
        aria-label="Agent question"
        rows={3}
        maxLength={500}
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
      />
      <button className="primary" disabled={busy} onClick={() => void ask()}>
        {busy ? "Working…" : "Ask the reading agent"}
      </button>
      {steps.length > 0 && (
        <ol className="agent-chain">
          {steps.map((step) => (
            <li className="agent-step" key={step.query}>
              <strong>Query {step.query}</strong>
              <span>{step.thought}</span>
              {step.tool && (
                <ToolCall
                  tool={step.tool}
                  argumentsJson={step.argumentsJson}
                  result={step.result}
                />
              )}
              {step.answer && <p>{step.answer}</p>}
            </li>
          ))}
        </ol>
      )}
      {answer && (
        <p className="callout" role="status">
          {answer}
        </p>
      )}
      {suggestion && (
        <button
          className="agent-recommendation"
          onClick={() => {
            void browser.tabs.create({ url: suggestion.url }).catch(onError);
          }}
        >
          <span className="agent-recommendation-kicker">Suggested read</span>
          <strong>{suggestion.title}</strong>
          <small>
            {suggestion.estimatedMinutes
              ? `${suggestion.estimatedMinutes} min`
              : "Time unknown"}{" "}
            · {host(suggestion.url)}
          </small>
          <span className="agent-recommendation-action">
            Open page <Icon name="arrow" />
          </span>
        </button>
      )}
    </section>
  );
}

function FindPages({
  library,
  save,
  provider,
  onProvider,
  mcpEnabled,
  onError,
  onNotice,
}: {
  library: Library;
  save: Save;
  provider: InsightProvider;
  onProvider: (provider: InsightProvider) => void;
  mcpEnabled: boolean;
  onError: (failure: unknown) => void;
  onNotice: (text: string) => void;
}) {
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<AgentTraceStep[]>([]);
  const [answer, setAnswer] = useState("");
  const [prefab, setPrefab] = useState<unknown>(null);
  const [approval, setApproval] = useState<{
    tool: string;
    action: string;
    key: string;
  } | null>(null);
  const pendingWrite = useRef<((allowed: boolean) => void) | null>(null);
  const approvalCard = useRef<HTMLElement | null>(null);
  useEffect(() => {
    return () => {
      pendingWrite.current?.(false);
      pendingWrite.current = null;
    };
  }, []);
  useEffect(() => {
    if (!approval) return;
    approvalCard.current?.scrollIntoView({ block: "nearest" });
  }, [approval]);
  function decideWrite(allowed: boolean) {
    pendingWrite.current?.(allowed);
    pendingWrite.current = null;
    setApproval(null);
  }
  function waitForWriteApproval(pending: {
    tool: string;
    argumentsJson: string;
  }) {
    return new Promise<boolean>((resolve) => {
      pendingWrite.current = resolve;
      setApproval({
        tool: pending.tool,
        action: readWriteField(pending.argumentsJson, "action"),
        key: readWriteField(pending.argumentsJson, "key"),
      });
    });
  }
  async function findPages() {
    const typed = topic.trim();
    if (!typed) return;
    setBusy(true);
    setSteps([]);
    setAnswer("");
    setPrefab(null);
    setApproval(null);
    try {
      const stored = await browser.storage.session.get([
        "groqKey",
        "geminiKey",
      ]);
      const groqKey = typeof stored.groqKey === "string" ? stored.groqKey : "";
      const geminiKey =
        typeof stored.geminiKey === "string" ? stored.geminiKey : "";
      const selected = resolveProvider(provider, groqKey, geminiKey);
      const key = selected === "gemini" ? geminiKey : groqKey;
      if (selected !== "ollama" && !key)
        throw new Error(
          "Add a Groq or Gemini key in Settings for this browser session.",
        );
      if (
        !(await browser.permissions.contains({
          origins: [providerOrigin(selected)],
        }))
      )
        throw new Error(providerAccessError(selected));
      const mcpSettings = await browser.storage.local.get("mcpReadOnly");
      const researchMode: ResearchMode =
        mcpSettings.mcpReadOnly === true ? "readonly" : "write";
      await ensureMcpOrigin();
      const result = await runReadingAgent({
        provider: selected,
        key,
        question: findPagesQuestion(typed),
        library,
        mode: "find_pages",
        mcpEnabled: true,
        researchMode,
        onStep: setSteps,
        onPrefab: setPrefab,
        approveWrite:
          researchMode === "write" ? waitForWriteApproval : undefined,
      });
      setAnswer(result.answer);
      setSteps(result.steps);
    } catch (failure) {
      onError(panelAskError(failure));
    } finally {
      pendingWrite.current?.(false);
      pendingWrite.current = null;
      setApproval(null);
      setBusy(false);
    }
  }
  async function addRecommendation(page: PageRecommendation) {
    try {
      await save((data) => {
        addCapture(data, {
          url: page.url,
          title: page.title,
          sourceText: "",
        });
      });
      onNotice(
        "Link saved. Add source text or notes if the page could not be captured.",
      );
    } catch (failure) {
      onError(failure);
    }
  }
  const offer = findPagesOffer(steps, busy);
  const recommendations = offer.pages;
  return (
    <section className="agent-panel find-pages-panel" aria-label="Find pages">
      <div className="section-heading">
        <h2>Find pages</h2>
        <span className="pill">OPTIONAL AI</span>
      </div>
      <p className="field-help">
        Type a topic. Find pages searches the web, looks up Open Library, and
        recommends pages to read. Enable local MCP first.
      </p>
      <AgentModelSelect
        provider={provider}
        onProvider={onProvider}
        label="Find pages model"
      />
      <label className="source-select">
        Topic
        <input
          aria-label="Find pages topic"
          value={topic}
          maxLength={200}
          placeholder="retrieval-augmented generation"
          disabled={!mcpEnabled || busy}
          onChange={(event) => setTopic(event.target.value)}
        />
      </label>
      <button
        className="primary"
        disabled={busy || !mcpEnabled || !topic.trim()}
        onClick={() => void findPages()}
      >
        {busy ? "Working…" : "Find pages"}
      </button>
      {approval && (
        <section
          ref={approvalCard}
          className="settings-card agent-approval"
          aria-label="Research write approval"
        >
          <h2>Approve research write</h2>
          <p>Tool: {approval.tool}</p>
          <p>Action: {approval.action || "unknown"}</p>
          <p>Key: {approval.key || "none"}</p>
          <button
            type="button"
            className="primary"
            onClick={() => decideWrite(true)}
          >
            Approve
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => decideWrite(false)}
          >
            Refuse
          </button>
        </section>
      )}
      {steps.length > 0 && (
        <ol className="agent-chain">
          {steps.map((step) => (
            <li className="agent-step" key={step.query}>
              <strong>Query {step.query}</strong>
              <span>{step.thought}</span>
              {step.tool && (
                <ToolCall
                  tool={step.tool}
                  argumentsJson={step.argumentsJson}
                  result={step.result}
                />
              )}
              {step.answer && <p>{step.answer}</p>}
            </li>
          ))}
        </ol>
      )}
      {answer && (
        <p className="callout" role="status">
          {answer}
        </p>
      )}
      {offer.fewerThanThree ? (
        <p className="field-help">Fewer than three pages were found.</p>
      ) : null}
      {recommendations.map((page) => (
        <article className="find-pages-card" key={page.url}>
          <strong>{page.title}</strong>
          <small>{host(page.url)}</small>
          <p>{page.reason}</p>
          <button
            type="button"
            className="secondary"
            onClick={() => void addRecommendation(page)}
          >
            Add to library
          </button>
        </article>
      ))}
      {prefab != null && <PrefabHost prefab={prefab} />}
    </section>
  );
}

function findPagesQuestion(topic: string) {
  return `Find three pages to read about ${topic}. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.`;
}

function ToolCall({
  tool,
  argumentsJson,
  result,
}: {
  tool: string;
  argumentsJson: string | null;
  result: string | null;
}) {
  const call = describeToolCall(tool, argumentsJson);
  return (
    <div className="agent-tool">
      <div className="agent-tool-call">
        <span className="agent-tool-button">{call.label}</span>
        {call.details.map((detail) => (
          <span className="agent-tool-chip" key={detail}>
            {detail}
          </span>
        ))}
      </div>
      {result && (
        <p className="agent-tool-result">{describeToolResult(tool, result)}</p>
      )}
    </div>
  );
}

function FollowupList({
  library,
  save,
  itemId,
  open,
  onError,
}: {
  library: Library;
  save: Save;
  itemId?: string;
  open?: (id: string) => void;
  onError: (failure: unknown) => void;
}) {
  const entries = library.followups
    .filter(
      (entry) =>
        !entry.completedAt &&
        (!itemId || entry.itemId === itemId) &&
        library.items.some(
          (item) => item.id === entry.itemId && item.status !== "archived",
        ),
    )
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  if (!entries.length) return null;
  return (
    <section className="next-steps">
      {!itemId && (
        <div className="section-heading">
          <h2>Your next steps</h2>
          <span>{entries.length} open</span>
        </div>
      )}
      {entries.map((entry) => (
        <div className="followup-row" key={entry.id}>
          <button
            className="complete-button"
            aria-label={`Complete ${entry.title}`}
            onClick={() =>
              void save((data) => {
                const record = data.followups.find(
                  (followup) => followup.id === entry.id,
                );
                if (record) record.completedAt = new Date().toISOString();
              }).catch(onError)
            }
          >
            <Icon name="check" />
          </button>
          <button
            className="followup-body"
            disabled={!open}
            onClick={() => open?.(entry.itemId)}
          >
            <strong>{entry.title}</strong>
            <small>
              {entry.type === "reread"
                ? "Re-read"
                : entry.type === "progress"
                  ? "Progress check"
                  : "Action"}{" "}
              ·{" "}
              {new Date(entry.dueAt).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </small>
          </button>
          <button
            className="snooze-button"
            aria-label={`Snooze ${entry.title} one day`}
            onClick={() =>
              void save((data) => {
                const record = data.followups.find(
                  (followup) => followup.id === entry.id,
                );
                if (record)
                  record.dueAt = new Date(
                    Date.parse(record.dueAt) + 86_400_000,
                  ).toISOString();
              }).catch(onError)
            }
          >
            +1d
          </button>
        </div>
      ))}
    </section>
  );
}

function Settings({
  library,
  save,
  onError,
  onNotice,
}: {
  library: Library;
  save: Save;
  onError: (failure: unknown) => void;
  onNotice: (text: string) => void;
}) {
  const [key, setKey] = useState("");
  const [geminiKey, setGeminiKey] = useState("");
  const [configured, setConfigured] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [ollamaEnabled, setOllamaEnabled] = useState(false);
  const [mcpEnabled, setMcpEnabled] = useState(false);
  const [mcpReadOnly, setMcpReadOnly] = useState(false);
  const [notification, setNotification] = useState("");
  const [backup, setBackup] = useState<Library | null>(null);
  const [lastExport, setLastExport] = useState("");
  useEffect(() => {
    void browser.storage.session.get(["groqKey", "geminiKey"]).then((value) => {
      setConfigured(typeof value.groqKey === "string" && !!value.groqKey);
      setGeminiConfigured(
        typeof value.geminiKey === "string" && !!value.geminiKey,
      );
    });
    void browser.permissions
      .contains({ origins: [OLLAMA_ORIGIN] })
      .then(setOllamaEnabled);
    void browser.storage.local
      .get(["mcpEnabled", "mcpReadOnly"])
      .then((value) => {
        setMcpEnabled(value.mcpEnabled === true);
        setMcpReadOnly(value.mcpReadOnly === true);
      });
    void browser.notifications.getPermissionLevel().then(setNotification);
    void browser.storage.local
      .get("lastExportAt")
      .then((value) =>
        setLastExport(
          typeof value.lastExportAt === "string" ? value.lastExportAt : "",
        ),
      );
  }, []);
  async function configure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (!key.trim()) throw new Error("Enter your own Groq API key.");
      const granted = await browser.permissions.request({
        origins: ["https://api.groq.com/*"],
      });
      if (!granted)
        throw new Error(
          "Groq access was not enabled. Local reading features still work.",
        );
      await browser.storage.session.setAccessLevel({
        accessLevel: "TRUSTED_CONTEXTS",
      });
      await browser.storage.session.set({ groqKey: key.trim() });
      setConfigured(true);
      setKey("");
      onNotice(
        "Groq is ready for requests you choose. The key lasts for this browser session.",
      );
    } catch (failure) {
      onError(failure);
    }
  }
  async function configureGemini(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (!geminiKey.trim()) throw new Error("Enter your own Gemini API key.");
      const granted = await browser.permissions.request({
        origins: ["https://generativelanguage.googleapis.com/*"],
      });
      if (!granted)
        throw new Error(
          "Gemini access was not enabled. Local reading features still work.",
        );
      await browser.storage.session.setAccessLevel({
        accessLevel: "TRUSTED_CONTEXTS",
      });
      await browser.storage.session.set({ geminiKey: geminiKey.trim() });
      setGeminiConfigured(true);
      setGeminiKey("");
      onNotice(
        "Gemini Flash is ready for requests you choose. The key lasts for this browser session.",
      );
    } catch (failure) {
      onError(failure);
    }
  }
  async function exportBackup() {
    try {
      const current = await loadLibrary();
      const timestamp = new Date().toISOString();
      const url = URL.createObjectURL(
        new Blob([encodeBackup(current)], {
          type: "application/json",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `readslot-backup-${timestamp.slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      await browser.storage.local.set({ lastExportAt: timestamp });
      setLastExport(timestamp);
      onNotice(
        "Backup export requested. Keep the downloaded file somewhere safe.",
      );
    } catch (failure) {
      onError(failure);
    }
  }
  return (
    <main>
      <div className="eyebrow">YOUR LIBRARY, YOUR CHOICES</div>
      <h1>
        Keep it simple<span className="brand-dot">.</span>
      </h1>
      <p className="intro">Local by default. AI when you ask.</p>
      <section className="settings-card">
        <h2>Optional Groq inference</h2>
        <span className={`pill ${configured ? "green" : ""}`}>
          {configured ? "Key active this session" : "Not configured"}
        </span>
        <p>
          Your reading list and history stay here. When you request AI, the
          chosen source text is sent to Groq. Nothing is sent just because you
          save or finish a page.
        </p>
        <form
          className="form-stack"
          onSubmit={(event) => void configure(event)}
        >
          <label>
            Your Groq API key
            <input
              type="password"
              autoComplete="off"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              placeholder="Paste your own API key"
              spellCheck={false}
              required
            />
          </label>
          <p className="field-help">
            Use your Free account. The key is held for this Chrome session,
            excluded from backups, and cleared on browser restart or extension
            reload.
          </p>
          <button type="submit" className="primary">
            Enable for this session
          </button>
        </form>
        {configured && (
          <button
            className="text-button danger"
            onClick={() =>
              void browser.storage.session
                .remove("groqKey")
                .then(() => {
                  setConfigured(false);
                  onNotice("Groq key removed.");
                })
                .catch(onError)
            }
          >
            Remove session key
          </button>
        )}
      </section>
      <section className="settings-card">
        <h2>Optional Gemini Flash inference</h2>
        <span className={`pill ${geminiConfigured ? "green" : ""}`}>
          {geminiConfigured ? "Key active this session" : "Not configured"}
        </span>
        <p>
          Gemini Flash is the second free model for streamed JSON drafts. The
          chosen source text is sent only when you request AI.
        </p>
        <form
          className="form-stack"
          onSubmit={(event) => void configureGemini(event)}
        >
          <label>
            Your Gemini API key
            <input
              type="password"
              autoComplete="off"
              value={geminiKey}
              onChange={(event) => setGeminiKey(event.target.value)}
              placeholder="Paste your own API key"
              spellCheck={false}
              required
            />
          </label>
          <p className="field-help">
            Use a Free-tier Google AI Studio key. It stays in this Chrome
            session, is excluded from backups, and is cleared on restart or
            reload.
          </p>
          <button type="submit" className="primary">
            Enable Gemini for this session
          </button>
        </form>
        {geminiConfigured && (
          <button
            className="text-button danger"
            onClick={() =>
              void browser.storage.session
                .remove("geminiKey")
                .then(() => {
                  setGeminiConfigured(false);
                  onNotice("Gemini key removed.");
                })
                .catch(onError)
            }
          >
            Remove Gemini session key
          </button>
        )}
      </section>
      <section className="settings-card">
        <h2>Optional local Ollama</h2>
        <span className={`pill ${ollamaEnabled ? "green" : ""}`}>
          {ollamaEnabled ? "Local access enabled" : "Not configured"}
        </span>
        <p>
          Ollama runs llama3.2 on this computer. No API key is stored. The
          chosen source text stays on this machine when you request AI.
        </p>
        <p className="field-help">
          Start Ollama first, and allow this extension with
          OLLAMA_ORIGINS=chrome-extension://*. ReadSlot calls
          http://127.0.0.1:11434 only after you enable access and choose a
          request.
        </p>
        <button
          type="button"
          className="primary"
          onClick={() =>
            void browser.permissions
              .request({ origins: [OLLAMA_ORIGIN] })
              .then((granted) => {
                if (!granted)
                  throw new Error(
                    "Local Ollama access was not enabled. Local reading features still work.",
                  );
                setOllamaEnabled(true);
                onNotice(
                  "Local Ollama is ready for requests you choose. Start Ollama before asking.",
                );
              })
              .catch(onError)
          }
        >
          Enable local Ollama
        </button>
      </section>
      <section className="settings-card">
        <h2>Optional local MCP</h2>
        <span className={`pill ${mcpEnabled ? "green" : ""}`}>
          {mcpEnabled ? "Local MCP enabled" : "Not configured"}
        </span>
        <p>
          The local Python MCP server can search the web, fetch a public page,
          look up Open Library, keep a research notebook, and show a dashboard.
          Chrome keeps the reading library and session keys.
        </p>
        <p className="field-help">
          From the repository root, start the server with
          mcp-server/.venv/bin/python -m readslot_mcp.server. ReadSlot calls
          http://127.0.0.1:8765 only after you enable access and ask a question.
        </p>
        {mcpEnabled ? (
          <button
            type="button"
            className="text-button danger"
            onClick={() =>
              void browser.storage.local
                .set({ mcpEnabled: false })
                .then(() => {
                  setMcpEnabled(false);
                  onNotice(
                    "Local MCP is off. Find pages stays disabled until you enable it again.",
                  );
                })
                .catch(onError)
            }
          >
            Disable local MCP
          </button>
        ) : (
          <button
            type="button"
            className="primary"
            onClick={() =>
              void browser.permissions
                .request({ origins: [MCP_ORIGIN] })
                .then(async (granted) => {
                  if (!granted)
                    throw new Error(
                      "Local MCP access was not enabled. Local reading features still work.",
                    );
                  await browser.storage.local.set({ mcpEnabled: true });
                  setMcpEnabled(true);
                  onNotice(
                    "Local MCP is ready for questions you choose. Start the Python server before asking.",
                  );
                })
                .catch(onError)
            }
          >
            Enable local MCP
          </button>
        )}
        <label className="check-label">
          <input
            type="checkbox"
            checked={mcpReadOnly}
            onChange={(event) => {
              const next = event.target.checked;
              setMcpReadOnly(next);
              void browser.storage.local
                .set({ mcpReadOnly: next })
                .catch(onError);
            }}
          />
          Read-only research
        </label>
        <p className="field-help">
          After Enable local MCP, research writes are allowed unless this switch
          is on. Writes still wait for Approve or Refuse.
        </p>
      </section>
      <section className="settings-card">
        <h2>A copy you can keep</h2>
        <p>
          Your library lives in this Chrome profile. Export a backup before
          removing the extension or clearing its stored data.
        </p>
        <button className="secondary" onClick={() => void exportBackup()}>
          <Icon name="download" />
          Export local backup
        </button>
        <p className="field-help">
          {lastExport
            ? `Last export requested: ${new Date(lastExport).toLocaleString()}`
            : "No backup exported yet."}
        </p>
        <label className="file-label">
          Restore or merge a backup
          <input
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size > MAX_BACKUP_BYTES) {
                onError(new Error("Choose a backup smaller than 20 MB."));
                return;
              }
              void file
                .text()
                .then((text) => setBackup(parseBackup(text)))
                .catch(onError);
              event.target.value = "";
            }}
          />
        </label>
        {backup && (
          <div className="import-preview">
            <h3>Import preview</h3>
            <p>
              {backup.items.length} pages · {backup.summaries.length} summary
              versions · {backup.followups.length} follow-ups
            </p>
            <p className="field-help">
              Identical records are skipped. Conflicting versions are kept as
              separate copies. Your current notes are preserved.
            </p>
            <button
              className="primary"
              onClick={() =>
                void save((current) =>
                  Object.assign(current, mergeBackup(current, backup)),
                )
                  .then(() => {
                    setBackup(null);
                    onNotice("Backup merged into your local library.");
                  })
                  .catch(onError)
              }
            >
              Merge backup
            </button>
            <button className="text-button" onClick={() => setBackup(null)}>
              Cancel
            </button>
          </div>
        )}
      </section>
      <section className="settings-card">
        <h2>Reminders</h2>
        <p>
          Chrome notification access:{" "}
          <strong>{notification || "Checking…"}</strong>.
        </p>
        <p className="field-help">
          Set reminder times on pages or follow-ups. Chrome needs to be running,
          and your OS must allow its notifications. Sleeping devices can deliver
          reminders late.
        </p>
        <h2 className="settings-subhead">Made for a little focus</h2>
        <p className="field-help">
          ReadSlot {browser.runtime.getManifest().version} ·{" "}
          {library.items.length} local pages
          <br />
          Make time for what matters.
        </p>
      </section>
    </main>
  );
}

function isInsightProvider(value: unknown): value is InsightProvider {
  return value === "groq" || value === "gemini" || value === "ollama";
}

function resolveProvider(
  provider: InsightProvider,
  groqKey: string,
  geminiKey: string,
): InsightProvider {
  if (provider === "ollama") return "ollama";
  if (provider === "gemini" && geminiKey) return "gemini";
  if (provider === "groq" && groqKey) return "groq";
  if (geminiKey) return "gemini";
  if (groqKey) return "groq";
  return provider;
}

function providerOrigin(provider: InsightProvider) {
  switch (provider) {
    case "gemini":
      return "https://generativelanguage.googleapis.com/*";
    case "ollama":
      return OLLAMA_ORIGIN;
    case "groq":
      return "https://api.groq.com/*";
    default: {
      const exhaustive: never = provider;
      throw new Error(`Unsupported provider: ${String(exhaustive)}`);
    }
  }
}

async function ensureMcpOrigin() {
  if (await browser.permissions.contains({ origins: [MCP_ORIGIN] })) return;
  const granted = await browser.permissions.request({
    origins: [MCP_ORIGIN],
  });
  if (!granted) throw new Error("Enable local MCP access in Settings first.");
}

function panelAskError(failure: unknown) {
  if (
    failure instanceof Error &&
    failure.message.includes("The local Python MCP server is not running")
  )
    return new Error(mcpUnavailableMessage());
  return failure;
}

function readWriteField(argumentsJson: string, field: "action" | "key") {
  try {
    const parsed: unknown = JSON.parse(argumentsJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return "";
    const value = (parsed as Record<string, unknown>)[field];
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

function providerAccessError(provider: InsightProvider) {
  switch (provider) {
    case "gemini":
      return "Enable Gemini access in Settings first.";
    case "ollama":
      return "Enable local Ollama access in Settings first.";
    case "groq":
      return "Enable Groq access in Settings first.";
    default: {
      const exhaustive: never = provider;
      throw new Error(`Unsupported provider: ${String(exhaustive)}`);
    }
  }
}
