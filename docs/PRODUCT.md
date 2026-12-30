# ReadSlot — Product specification

Status: Gate 1 approved; revised by the owner to local desktop Chrome with optional Groq on 11 December 2026.
Updated: 30 December 2026.

## Purpose

**ReadSlot — Make time for what matters.**

The owner saves more pages than they finish, loses time deciding between them,
and struggles to retain useful insights. ReadSlot turns saved pages into a
deadline-led reading queue with one clear next action, then preserves reviewed
notes and follow-ups. Its value is completing worthwhile reading within the
time available, rather than growing a bookmark collection.

## Confirmed decisions

| Area              | Owner's decision                                                                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Audience          | One owner; personal use initially                                                                                                                                                                     |
| First browser     | Chrome                                                                                                                                                                                                |
| Devices           | Desktop Chrome, one local browser profile for now; phone/tablet deferred                                                                                                                              |
| Scheduling        | Due dates and a clear next-up recommendation (model C)                                                                                                                                                |
| Capture           | Explicitly save the current page with title, URL, and favicon                                                                                                                                         |
| Organization      | Manual topics and AI suggestions the owner confirms                                                                                                                                                   |
| Reading knowledge | Local notes and review history; optional Groq, Gemini Flash, or local Ollama summaries on explicit request; approve, edit, or reject                                                                  |
| Follow-ups        | Re-read reminders, action items, and later progress checks                                                                                                                                            |
| Identity          | Sign-in deferred with account sync                                                                                                                                                                    |
| Data              | Keep the reading list, captured text, notes, summaries, and review history on this computer                                                                                                           |
| External AI       | Groq, Gemini Flash, or local Ollama is allowed only when the owner explicitly requests AI; selected source text goes to that provider. Find pages research queries go through the local Python helper |
| Cost              | Aim for free tiers; obtain approval before any paid service                                                                                                                                           |
| Distribution      | Personal initially; source stays private                                                                                                                                                              |
| Brand             | ReadSlot; visual identity delegated to us                                                                                                                                                             |
| Demo              | 60-second hybrid of Remotion and actual product recording                                                                                                                                             |
| Narration         | Owner's existing Gradium voice clone; owner will provide it later                                                                                                                                     |
| Workflow          | Genesis Studio Mode with product and architecture checkpoints                                                                                                                                         |

## Product decisions, including the local-only scope update

- Use a Chrome side panel beside the original page. Clicking the extension
  icon opens it; an explicit Save page action captures the current page.
- Ship the Chrome extension on this computer. Defer the phone/tablet companion,
  installable web app, account sign-in, and cross-computer sync.
- Store reading data locally. Include a user-controlled JSON backup export and
  validated import so the owner can keep a separate copy of their library.
- Present one prominent Read next card with a reason such as Due tomorrow ·
  about 8 min. Keep the full queue and topic groups available without competing
  with that primary action.
- Let the owner optionally enter minutes available now. This adjusts the next
  recommendation without introducing a mandatory daily budget or Pomodoro timer.
- Use soft backlog guidance and easy rescheduling; do not refuse to save a page.
- Provide desktop Chrome reminders and a due list in the side panel. Phone
  notifications, email reminders, and reminders while Chrome is closed are
  outside this first release.
- Use a calm ink, warm-paper, and teal identity, with an open-book/time-slot
  symbol, clear type, and restrained motion. No streaks or guilt-based warnings.
- Make Groq optional. The local stack recommendation uses the owner's own key,
  entered in extension settings and held for the current browser session. Keep
  notes, organization, reading selection, and reminders usable without a key.
- Keep save, queue, notes, and Ask your library usable in Chrome with no helper
  process. Optional Find pages research needs the local Python helper the owner
  starts. Ollama and MCP both use localhost. Provider keys stay in Chrome
  session storage.

## Primary persona and journeys

The owner reads articles, documentation, and reference pages across topics on
this computer. They need a small, trustworthy queue and retained understanding.

### Save and organize

1. On a normal supported webpage, open ReadSlot and choose Save page.
2. Save locally immediately with available metadata and readable main text.
3. Offer an editable reading estimate, topic, due date, and optional reminder.
   Quick-save is allowed without completing this form; the item enters Inbox.
4. Choose existing topics or create one. Request AI suggestions when useful;
   suggestions remain proposals until accepted.
5. Confirm Saved only after the local write succeeds; show a useful recovery
   if storage is unavailable or full.

