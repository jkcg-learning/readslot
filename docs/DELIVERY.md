# Local ReadSlot MVP delivery

Decision: **Do now**. Owner accepted the local desktop scope, Fast Mode, and
incremental commits/pushes. Repository: private `jkcg-learning/readslot`.

Status: Implementation and local verification complete; final pull request and
default-branch CI confirmation are tracked in issue #1 and the delivery board.

## Accepted scope

Chrome side panel; explicit page capture; deadline/time-led next reading choice;
local notes; optional Groq on request; approve/edit/reject summary history;
re-read/action/progress follow-ups; Chrome reminders; JSON backup export/import.
Produce a 60-second Remotion demo with actual product footage, owner-clone local
Phonon narration, captions, and a clearly labeled illustrative summary draft.

Deferred: phone/tablet, accounts, hosted backend, cloud database, and sync.
No paid service is authorized. No live Groq result is inferred from fixtures.

## Verification

- Application: lint, strict typecheck, 12 deterministic tests, production build,
  and one real-browser save/read/follow-up/offline-restart test pass locally.
- Video source: lint/typecheck and 60-second composition listing pass. Four
  actual UI recordings and seven locally generated narration clips are available.
- Final packaged MP4: 60 seconds, 1,800 frames, 1920 × 1080, H.264/yuv420p,
  AAC/48 kHz stereo. Sampled frames and local speech transcript inspected;
  measured speech loudness approximately -16.1 LUFS, true peak -1.34 dBTP.
- Extension ZIP, MP4, SRT, and poster are packaged with SHA-256 checksums.

The repository was created after initial local implementation at the owner's
request. Move the delivery card to Done only when final default-branch CI is green.
