import { createServer } from "node:http";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { addCapture, emptyLibrary } from "../src/domain/library.ts";

process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(".cache/ms-playwright");
const { chromium } = await import("@playwright/test");
const root = resolve(
  ".local",
  `capture-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
);
const output = resolve("marketing/video/public");
const only = process.argv[2];
await mkdir(output, { recursive: true });
await mkdir(root, { recursive: true });
const html = await readFile("tests/fixtures/article.html");
const server = createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html" });
  response.end(html);
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;
const extension = join(root, "extension");
await cp(resolve(".output/chrome-mv3"), extension, { recursive: true });
const manifest = JSON.parse(
  await readFile(join(extension, "manifest.json"), "utf8"),
);
// Grant only the owned local demo article origin in this isolated recording profile.
manifest.host_permissions = ["http://127.0.0.1/*"];
await writeFile(join(extension, "manifest.json"), JSON.stringify(manifest));
const context = await chromium.launchPersistentContext(join(root, "profile"), {
  channel: "chromium",
  headless: true,
  viewport: { width: 840, height: 1080 },
  recordVideo: { dir: join(root, "raw"), size: { width: 840, height: 1080 } },
  args: [
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`,
  ],
});
const worker =
  context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
const panelUrl = `chrome-extension://${new URL(worker.url()).host}/sidepanel.html`;
const now = new Date().toISOString();
const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
const library = emptyLibrary();
addCapture(
  library,
  {
    url: "https://example.com/architecture-notes",
    title: "The architecture decisions worth writing down",
    sourceText: "A deliberately longer reading item in the demo queue.",
  },
  now,
);
Object.assign(library.items[0], {
  estimatedMinutes: 25,
  dueAt: now,
  topics: ["Engineering"],
});
addCapture(
  library,
  {
    url: "https://example.com/design-notes",
    title: "A calmer approach to digital tools",
    sourceText:
      "Synthetic notes for a deliberately bounded personal reading queue.",
  },
  now,
);
Object.assign(library.items[1], {
  estimatedMinutes: 12,
  dueAt: tomorrow,
  topics: ["Design"],
});