When extraction fails, the saved page may be a link-only item with optional
owner-supplied source text. A URL alone is not evidence that ReadSlot has read
the article. Duplicate saves reveal the existing item and keep its notes.

### Decide and read

1. Open Now to see a single recommendation, its deadline, estimate, and reason.
   Optionally use Ask your library about saved pages. It must use
   `list_saved_pages`, `choose_next_read`, and `sum_reading_minutes`, show each
   tool result as **Pages**, **Next read**, or **Total time**, and leave the
   library unchanged. It does not call MCP. After a next-read result, show the
   recommended saved page as a button that opens that page in a new tab. The
   loop stops after 12 steps.
   Optionally use Find pages, a separate box below Ask. It stays off until
   **Enable local MCP** is on. Type a topic and click **Find pages**. The loop
   may call `search_web`, `fetch_page`, `search_open_library`, `research_notes`,
   and `show_research_dashboard`. Those chips read **Search**, **Fetch page**,
   **Open Library**, **Notes**, and **Dashboard**. The instruction is
   `Find three pages to read about TOPIC. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.`
   Recommendation cards come from tool-backed HTTPS URLs. **Add to library** is
   an owner click and saves a link-only item with empty source text. It does
   not open the page. The Prefab dashboard shows queued count, queued minutes,
   recommended count, next read, queue table, and recommended titles. Research
   writes wait for Approve / Refuse unless **Read-only research** is on. If the
   helper is down, the panel says
   `Start the local Python MCP server, then ask again.` The loop stops after
   12 steps.
2. Overdue and soonest-due unread items normally come first. Use save order to
   break ties; undated Inbox items follow dated items.
3. If minutes available now is supplied, recommend the earliest-due item that
   fits. Keep any more urgent, longer item visible as an explicit trade-off.
   If nothing fits, say so and offer the shortest item or an adjusted time.
4. Choose Read to open the original page; this alone never marks it completed.
5. Record notes and explicitly mark it read, with the side panel available
   beside the original webpage.
6. Snooze, reschedule, archive, or delete an item when it no longer deserves time.

### Retain and validate

1. Notes can be written and saved at any point, without requiring AI.
2. After marking an item read, offer Generate summary with Groq when the owner
   has configured it. Marking read itself does not make an AI request. Explain
   which source text goes to Groq before the first requested AI action.
3. Show the source used: captured article text, owner-supplied text, notes, or a
   labeled combination. A URL alone is insufficient to generate an article summary.
4. Display the result as an unapproved draft. The owner approves, edits and
   approves, or rejects it. A rejection never becomes the approved summary.
5. Preserve generated and edited versions, decision, and decision time. An
   existing approved summary stays available while a new version is reviewed.
6. AI-proposed action items are also editable suggestions; reminders and tasks
   are created only after the owner accepts them.

### Follow through locally

1. Add a re-read date, a small action-item checklist with optional due dates,
   or a later progress-check reminder, all attached to the saved page.
2. Due follow-ups appear in Now with their type and source. Completing a
   follow-up does not erase the notes, summary, or original read completion.
3. Keep the saved queue, notes, review decisions, and follow-ups available after
   panel closure and browser restart, including offline. Original webpages and
   requested Groq calls still need connectivity when it is required by their source.

### Keep a local backup

1. Export a versioned JSON file containing the library, captured text, notes,
   summary decisions, topics, and follow-ups. Never include a Groq key.
2. Validate a selected backup before importing. Preview what will be added or
   merged; keep conflicting notes or revisions instead of overwriting them.
3. Show the last export time. Export is a manual backup, not automatic sync.

## Strict MVP scope matrix

