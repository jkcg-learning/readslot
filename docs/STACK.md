# ReadSlot — Local shape and stack recommendation

Status: Local stack approved; Fast Mode requested on 11 December 2026.
Updated: 30 December 2026.

## Decision context

The owner approved the [product scope](PRODUCT.md), then narrowed it to desktop
Chrome and local storage. Account sign-in, cloud data storage, cross-computer
sync, and the phone/tablet companion are deferred. The owner explicitly retained
Groq for optional, user-requested AI. No paid service is approved.

## Recommended shape

One **Chrome Manifest V3 extension**, with a React side panel and a background
worker for browser events and reminders. Reading data stays in the current
Chrome profile. Save, queue, notes, and Ask your library need no helper
process. Optional Find pages research uses a local Python MCP helper the owner
starts on `127.0.0.1`. The installed product needs no hosted app server, database
process, Docker, hosted login page, or website. Node/npm are development tools
only. Python 3.12+ is required for the MCP helper and its contract tests.

## Recommended stack

| Concern       | Recommendation                                                                                                   | Why it fits ReadSlot                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Language      | TypeScript                                                                                                       | Typed UI, browser integration, and persisted records                                                                                 |
| Extension     | WXT with React, targeting Manifest V3                                                                            | Extension packaging, side panel, and background entrypoints                                                                          |
| Visual layer  | CSS with brand tokens and accessible React components                                                            | Readable narrow-panel layouts and a small dependency footprint                                                                       |
| Reading data  | IndexedDB behind a typed local repository                                                                        | Queue, source text, notes, topics, summary revisions, and follow-ups                                                                 |
| Settings      | Chrome storage local; do not use storage sync                                                                    | Local preferences and reminder delivery markers                                                                                      |
| AI credential | Owner-entered key in Chrome storage session, trusted contexts only                                               | No bundled secret or persistent on-disk key; re-enter after restart/reload                                                           |
| Optional AI   | Native fetch from the trusted extension UI to Groq, Gemini Flash, or local Ollama                                | No hosted proxy; Ollama is an optional local model the owner already runs                                                            |
| Local MCP     | Python FastMCP on `http://127.0.0.1:8765/mcp`, started with `mcp-server/.venv/bin/python -m readslot_mcp.server` | Find pages uses web search, page fetch, Open Library, a JSON notebook, and a Prefab dashboard. Ask your library stays on saved pages |
| AI response   | Streamed JSON from `openai/gpt-oss-20b`, `gemini-3.8-flash`, or `llama3.2`, schema validation, one retry         | Structured draft summaries, topics, and action suggestions                                                                           |
| Reminders     | Chrome alarms and opt-in notifications                                                                           | Browser-native scheduling with persisted reminder state                                                                              |
| Local backup  | Versioned JSON export and validated import                                                                       | A user-controlled copy of the library, excluding all secrets                                                                         |
| Demo          | Remotion rendered locally; FFmpeg for media checks                                                               | Short animated scenes, real Chrome footage, captions, and MP4                                                                        |
| Verification  | Vitest, pytest, and Playwright, including a real unpacked-extension journey                                      | Queue logic, storage persistence, AI and MCP boundaries, and browser behavior                                                        |

