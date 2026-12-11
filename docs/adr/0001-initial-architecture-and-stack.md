# ADR 0001: Local Chrome extension

Status: Accepted by the owner on 11 December 2026.

## Context and decision

ReadSlot turns a reading backlog into deadline-led next actions, retained notes,
reviewed summaries, and follow-ups. The owner narrowed the initial release to
local desktop Chrome, explicitly retained optional Groq, and requested Fast Mode.

Use WXT, React, TypeScript, native IndexedDB, local/session Chrome storage, and
Chrome alarms/notifications. Ship one application at the repository root, with
independent video tooling at `marketing/video/`. The owner subsequently requested
incremental commits/pushes and authorized a new private `readslot` repository.
Give this project its own Git root to exclude the unrelated parent workspace;
application modules and video tooling share that one project repository.

Use All Rights Reserved for the private project. At the owner's instruction,
use configured Git identity: Jyothish CHANDRASENAN; jkcg.learning@gmail.com.
No public license grant or third-party contribution process is requested.

The owner supplies a Groq key at runtime, kept only in the browser session.
Generate on request and preserve every review decision locally. Export/import
is the local recovery path. No login, hosted API, cloud DB, or sync is included.

## Alternatives and consequences

Supabase/Google sign-in are deferred with cloud sync. A mobile companion,
standalone website, native desktop shell, on-device LLM, and local proxy process
are outside this release. WXT avoids custom extension build plumbing; IndexedDB
avoids a separately running database. The session-only key must be re-entered
after Chrome restarts. Data must be backed up manually to survive profile loss.

The YouTube artifact combines truthful browser footage with local Remotion
scenes. A supplied clone still requires narration generation and access; no
stand-in voice or simulated AI is presented as a completed live integration.