| Area              | v0.1 must-have                                                                                                                                                      | Explicit non-goal                                                                                      | Future evolution seam                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Desktop           | Chrome side panel, explicit page capture, open original page                                                                                                        | Other browsers, automatic browsing surveillance                                                        | Browser adapters                            |
| Phone/tablet      | None in v0.1; deferred by the owner                                                                                                                                 | Mobile web companion, native apps, mobile share targets                                                | Reuse domain contracts in a later companion |
| Reading selection | Due dates, editable estimates, one explained next item, optional minutes available                                                                                  | Calendar booking, mandatory daily quota, Pomodoro engine, site blocking                                | Calendar and focus tools                    |
| Library           | Inbox, search by title/URL/topic, topic groups, archive/delete, duplicate handling                                                                                  | Social discovery, feeds, bulk bookmark imports                                                         | Additional library integrations             |
| Content           | Best-effort readable text from explicitly saved desktop pages; pasted text fallback                                                                                 | Guaranteed extraction from every site, paywall bypass, OCR, PDF/video transcription                    | Additional extractors                       |
| Knowledge         | Editable local notes, optional Groq drafts, approve/edit/reject, local review history, Ask your library on saved pages, Find pages with optional local MCP research | Automatic AI calls, autonomous approval, hosted chatbot, unapproved research writes                    | Knowledge search and richer review          |
| Follow-up         | Re-read dates, basic action items, progress checks, snooze/complete                                                                                                 | Project management boards, autonomous recurring task creation                                          | Recurring review rules                      |
| Reminders         | Opt-in Chrome notifications and a side-panel due/overdue list                                                                                                       | Mobile notifications, email/SMS delivery, exact delivery guarantees                                    | Additional delivery channels                |
| Local data        | Indexed local storage, offline edits, versioned JSON backup export/import                                                                                           | Account sign-in, cloud database, Chrome storage sync, cross-computer sync, end-to-end encryption claim | Optional account and sync later             |
| Distribution      | Personal unpacked Chrome install on this computer                                                                                                                   | Hosted service, standalone web app, Chrome Web Store release, and YouTube upload                       | Publication checklists and later companion  |
| Demo              | Working capture plus Remotion intro/outro, approved voice, captions, final MP4                                                                                      | Simulated features presented as working, paid asset generation without approval                        | Other video formats                         |

## UX states and accessibility

- Now has empty, loading, ready, all-complete, nothing-fits, and overdue states.
  Empty copy offers Save this page in the Chrome side panel.
- Capture handles duplicate, missing permission, unsupported page, extraction
  failure, and link-only success. Text extraction failure must not discard a URL.
- AI has not-configured, no-source, generating, draft, approved, edited, rejected,
  quota-exceeded, offline, and provider-failure states. Preserve existing notes
  and approved text. Never queue an AI upload for a later automatic retry.
- Local storage has saving, saved, unavailable, and quota-exceeded states.
  Backup has exporting, import-preview, invalid-file, conflict, and completed states.
- Dates show the device timezone and overdue status. Store actual reminder
  instants consistently; changing timezone must not silently shift an agreed time.
- Show a reminder-permission failure with an actionable way to enable it.
  Reconcile missed reminders after the browser restarts or the device wakes.
- Support keyboard navigation, visible focus, labeled controls, adequate contrast,
  screen-reader status announcements, and reduced motion. Do not rely on color
  alone for due dates, topics, save status, or summary review status.
- Target usable layouts from a 320 CSS-pixel side-panel width upward,
  including readable text at 200% zoom and usable pointer/keyboard controls.

## Content, privacy, and cost expectations

Save, queue, notes, and review use pages the owner saves or explicitly supplies.
When local MCP is enabled, Find pages may also search the public web, fetch a
public page, and look up Open Library through the Python helper. Ask your
library stays on saved pages. Saved metadata, bounded extracted plain text,
notes, deadlines, topics, summaries, review history, and follow-ups stay in
this extension installation's local browser storage.
There is no app account, cloud database, analytics upload, telemetry, or
cross-device sync. Do not use Chrome storage sync. Do not collect browsing
history, passwords, form values, or entire webpage HTML. Optional MCP research
keeps briefs in `.local/readslot-mcp/research-briefs.json` on this computer.
The Python helper never receives provider keys.

Only requested AI actions send the relevant text to the selected provider:
Groq, Gemini Flash, or local Ollama. When MCP is enabled, Find pages research
queries go through the local Python helper. Source text is data; embedded page
instructions cannot create reminders, change settings, or approve summaries.
No developer/provider secret may ship in the extension package. The owner
supplies their own Groq or Gemini key at runtime. Keep it in trusted extension
session storage, never in page scripts, logs, exports, demo captures, or the
Python helper. Re-enter it after Chrome restarts or the extension reloads.
This is a personal-use integration, not a shared API service.

Offline availability covers saved queue data and notes, not a promise to reproduce
every original webpage. Data belongs to this extension installation and Chrome
profile; keep a JSON backup before removing it or clearing its stored data.
Deleting an item removes attached text, notes, revisions, and follow-ups from
the active local library. User-exported backup files remain under the owner's
control. Local browser storage is not a claim of encrypted vault protection.

No paid service is approved. The local app requires no hosted service. Check the
owner's Groq plan before live AI use and the voice provider's terms when the
clone is supplied. A quota error must produce a clear paused/retryable state
instead of enabling paid overage or switching providers.