WXT documents extension and side-panel entrypoints in its
[entrypoint guide](https://wxt.dev/guide/essentials/entrypoints.html). Check
compatible dependency versions and lock them during scaffolding. Keep the
video toolchain separate from the installed extension bundle.

## Groq without a backend

This proposal is for the owner's private extension. The owner enters their own
Groq key at runtime; the key is never compiled into the extension or committed
to the repository. Hold it in Chrome storage session with access limited to
trusted extension contexts. Chrome clears session storage at browser restart,
extension reload, update, or disable, so the owner will re-enter it afterward.
[Chrome storage documentation](https://developer.chrome.com/docs/extensions/reference/api/storage)
describes the session lifetime and access controls.

Only an explicit AI action may send source text to Groq. Request optional host
permission for `https://api.groq.com/*` when configuring AI. Make requests from
the extension's trusted UI, never the source webpage. A source page cannot
request arbitrary URLs, access the key, or trigger generation through a message.
[Chrome's network-request guide](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)
documents extension-origin requests and their permission boundary.

Show which source is used and explain that the requested text leaves the computer
for inference. Local reading data and returned drafts remain in IndexedDB.
No AI request happens while saving a page, writing notes, or marking it read.
No background upload queue or automatic provider fallback is permitted. If the
panel closes during generation, handle cancellation/failure without corrupting
the saved item; do not promise completion while the UI is closed.

Groq currently documents the proposed model for
[strict structured output](https://console.groq.com/docs/structured-outputs)
and [free-plan limits](https://console.groq.com/docs/rate-limits). The model is
served through Groq and does not require an OpenAI API account. Keep it
configurable, check the owner's actual Free-plan access before live requests,
and test factual quality separately from JSON shape. Human approval stays
mandatory. Cap source/output size and expose a partial-source label when needed.

## Local persistence and recovery

- Commit item, note, and review changes in local transactions before showing
  Saved. Surface storage errors and preserve unsaved edits for recovery.
- Keep article text, summary versions, and decisions together through stable
  local IDs; adding future sync must not change the domain's review rules.
- Restore the queue and reminders after panel closure and browser restart.
  Reconcile missed reminders after sleep/startup without duplicate bursts.
- Validate backup version, size, record references, and field types before
  import. Preview the merge and retain conflicting notes or revisions.
- Never export the Groq key. Keep all storage local; Chrome storage sync and
  any automatic cloud backup are outside this release.

The installed extension is tied to its Chrome profile. A manual JSON backup is
the recovery path if the installation or profile data is removed. Local browser
storage is not an encrypted-vault claim. Offline reading covers saved text and
notes, not guaranteed reproduction of every original webpage.

## Permissions and content boundaries

Use the side panel, explicit active-page capture, local/session storage, alarms,
and notifications. Do not add identity or account permissions. Groq permission
is optional. Check page permission after site changes; an open panel does not
authorize reading every newly visited site. The precise manifest belongs in
the architecture review.

Render captured text and AI output as untrusted text, not executable page HTML.
Page instructions cannot approve summaries, create reminders, or change settings.
Exclude credentials, source text, and personal notes from diagnostic logs and
demo recordings. No analytics or telemetry service is proposed.

## Cost and tool requirements

The installed local app has no hosting or account subscription requirement.
Development and local video rendering use the existing machine. Optional Groq
uses the owner's account and its actual limits; remain on Free unless the owner
approves a paid service. A 429/quota error pauses AI without affecting local work.

Remotion currently offers a free license for the stated individual-use case
under its [published terms](https://www.remotion.dev/docs/license/pricing).
Gradium voice access/cost remains unknown until the owner supplies the clone or
usable audio. Do not submit a paid voice job without approval.

No cloud resources, hosted server, database service, OAuth application, or paid
plan has been created. Optional MCP uses a local Python helper on this
computer. Ollama and MCP both use localhost. Supabase, Cloudflare hosting, and
Google sign-in are deferred. No Docker setup is needed.

## Alternatives considered

| Alternative                                     | Decision for this release                                                                                                                          |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase accounts, Postgres, and Edge Functions | Defer with cloud storage and account sync; they are unnecessary for the local library.                                                             |
| Local Node proxy and a separate database        | Keep provider keys and the reading library in Chrome. Optional MCP is a separate Python helper for Find pages internet, notebook, and Prefab work. |
| On-device LLM                                   | The owner chose optional Groq; defer model downloads and machine-specific inference setup.                                                         |
| Chrome storage sync                             | Do not use it: the owner asked to keep data local.                                                                                                 |
| Hand-written extension bundling                 | Possible; WXT keeps extension entrypoint and packaging work smaller.                                                                               |
| Native desktop app or mobile companion          | Outside the current desktop-Chrome scope.                                                                                                          |

## Confirmed decisions

The owner approved this local stack and requested fast execution. They approved
a single-application layout with the extension at the root and separate demo
tooling under marketing/video/. The private All Rights Reserved choice uses the
Git author identity at the owner's instruction: Jyothish CHANDRASENAN,
jkcg.learning@gmail.com. Continue in Fast Mode without another Studio checkpoint.

The extension and separate video tooling are implemented. The application gate
passes lint, strict typecheck, 104 unit tests, build, and the real-browser offline
journey. Video source checks and composition listing pass. Phonon narration
was generated locally from the owner's Downloads clone. See DELIVERY.md for
the final media/CI status.
