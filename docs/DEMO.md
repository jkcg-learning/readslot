# ReadSlot — 60-second YouTube demo brief

Status: Finished 60-second export, SRT captions, poster, and source are available.
Narration was rendered locally with ptts 0.8.5 and public Phonon 31m English
from the owner's voice embedding. The film recaps the earlier ReadSlot flow,
then explains each live agent turn. Sampled frames and metadata were checked
on this export. Listening before upload is still useful.

## Deliverable

A 60-second landscape video for YouTube at 1920 × 1080 and 30 fps. The first
scene summarizes save, next read, and approved summaries. The rest of the film
explains Ask your library: why tools are required, Query 1 Pages, Query 2 Next
read, Query 3 Total time, and the Suggested read button that opens the page.

Audience: the owner and viewers interested in managing their own reading backlog.
Message: ask the local library, and keep each tool result visible.
Closing line: Make time for what matters.

Narration uses the owner's Phonon clone, rendered locally with ptts 0.8.5 and
public Phonon 31m English. No clone upload or paid generation is used. The
actual script and scene timing are in marketing/video/scenes.json.

## Storyboard

| Time    | Picture and source                                | On-screen copy                             | Narration                                                                                                                                                                      |
| ------- | ------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0–8 s   | Earlier Now capture                               | Save. Choose. Then review.                 | ReadSlot already saves a page, picks one next read, and asks Groq, Gemini, or local Ollama for a summary you approve.                                                          |
| 8–16 s  | Live still of Ask your library                    | Ask your library. The model cannot see it. | Ask your library. This run uses local Ollama. The model cannot see these saved pages, so each turn has to call a tool.                                                         |
| 16–27 s | Live Ollama still of Query 1                      | Query 1. Pages.                            | I ask for queued pages, queued minutes, and a ten-minute next read. Query one uses Pages. It lists seven pages with topics such as Chunking and Embeddings.                    |
| 27–38 s | Live Ollama still of Query 2                      | Query 2. Next read.                        | Query two carries that list and uses Next read with ten minutes. The tool picks RAG versus Graph RAG versus Agentic RAG.                                                       |
| 38–52 s | Live Ollama still of Query 3 and Suggested read   | Query 3. Total time.                       | Query three uses Total time. Its purpose is to add the queued minutes, and it returns 187 minutes across 7 pages. Then Suggested read opens the eight-minute page.             |
| 52–60 s | Closing scene                                     | Make time for what matters.                | Ask your library, keep every tool result visible, then open the suggested page. ReadSlot.                                                                                      |

Total: 60 seconds / 1,800 frames at 30 fps.

## Capture plan and claim checks

Use a clean Chrome profile with a seeded local queue of public Daily Dose of
Data Science pages. The agent scene is one real local Ollama `llama3.2` request.
The chain on screen is the live tool loop: **Pages**, then **Next read**, then
**Total time**, then the final answer and Suggested read. Do not present a
fixture as live model output.

## Production and handoff checks

- Keep the Remotion package in local `marketing/video/`.
- Verify composition duration, representative stills, caption legibility, and
  the final hold.
- Inspect export duration, size, frame rate, video codec, and audio track.
- YouTube upload remains a separate action.
