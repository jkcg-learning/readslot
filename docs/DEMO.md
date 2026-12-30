# ReadSlot — 60-second YouTube demo brief

Status: Finished 60-second export, SRT captions, poster, and source are available.
Narration was rendered locally with ptts 0.8.5 and public Phonon 31m English
from the owner's voice embedding. The film recaps Session 3, then shows one live
local Ollama Find pages run. Sampled frames and metadata were checked on this
export. Listening before upload is still useful.

## Deliverable

A 60-second landscape video for YouTube at 1920 × 1080 and 30 fps. The first
scene recaps Ask your library from Session 3. The rest of the film types a topic
in Find pages, shows Search, Fetch page, Open Library, Notes, and Dashboard,
shows recommendation cards, Adds one page, shows Prefab in the side panel, and
shows the read-only write refusal.

Audience: the owner and viewers interested in managing their own reading backlog.
Message: ask the local library, find pages for a topic, keep each tool result
visible, and review research writes.
Closing line: Make time for what matters.

Narration uses the owner's Phonon clone, rendered locally with ptts 0.8.5 and
public Phonon 31m English. No clone upload or paid generation is used. The
actual script and scene timing are in marketing/video/scenes.json.

## Storyboard

| Time    | Picture and source                                                                           | On-screen copy                             | Narration                                                                                    |
| ------- | -------------------------------------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 0–8 s   | Session 3 live still of Ask your library                                                     | Ask your library. Session 3.               | Session 3 already asks the local library with Pages, Next read, and Total time.              |
| 8–16 s  | Live Ollama still of the typed topic                                                         | Type a topic. Find pages.                  | This run uses local Ollama. I type retrieval-augmented generation in Find pages.             |
| 16–28 s | Live stills of Search, Fetch page, Open Library, the approval card, then Notes and Dashboard | Five MCP chips. Each result stays visible. | Search, Fetch page, Open Library, Notes, and Dashboard follow. I approve the notebook write. |
| 28–38 s | Live recommendation cards, then Add                                                          | Three pages. Add one.                      | Three recommendation cards appear. I add one page to the library.                            |
| 38–48 s | Live Prefab dashboard with the next read                                                     | Prefab in the side panel.                  | Prefab paints queued pages, the next read, and the recommendations.                          |
| 48–54 s | Live read-only Notes refusal                                                                 | Read-only refuses the write.               | A second run in read-only mode refuses the write.                                            |
| 54–60 s | Closing scene                                                                                | Make time for what matters.                | Find pages, keep every tool result visible. ReadSlot.                                        |

Total: 60 seconds / 1,800 frames at 30 fps.

## Capture plan and claim checks

Use a clean Chrome profile with a seeded local queue of public Daily Dose of
Data Science pages. Start the local MCP helper, enable local MCP, and run Find
pages with local Ollama `llama3.2`. The first run allows writes and approves the
notebook create. Add one recommended page to the library. The second run turns
on read-only research and shows the write refusal. Prefab must appear in the
side panel and mix the next read with recommendations. Do not present a fixture
as live model output.

Live topic:

`retrieval-augmented generation`

Find pages instruction:

`Find three pages to read about retrieval-augmented generation. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.`

## Production and handoff checks

- Keep the Remotion package in local `marketing/video/`.
- Verify composition duration, representative stills, caption legibility, and
  the final hold.
- Inspect export duration, size, frame rate, video codec, and audio track.
- YouTube upload remains a separate action.
