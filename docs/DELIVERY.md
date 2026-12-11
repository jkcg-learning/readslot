# Local ReadSlot MVP delivery

Decision: **Do now**. Owner accepted the local desktop scope, Fast Mode, and
incremental commits/pushes. Repository: private `jkcg-learning/readslot`.

Status: In Progress. The application gate passes locally; video export and
default-branch CI confirmation are in progress.

## Accepted scope

Chrome side panel; explicit page capture; deadline/time-led next reading choice;
local notes; optional Groq on request; approve/edit/reject summary history;
re-read/action/progress follow-ups; Chrome reminders; JSON backup export/import.
Produce a 60-second Remotion demo with actual product footage, owner-clone local
Phonon narration, captions, and a clearly labeled illustrative summary draft.

Deferred: phone/tablet, accounts, hosted backend, cloud database, and sync.
No paid service is authorized. No live Groq result is inferred from fixtures.

## Verification

- Application: lint, strict typecheck, 11 deterministic tests, production build,
  and one real-browser save/read/follow-up/offline-restart test pass locally.
- Video source: lint/typecheck and 60-second composition listing pass. Four
  actual UI recordings and seven locally generated narration clips are available.
- Final MP4 inspection and default-branch CI remain pending at this milestone.

The repository was created after initial local implementation at the owner's
request. Move the delivery card to Done only when final default-branch CI is green.
