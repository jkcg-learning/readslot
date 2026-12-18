import { createServer } from "node:http";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { addCapture, emptyLibrary } from "../src/domain/library.ts";

process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(".cache/ms-playwright");
const key = process.env.GROQ_API_KEY?.trim();
if (!key) throw new Error("GROQ_API_KEY is required for the live capture.");

const { chromium } = await import("@playwright/test");
const images = resolve("docs/images");
const footage = resolve("marketing/video/public");
await mkdir(images, { recursive: true });
await mkdir(footage, { recursive: true });

const html = await readFile("tests/fixtures/article.html");
const server = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html" });
  response.end(html);
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;
const root = resolve(
  ".local",
  `live-capture-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
);
const extension = join(root, "extension");
await mkdir(root, { recursive: true });
await cp(resolve(".output/chrome-mv3"), extension, { recursive: true });
const manifest = JSON.parse(
  await readFile(join(extension, "manifest.json"), "utf8"),
);
manifest.host_permissions = ["http://127.0.0.1/*", "https://api.groq.com/*"];
await writeFile(join(extension, "manifest.json"), JSON.stringify(manifest));

const now = new Date().toISOString();
const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
const library = emptyLibrary();
addCapture(
  library,
  {
    url: "https://example.com/architecture-notes",
    title: "The architecture decisions worth writing down",
    sourceText: "A longer engineering note kept in the demo queue.",
  },
  now,
);
Object.assign(library.items[0], {
  estimatedMinutes: 25,
  dueAt: now,
  topics: ["Engineering"],
});
const itemId = addCapture(
  library,
  {
    url: `${origin}/article`,
    title: "Make room for deep reading",
    sourceText:
      "People save more articles than they finish. A short protected reading slot, one chosen page, and one written note make follow-through more likely than an unbounded backlog.",
  },
  now,
);
Object.assign(library.items[1], {
  estimatedMinutes: 8,
  dueAt: tomorrow,
  topics: ["Focus", "Learning"],
  status: "read",
  readAt: now,
  notes: "Protect ten minutes. Keep one insight. Close with one action.",
});

const context = await chromium.launchPersistentContext(join(root, "profile"), {
  channel: "chromium",
  headless: true,
  viewport: { width: 480, height: 920 },
  deviceScaleFactor: 2,
  recordVideo: {
    dir: join(root, "raw"),
    size: { width: 480, height: 920 },
  },
  args: [
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
  ],
});

try {
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent("serviceworker"));
  const panelUrl = `chrome-extension://${new URL(worker.url()).host}/sidepanel.html`;
  const page = await context.newPage();
  await page.goto(panelUrl);
  await page.getByRole("heading", { name: /A little time/ }).waitFor();
  await page.evaluate(
    (snapshot) =>
      new Promise((done, fail) => {
        const request = indexedDB.open("readslot-local", 1);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("library", "readwrite");
          tx.objectStore("library").put(snapshot, "current");
          tx.oncomplete = () => {
            db.close();
            done();
          };
          tx.onerror = () => fail(new Error("Could not seed the demo library"));
        };
      }),
    library,
  );
  await page.evaluate(async (sessionKey) => {
    const browser = globalThis.chrome;
    await browser.storage.session.setAccessLevel({
      accessLevel: "TRUSTED_CONTEXTS",
    });
    await browser.storage.session.set({ groqKey: sessionKey });
    await browser.storage.local.set({ aiProvider: "groq" });
  }, key);
  await page.reload();
  await page.getByRole("heading", { name: /A little time/ }).waitFor();
  await page.getByRole("button", { name: "10 min", exact: true }).click();
  await page.locator(".next-card").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1800);
  await page.screenshot({ path: join(images, "now.png") });

  await page.getByRole("button", { name: /Library/ }).click();
  await page.waitForTimeout(1600);
  await page.screenshot({ path: join(images, "library.png") });

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page
    .getByRole("heading", { name: "Optional Groq inference" })
    .waitFor();
  await page.screenshot({ path: join(images, "settings.png") });

  await page
    .getByRole("button", { name: "ReadSlot home", exact: true })
    .click();
  await page.getByRole("button", { name: /Library/ }).click();
  await page.getByLabel("Filter by reading status").selectOption("read");
  await page
    .getByRole("button", { name: /Make room for deep reading/ })
    .click();
  await page.getByLabel("AI model").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(images, "model.png") });

  await page
    .getByRole("button", { name: "Draft summary", exact: true })
    .click();
  const stream = page.locator(".stream-preview");
  await stream.waitFor({ timeout: 20_000 });
  const deadline = Date.now() + 20_000;
  let sawTokens = false;
  while (Date.now() < deadline) {
    const text = (await stream.textContent()) ?? "";
    if (text.includes("{") || text.includes('"summary"')) {
      await stream.scrollIntoViewIfNeeded();
      await page.screenshot({ path: join(images, "streaming.png") });
      sawTokens = true;
      await page.waitForTimeout(900);
      break;
    }
    await page.waitForTimeout(30);
  }
  if (!sawTokens)
    await page.screenshot({ path: join(images, "streaming.png") });
  await page.getByLabel("Summary draft").waitFor({ timeout: 45_000 });
  await page.getByLabel("Summary draft").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: join(images, "review.png") });
  await page.getByRole("button", { name: /^Approve/ }).click();
  await page.getByText("Approved summary", { exact: true }).waitFor();
  await page.getByText("Approved summary").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: join(images, "approved.png") });

  const video = page.video();
  await page.close();
  await video.saveAs(join(footage, "live-stream.webm"));
  await writeFile(
    join(root, "provenance.json"),
    JSON.stringify(
      {
        fixture: "tests/fixtures/article.html",
        model: "openai/gpt-oss-20b",
        live: true,
        itemId,
        note: "Groq key was injected into session storage and is not visible in frames.",
      },
      null,
      2,
    ),
  );
  console.log("Captured live stream and README stills");
} finally {
  await context.close();
  await new Promise((done) => server.close(done));
}