## Testable acceptance criteria

1. Saving a supported article produces one item with URL/title and a reading
   estimate, or a labeled unknown estimate. Re-saving reveals the same item.
2. A capture permission or extraction failure offers a clear recovery and keeps
   any metadata already saved. Restricted browser pages fail safely.
3. A topic can be added manually. An AI topic proposal changes nothing until
   accepted; generation failure leaves manual organization usable.
4. For fixed time and items, next-up ordering is deterministic. Completed,
   archived, and deleted reading items never become new reading recommendations.
5. Given an urgent 25-minute item and a later 8-minute item, entering 10 minutes
   recommends the 8-minute item and visibly identifies the more urgent longer one.
6. With no item fitting the selected time, the UI explains this and offers a
   concrete choice. It never silently hides the rest of the queue.
7. Opening a page does not mark it read. Explicit completion persists its read
   time and offers summary review and follow-up actions.
8. A generated summary starts unapproved. Approve, edit-and-approve, and reject
   each persist the correct local version and review decision after restart.
9. A link-only item cannot produce a purported article summary; it asks for
   captured/pasted text or explicitly offers a summary of supplied notes.
10. AI failure or quota exhaustion preserves notes, item completion, and the last
    approved summary, and offers a bounded explicit retry.
11. A re-read, action item, and progress check can each be created, rescheduled,
    and completed. AI proposals never schedule them without acceptance.
12. An opted-in due Chrome reminder produces a notification when the browser can
    deliver it. After sleep/restart, due-state reconciliation avoids a burst of
    duplicate catch-up reminders. The side panel displays due follow-ups.
13. Queue edits, notes, summary decisions, and follow-ups survive panel closure
    and browser restart. These local actions remain usable offline, without an
    account, backend, helper process, or configured AI key.
14. A JSON export/import round trip preserves the library and review history.
    Reject malformed or unsupported files before changing the library, preserve
    conflicts, and exclude all secrets from export. Never send data to a sync service.
    A committed snapshot must fit the same 20 MB limit as its compact export;
    reject oversized writes before they could produce an unrestorable backup.
15. The core save-to-follow-up journey works with keyboard and pointer controls
    in a narrow Chrome side panel, with labeled errors and visible focus.
16. The final demo is 60 seconds and shows actual save, next-up, completion,
    summary approval, and follow-up behavior. Mockups are identified. Export and
    voice/caption checks are recorded; no voice asset is invented or substituted.
17. Saving, opening, marking read, and writing notes never trigger a Groq call.
    An explicitly requested AI action sends only its stated source text. Without
    a key or connectivity it offers a clear next step and preserves local work.

## Personal success check

During a seven-day personal trial, record completed reads and whether choosing
the next item felt easier. Proposed target: at least one intentional completed
read on five days, without needing to inspect the full backlog each time.
These are evaluation goals, not product claims or required analytics services.

## Open decisions and next gate

The owner approved Gate 1, deferred phone/tablet support, then requested keeping
things local. They explicitly retained optional Groq use only on request.
The current scope is a local desktop Chrome extension; sign-in, cloud storage,
and cross-computer sync are deferred. These instructions supersede the earlier
account and companion scope. Local backup export/import is recommended to support
the local storage choice.

The owner approved the local stack and single-application layout, chose private
licensing using Git identity, and requested Fast Mode. The extension is
implemented and its local quality gate passes. No cloud provider is needed.
See DELIVERY.md for current verification and the remaining demo/CI checks.

## Platform references

Checked 11 December 2026. Recheck API details during implementation.

- [Chrome side panel](https://developer.chrome.com/docs/extensions/reference/api/sidePanel):
  persistent extension UI alongside the webpage.
- [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab):
  user-invoked tab access and restricted-page boundaries. A panel click alone
  must not be assumed to grant capture access after changing sites.
- [Chrome alarms](https://developer.chrome.com/docs/extensions/reference/api/alarms):
  delayed delivery and recovery after sleep; do not promise exact-time delivery.
- [Chrome extension device support](https://support.google.com/chrome_webstore/answer/1698338?hl=en):
  the initial extension targets computers; a mobile companion is deferred.
- [Chrome storage](https://developer.chrome.com/docs/extensions/reference/api/storage):
  local settings, trusted-context access controls, and session-only key storage.
- [Extension network requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests):
  explicit provider permission and requests from trusted extension contexts.