async function seed(page, data) {
  await page.evaluate(
    (snapshot) =>
      new Promise((resolvePromise, reject) => {
        const request = indexedDB.open("readslot-local", 1);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("library", "readwrite");
          tx.objectStore("library").put(snapshot, "current");
          tx.oncomplete = () => {
            db.close();
            resolvePromise();
          };
          tx.onerror = () => reject(new Error("Could not seed demo"));
        };
      }),
    data,
  );
  await page.reload();
  await page.addStyleTag({ content: "body { zoom: 2; }" });
}
async function record(name, seconds, data, actions) {
  if (only && name !== only) return;
  const start = Date.now();
  const page = await context.newPage();
  await page.goto(panelUrl);
  await page.getByRole("heading", { name: /A little time/ }).waitFor();
  await seed(page, data);
  await page.waitForTimeout(700);
  await actions(page);
  await page.screenshot({ path: join(output, `${name}.png`) });
  await page.waitForTimeout(
    Math.max(1000, (seconds + 2) * 1000 - (Date.now() - start)),
  );
  const video = page.video();
  await page.close();
  await video.saveAs(join(output, `${name}.webm`));
  console.log(`Recorded ${name}`, { seconds: (Date.now() - start) / 1000 });
}
async function openItem(page, finished = false) {
  await page.getByRole("button", { name: /Library/ }).click();
  if (finished)
    await page.getByLabel("Filter by reading status").selectOption("read");
  await page
    .getByRole("button", { name: /Make room for deep reading/ })
    .click();
}
try {
  await record("capture-save", 10, library, async (page) => {
    const source = await context.newPage();
    await source.goto(`${origin}/article`);
    await source.bringToFront();
    await page
      .getByRole("button", { name: /Save this page/ })
      .evaluate((button) => button.click());
    await page
      .getByRole("heading", { name: "Make room for deep reading", exact: true })
      .waitFor();
    await page.bringToFront();
    await page.waitForTimeout(1300);
    await page.getByText("Reading details", { exact: false }).first().click();
    await page.getByLabel("Estimated minutes").fill("8");
    await page.getByLabel("Topics, comma separated").fill("Focus, Learning");
    const date = new Date(tomorrow);
    const input = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    await page.getByLabel("Read by", { exact: true }).fill(input);
    await page
      .getByRole("button", { name: "Save reading details", exact: true })
      .click();
    await source.close();
  });
  const base = structuredClone(library);
  const itemId = addCapture(
    base,
    {
      url: `${origin}/article`,
      title: "Make room for deep reading",
      sourceText:
        "Choose a page with a purpose. Give it protected reading time. Keep one insight and one next action.",
    },
    now,
  );
  Object.assign(base.items[2], {
    estimatedMinutes: 8,
    dueAt: tomorrow,
    topics: ["Focus", "Learning"],
  });
  await record("capture-now", 10, base, async (page) => {
    await page.evaluate(() => window.scrollTo(0, 230));
    await page.waitForTimeout(2000);
    await page.getByRole("button", { name: "10 min", exact: true }).click();
    await page.locator(".next-card").scrollIntoViewIfNeeded();
    await page.waitForTimeout(2000);
    await page.locator(".urgent-callout").scrollIntoViewIfNeeded();
  });
  const review = structuredClone(base);
  review.summaries.push({
    id: crypto.randomUUID(),
    itemId,
    originalText:
      "A useful reading habit starts with one chosen page, a small time window, and a note that connects the idea to your own work.",
    text: "A useful reading habit starts with one chosen page, a small time window, and a note that connects the idea to your own work.",
    status: "draft",
    sourceKind: "article",
    suggestedTopics: ["Focus"],
    suggestedActions: ["Protect ten minutes for one useful article."],
    model: "illustrative-demo-fixture",
    createdAt: now,
    reviewedAt: null,
  });
  await record("capture-review", 12, review, async (page) => {
    await openItem(page);
    await page
      .getByLabel("Your notes")
      .fill(
        "Protect ten minutes. Keep one insight. Close the loop with one action.",
      );
    await page
      .getByRole("button", { name: "Mark as read", exact: true })
      .click();
    await page.getByLabel("Summary draft").scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await page
      .getByLabel("Summary draft")
      .fill(
        "Choose one page, protect a small reading slot, and keep one insight that connects to my own work.",
      );
    await page
      .getByRole("button", { name: "Approve edited", exact: true })
      .click();
    await page
      .getByText("Approved summary", { exact: true })
      .scrollIntoViewIfNeeded();
  });
  const completed = structuredClone(base);
  completed.items[2].status = "read";
  completed.items[2].readAt = now;
  await record("capture-followup", 11, completed, async (page) => {
    await openItem(page, true);
    await page
      .getByLabel("Follow-up title")
      .fill("Try a ten-minute reading slot tomorrow");
    await page.locator('select[name="type"]').selectOption("progress");
    const date = new Date(tomorrow);
    const input = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    await page.getByLabel("When", { exact: true }).fill(input);
    await page
      .getByRole("button", { name: "Add follow-up", exact: true })
      .click();
    await page
      .getByText("Try a ten-minute reading slot tomorrow", { exact: true })
      .scrollIntoViewIfNeeded();
  });
  await writeFile(
    join(root, "provenance.json"),
    JSON.stringify(
      {
        fixture: "tests/fixtures/article.html",
        source: "original synthetic article and local demo records",
        capture:
          "real unpacked extension in isolated Chromium profile; same UI as the side panel, recorded in a tab",
        permission:
          "owned loopback article origin granted in recording copy only",
        summary:
          "manually authored illustrative draft; no live Groq result claimed",
        browser: await context.browser().version(),
      },
      null,
      2,
    ),
  );
} finally {
  await context.close();
  await new Promise((done) => server.close(done));
}
