# ReadSlot — 60-second YouTube demo brief

Status: Finished 60-second export, SRT captions, poster, and source are available.
Narration was rendered locally with ptts 0.8.5 and public Phonon 31m English
from the owner's voice embedding. The film first recaps save, next read, and
approved summaries, then shows one live Groq reading-agent run. Sampled frames
and metadata were checked on this export. Listening before upload is still
useful.

## Deliverable

A 60-second landscape video for YouTube at 1920 × 1080 and 30 fps. The first
scene summarizes the earlier ReadSlot flow. The rest of the film shows the
local reading agent: a question, tool calls, tool results, and the final answer.

Audience: the owner and viewers interested in managing their own reading backlog.
Message: ask the local shelf, and keep each tool result visible.
Closing line: Make time for what matters.

Narration uses the owner's Phonon clone, rendered locally with ptts 0.8.5 and
public Phonon 31m English. No clone upload or paid generation is used. The
actual script and scene timing are in marketing/video/scenes.json.

## Storyboard

| Time    | Picture and source                             | On-screen copy                          | Narration                                                                                                |
| ------- | ---------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 0–10 s  | Earlier Now capture                            | Save. Choose. Then review.              | ReadSlot already saves a page, picks one next read, and asks Groq or Gemini for a summary you approve.   |
| 10–18 s | Live still of Ask the shelf                    | Ask the shelf. The model cannot see it. | Now Ask the shelf. The model cannot see this local library, so it has to use tools.                      |
| 18–30 s | Live Groq agent recording on a synthetic shelf | Each query. Each tool result.           | I ask for queued minutes and a ten-minute next read. Watch each tool call and result.                    |
| 30–52 s | Still of the finished chain and answer         | 33 minutes queued. One page fits ten.   | The tools add 33 queued minutes and choose Make room for deep reading. The shelf itself stays unchanged. |
| 52–60 s | Closing scene                                  | Make time for what matters.             | Ask the shelf. ReadSlot. Make time for what matters.                                                     |

Total: 60 seconds / 1,800 frames at 30 fps.

## Capture plan and claim checks

Use a clean Chrome profile with a small seeded local queue of nonprivate pages.
The agent scene is one real Groq request. The key stays out of the recording.
The chain on screen is the live tool loop: `sum_reading_minutes`, then
`choose_next_read`, then the final answer. Do not present a fixture as live
model output.

## Production and handoff checks

- Keep the Remotion package in local `marketing/video/`.
- Verify composition duration, representative stills, caption legibility, and
  the final hold.
- Inspect export duration, size, frame rate, video codec, and audio track.
- YouTube upload remains a separate action.
