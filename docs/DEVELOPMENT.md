# ReadSlot development

Work in this project folder. Node 22.18+ and npm are required. The installed
extension needs Chrome 116+ and no local helper process.

## Setup

```bash
npm ci
npm run build
PLAYWRIGHT_BROWSERS_PATH=.cache/ms-playwright npx playwright install chromium
```

Load `.output/chrome-mv3` as an unpacked extension. After a rebuild, reload the
same unpacked folder so the extension identity and local library stay intact.

## Checks

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm run check
```

The video package is separate:

```bash
npm run video:setup
npm --prefix marketing/video run check
```

## Optional provider keys

The extension reads no build-time key. Enter Groq or Gemini keys in Settings;
they stay in Chrome session storage. Local Ollama needs no key. Enable local
access in Settings, start Ollama with `llama3.2`, and allow the extension origin
with `OLLAMA_ORIGINS=chrome-extension://*`.

Live baseline only:

```bash
# .env.local is gitignored. Do not commit it or paste keys into docs.
set -a
source .env.local
set +a
npm run eval:baseline
```

`npm test` does not call live providers. Mocked tests are not live model results.

## Common failures

- Playwright cannot find Chromium: install with the project-local
  `PLAYWRIGHT_BROWSERS_PATH` above.
- Save fails on a new site: approve that site from the Save gesture, then retry.
- AI draft fails immediately: add the selected provider key in Settings for this
  browser session and grant that provider's host permission.
- Eval fails before any request: `.env.local` is missing `GROQ_API_KEY` or
  `GEMINI_API_KEY`.
