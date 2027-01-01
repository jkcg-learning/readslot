# ReadSlot delivery

host: github
tracker: github-projects
organization: jkcg-learning
project: readslot
board_url: https://github.com/users/jkcg-learning/projects/7
consent: yes
connection: connected

The owner confirmed on 18 December 2026 that the agent may file issues, set
Todo / In Progress / Done on the ReadSlot Delivery board, and put `Refs #N` and
`Fixes #N` on pull requests. This file stores no token. `gh auth status`
succeeded for `jkcg-learning`.

Work starts after owner acceptance. Move a card to Done only after default-branch
CI is green. Production releases and legal review stay human-owned issues.

## Issue #17 — Refresh the ReadSlot bootstrap contract after Find pages

Decision: **Do now**. The owner asked to bootstrap this existing repository on
31 December 2026. Refresh the ignored local workspace README, the `AGENTS.md`
resume notes, and the stale delivery, release, and Cursor AI-eval facts after
Find pages landed. Do not choose a version, create a tag, or change the license.

## Issue #15 — Add Find pages: topic search, three recommendations, and Open Library

Decision: **Do now**. The owner approved the design in
`docs/superpowers/specs/2026-12-30-readslot-find-pages-design.md` on 30 December 2026.
Ask your library stays on saved pages and does not call MCP. Find pages is a
separate box that searches a topic, calls Open Library, recommends pages to
read, and lets the owner add a link-only item. Wikipedia as a summary chip is
replaced. Native messaging, paid search, and capturing article text from Add
to library stay deferred. Status: merged in PR #16; default-branch CI passed at
`7364183`; issue #15 is Done.

## Issue #14 — Connect a local Python MCP server to Ask your library

Decision: **Do now**. The owner approved the design in
`docs/superpowers/specs/2026-12-29-readslot-mcp-design.md` on 29 December 2026.
The implementation plan is
`docs/superpowers/plans/2026-12-29-readslot-mcp.md`.
The local Python MCP helper still owns web search, page fetch, a JSON research
notebook, and a Prefab dashboard. After the Find pages redesign, Ask your
library stays on saved pages. Find pages calls the helper for `search_web`,
`fetch_page`, `search_open_library`, `research_notes`, and
`show_research_dashboard`. Research writes need read-only refusal or owner
approval. Native messaging, backup of research notes, and paid search stay
deferred. Status: merged in PR #16; default-branch CI passed at `7364183`;
issue #14 is Done.

## Issue #12 — Add local Ollama to the model list

Decision: **Do now**. The owner asked to add local Ollama to the model list so
Ask your library and optional drafts can run on this computer when Groq or
Gemini is unavailable. Ollama needs no API key. It runs only after an explicit
UI action and local host permission. Other model names and remote Ollama hosts
stay deferred.

## Issue #11 — Show the agent recommendation as an open-page button

Decision: **Do now**. After Ask your library finishes, the owner wants the
recommended saved page as a real button. Clicking it opens that page's saved
HTTP(S) URL in a new tab. The URL comes from the local library record that
`choose_next_read` returned, not from the model text. The owner then asked to
recut the 60-second film so the live run shows that button, all three tool
calls, Query 3, and narration without long silent gaps. The owner then asked
the demo library to carry more topics, and for Query 3 and its purpose to
appear in the film.

## Issue #10 — Show reading-agent tool calls as readable UI chips

Decision: **Do now**. The owner asked for each tool call in Ask your library to
appear as a readable button-style chip, with the result in plain language,
instead of function-style text. The approved labels are **Pages**, **Next read**,
and **Total time**, and visible **shelf** wording becomes **library**.

## Issue #9 — Add a local reading agent with three tools

Decision: **Do now**. The owner asked to advance the third assignment on the
existing ReadSlot extension. The agent calls Groq or Gemini in a loop, shows
each tool call and result, and uses `list_saved_pages`, `choose_next_read`, and
`sum_reading_minutes`. Telegram, email, and stock monitoring stay deferred.

## Issue #5 — Stream validated JSON insights from two free models

Decision: **Do now**. Owner accepted Groq `openai/gpt-oss-20b` plus Gemini Flash
`gemini-3.8-flash`, streaming, schema validation with one retry, a two-model
baseline table, and a short demo video. The owner will upload YouTube and share
the link.

Deferred: accounts, sync, paid models. Local Ollama is now in scope as issue #12.

## Local ReadSlot MVP delivery

Decision: **Do now**. Owner accepted the local desktop scope, Fast Mode, and
incremental commits/pushes. Repository: private `jkcg-learning/readslot`.

Status: MVP merged through PR #2; default-branch CI passed at `efd0f6c` and
issue #1 is complete. The owner-reported first-save permission fix is tracked
in issue #3; it has a separate review branch and delivery card.

## Accepted scope

Chrome side panel; explicit page capture; deadline/time-led next reading choice;
local notes; optional Groq on request; approve/edit/reject summary history;
re-read/action/progress follow-ups; Chrome reminders; JSON backup export/import.
Produce a 60-second Remotion demo with actual product footage, owner-clone local
Phonon narration, captions, and a clearly labeled illustrative summary draft.

Deferred: phone/tablet, accounts, hosted backend, cloud database, and sync.
No paid service is authorized. No live Groq result is inferred from fixtures.

## Verification

- Application: lint, strict typecheck, 25 deterministic tests, production build,
  and one real-browser first-save/site-switch/read/follow-up/offline-restart
  journey pass locally. Native consent is simulated through Chrome's manager;
  actual site permissions and extraction use Chrome's APIs.
- Video source: lint/typecheck and 60-second composition listing pass. Four
  actual UI recordings and seven locally generated narration clips are available.
- Final packaged MP4: 60 seconds, 1,800 frames, 1920 × 1080, H.264/yuv420p,
  AAC/48 kHz stereo. Sampled frames and local speech transcript inspected;
  measured speech loudness approximately -16.1 LUFS, true peak -1.34 dBTP.
- Extension ZIP, MP4, SRT, and poster are packaged with SHA-256 checksums.

The repository was created after initial local implementation at the owner's
request. Move the delivery card to Done only when final default-branch CI is green.

## First-save fix, issue #3

Decision: **Do now**. The owner's error report authorizes this repair. A side-panel
click does not grant `activeTab`; the previous test pre-granted a host and missed
the first-save failure. Track the active page through tab metadata, request only
its site's content access within Save's user gesture, and reject navigation races
or denied permission. Remove the dependency on `activeTab`. Ship 0.1.1 and update
the owner's existing unpacked folder in place, preserving local data. The demo
and deferred scope stay as delivered.
