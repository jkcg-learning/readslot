import { createServer } from "node:http";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { addCapture, emptyLibrary } from "../src/domain/library.ts";

process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(".cache/ms-playwright");
const key = process.env.GROQ_API_KEY?.trim();
if (!key)
  throw new Error("GROQ_API_KEY is required for the live agent capture.");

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
  `live-agent-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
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
addCapture(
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
});

const context = await chromium.launchPersistentContext(join(root, "profile"), {
  channel: "chromium",
  headless: true,
  viewport: { width: 840, height: 1080 },
  recordVideo: {
    dir: join(root, "raw"),
    size: { width: 840, height: 1080 },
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
  await page.locator(".agent-panel").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2800);
  await page.screenshot({ path: join(images, "agent.png") });
  await page
    .getByRole("button", { name: "Ask the reading agent", exact: true })
    .click();
  const firstStep = page.locator(".agent-step").first();
  const alert = page.getByRole("alert");
  const started = await Promise.race([
    firstStep.waitFor({ timeout: 90_000 }).then(() => "step"),
    alert.waitFor({ timeout: 90_000 }).then(() => "alert"),
  ]);
  if (started === "alert")
    throw new Error(
      (await alert.innerText()) || "The live agent request failed.",
    );
  await firstStep.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2200);
  await page.screenshot({ path: join(images, "agent-step.png") });
  const deadline = Date.now() + 90_000;
  let seen = 1;
  while (Date.now() < deadline) {
    if (await alert.count())
      throw new Error(
        (await alert.innerText()) || "The live agent request failed.",
      );
    const count = await page.locator(".agent-step").count();
    if (count > seen) {
      seen = count;
      await page
        .locator(".agent-step")
        .nth(count - 1)
        .scrollIntoViewIfNeeded();
      await page.waitForTimeout(2200);
    }
    if (await page.locator(".callout").count()) break;
    await page.waitForTimeout(200);
  }
  await page.locator(".callout").waitFor({ timeout: 5_000 });
  await page.locator(".agent-chain").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1800);
  await page.locator(".callout").scrollIntoViewIfNeeded();
  await page.waitForTimeout(4200);
  await page.screenshot({ path: join(images, "agent-answer.png") });
  const chain = (await page.locator(".agent-chain").innerText()) ?? "";
  if (!chain.includes("Tool "))
    throw new Error("The live agent run did not show a tool call.");
  const video = page.video();
  await page.close();
  await video.saveAs(join(footage, "live-agent.webm"));
  await writeFile(
    join(root, "provenance.json"),
    JSON.stringify(
      {
        fixture: "synthetic demo shelf",
        model: "openai/gpt-oss-20b",
        live: true,
        note: "Groq key was injected into session storage and is not visible in frames.",
      },
      null,
      2,
    ),
  );
  console.log("Captured live reading-agent run");
} finally {
  await context.close();
  await new Promise((done) => server.close(done));
}
