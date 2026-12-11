# ReadSlot 0.1 handoff

## Deliverables

- `artifacts/readslot-0.1.0-chrome.zip`: loadable unpacked Chrome package after extraction.
- `.output/chrome-mv3`: ready-to-load local extension directory.
- `artifacts/readslot-demo.mp4`: 60-second hybrid demo with the owner's local clone narration.
- `artifacts/readslot-demo.srt`: captions; `readslot-poster.png`: opening image.
- `artifacts/YOUTUBE.md`: upload copy and chapters. No upload has been performed.
- `artifacts/manifest.json` and `SHA256SUMS`: checked metadata and file hashes.

```text
entrypoints/           Chrome side panel and background worker
src/domain/            Validated local records, queue/review/backup rules
src/storage/           Transactional IndexedDB
src/browser/           Explicit capture and reminders
src/ai/                Optional bounded Groq requests
src/ui/                Now, Library, detail, and Settings
tests/                 Unit boundaries, real browser journey, synthetic article
marketing/video/       Independent Remotion source, narration/capture tools
artifacts/             Packaged outputs and upload copy
docs/                  Approved product, architecture, decisions, licensing
```

## Actual verification

| Check                                         | Result                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `npm run lint`                                | Passed ESLint, exported-symbol documentation, and Prettier                                                   |
| `npm run typecheck`                           | Passed strict TypeScript and WXT type generation                                                             |
| `npm test`                                    | 12 tests passed                                                                                              |
| `npm run build`                               | Chrome MV3 build passed; approximately 449 KB unpacked                                                       |
| `npm run test:e2e`                            | One isolated real-browser journey passed, including offline restart                                          |
| `npm run zip`                                 | Chrome package created; approximately 135 KB                                                                 |
| Dependency audit                              | Zero reported vulnerabilities after the lint-tool patch override                                             |
| Video `check` and `compositions`              | Passed; ReadSlotDemo is 1920 × 1080, 30 fps, 1,800 frames                                                    |
| Remotion still, transition draft, full render | Executed successfully                                                                                        |
| `npm run video:package`                       | Passed metadata assertions and packaged the files with hashes                                                |
| Final FFprobe                                 | Exactly 60 seconds; H.264, yuv420p, 30 fps, AAC/48 kHz stereo                                                |
| Audio measurement                             | Approximately -16.1 LUFS and -1.34 dBTP after two-pass normalization                                         |
| Visual inspection                             | Opening, reading/review stills, every-five-second contact sheet, final frame, and raw recording crop checked |
| Speech-content check                          | Local faster-whisper 1.2.1 / tiny.en recovered the narration; no video upload                                |
| Studio                                        | Actual ReadSlotDemo preview loaded and was inspected through an isolated browser                             |

Local tools: Node 26.13.1, npm 11.20.0, FFmpeg 7.1. WXT 0.21.5;
Remotion 4.0.549. Voice rendering used ptts 0.8.5 with public Phonon 31m English
and the owner-supplied `.safetensors` clone. The embedding and weights are not
committed. Captions follow generated phrase timing; the machine transcript is
not a word-perfect alignment or proof of voice identity.

GitHub's first default-branch run passed at commit `3948ef2`. Final PR/default
branch status is recorded on issue #1 and the private ReadSlot Delivery board;
the card is moved to Done only after final default-branch CI is green.

## Privacy, cost, and limits

The installed app needs no hosted service, account, Docker, or background local
server. It stores data in the current Chrome profile. The owner supplies a Groq
key only for requested AI; it lives in trusted session storage and never enters
exports. No paid service was enabled. Sign-in, sync, and mobile remain deferred.

The summary in the demo is a labeled manually authored fixture; the edit/approve
actions are real. Live Groq access was not tested because no runtime key was
supplied. OS notification delivery and the owner's normal Chrome profile need
the owner's installation/use; the test uses an isolated profile and a fixture
origin grant. All source/notes in the footage are synthetic.

Audio has been decoded, measured, and transcribed locally; a full human listening
review of voice likeness and pacing was not claimed. Listen before YouTube
publication. The final file and source are complete; no stand-in voice was used.

Local storage and import share a 20 MB bound to keep saved libraries restorable.
Writes beyond it fail atomically. Export before removing the extension/profile.
The one-snapshot store is a bounded shortcut; use measured latency to decide
when separate per-item stores are needed.

## Genesis coverage and next increments

Responsibilities were handled directly by the primary agent: product/design,
technology/layout/licensing, architecture/privacy, frontend, AI adapter, DX,
testing, documentation, and video. No delegated subagents were used. Backend,
native-mobile, cloud-platform, and production-deployment work was omitted for
the approved local scope.

Next: try a seven-day personal reading routine; verify the owner's live Groq
and OS notifications; tune reading estimates/next-up behavior from actual use.
Consider per-item storage only if measured write latency warrants it. Accounts,
cross-computer sync, and mobile remain separate future decisions.
