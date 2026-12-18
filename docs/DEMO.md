# ReadSlot — 60-second YouTube demo brief

Status: Finished 60-second export, SRT captions, poster, and source are available.
Narration was rendered locally with ptts 0.8.5 and public Phonon 31m English
from the owner's voice embedding. The review scene uses the live Groq recording.
Sampled frames, metadata, and loudness normalization were checked on this export.
A machine transcript of the new mix was not run; listening before upload is still
useful. A separate 14-second silent recording of the same Groq request remains at
`artifacts/readslot-live-stream.mp4`.

## Deliverable

A 60-second landscape video for YouTube, proposed at 1920 × 1080 and 30 fps,
combining a brief Remotion product introduction with real product screen capture
and a short closing scene. Supply the editable source, H.264 MP4, caption file,
asset provenance, and reproducible render instructions when production finishes.

Audience: the owner and viewers interested in managing their own reading backlog.
Message: choose one useful page, finish it, and retain the result.
Closing line: Make time for what matters.

Use the owner's existing Gradium/Phonon clone supplied from Downloads as
`jZ2r2mYbqNetlipY.ba7a5a45@300.safetensors`. It was rendered locally using ptts
0.8.5 and public Phonon 31m English. No clone upload or paid generation is used.
The actual script and scene timing are in marketing/video/scenes.json.

Assume English narration and captions unless the owner changes the language.
Use captions for every spoken point. Background music is optional and may be
omitted to prioritize speech clarity and avoid extra assets.

## Storyboard

| Time    | Picture and source                                                                                            | On-screen copy                         | Draft narration                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 0–6 s   | Remotion animation of a growing stack of generic reading cards; illustrative                                  | Saved for later. Still unread.         | I save useful pages every day. Finding time to read them is the hard part.                                             |
| 6–11 s  | Remotion brand reveal and clearly labeled illustrative panel preview                                          | ReadSlot · Make time for what matters. | ReadSlot helps me choose what to read next.                                                                            |
| 11–21 s | Real Chrome capture: open panel on demo article, save, confirm topic and deadline                             | Save. Give it a topic and a deadline.  | I save a page, confirm its topic, and set a deadline. The reading estimate stays editable.                             |
| 21–31 s | Real capture: enter 10 minutes; show a fitting Read next card and longer urgent item                          | Ten minutes? Here is the next read.    | When I have ten minutes, I get one clear suggestion, with a reason. Longer urgent reads stay visible.                  |
| 31–43 s | Live Groq capture: page summary request, streamed JSON, schema check, then approve                            | Keep the insight. You approve it.      | I ask Groq or Gemini for a summary of the page. The reply streams in, and nothing stays until I approve.               |
| 43–54 s | Real Chrome capture: schedule a re-read, show attached action items and the due list beside the original page | Keep the next step visible.            | I schedule a re-read, add an action item, or set a progress check. ReadSlot keeps each next step attached to the page. |
| 54–60 s | Remotion closing scene with book/time-slot brand symbol                                                       | ReadSlot · Make time for what matters. | One useful read at a time. ReadSlot. Make time for what matters.                                                       |

Total: 60 seconds / 1,800 frames at 30 fps. Proposed narration is about 130
words; actual timing must be checked against the supplied voice. Rewrite or
shorten narration before compressing readable product actions.

## Capture plan and claim checks

Use a clean Chrome profile with a small seeded local queue of nonprivate articles
and synthetic notes. No ReadSlot account is needed. Record the original page and
the actual Chrome extension on desktop. Phone/tablet support, account sign-in,
and cross-computer sync are deferred and must not appear as current features.
Use the owner's configured Groq Free account only for explicit generation; keep
the key masked and out of the recording. The data store is local, while the
requested AI inference sends the selected source text to Groq.

Use an article with known provenance or a project-owned fixture page for capture.
Record article/media sources and usage permissions. Do not show credentials,
the owner's real queue, inbox, private URLs, Groq key, or voice API secrets.

Show the actual summary source and approval action. Any shortened AI wait must
be visibly indicated as a time cut. Do not manufacture a working reminder or
save effect: capture the real result and verify it before keeping the claim.
The storyboard shows a follow-up being scheduled and listed inside the extension.
Do not imply a desktop notification was delivered unless it was actually captured.

## Production and handoff checks

- Build the video package only after the architecture and repository layout
  have been approved; keep its dependencies separate from the shipping product.
- Use the real product's final brand tokens, not a competing video-only design.
- Verify composition durations, representative stills, transitions, caption
  legibility, pointer visibility, side-panel framing, and the final hold.
- Listen to the finished narration and check captions against it. Check speech
  intelligibility and scene timing by watching the full export when tools permit.
- Inspect export duration, size, frame rate, video codec, and expected audio track.
- Return the MP4, captions, source package, asset inventory, and render commands.
  YouTube upload remains a separate action; this request is for an upload-ready file.
