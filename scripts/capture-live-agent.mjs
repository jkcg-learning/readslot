import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { addCapture, emptyLibrary } from "../src/domain/library.ts";

process.env.PLAYWRIGHT_BROWSERS_PATH ??= resolve(".cache/ms-playwright");
const provider =
  process.env.DEMO_PROVIDER === "gemini"
    ? "gemini"
    : process.env.DEMO_PROVIDER === "ollama"
      ? "ollama"
      : "groq";
const key =
  provider === "ollama"
    ? ""
    : provider === "gemini"
      ? process.env.GEMINI_API_KEY?.trim()
      : process.env.GROQ_API_KEY?.trim();
if (provider !== "ollama" && !key)
  throw new Error(
    provider === "gemini"
      ? "GEMINI_API_KEY is required for the live agent capture."
      : "GROQ_API_KEY is required for the live agent capture.",
  );

const { chromium } = await import("@playwright/test");
const images = resolve("docs/images");
const footage = resolve("marketing/video/public");
await mkdir(images, { recursive: true });
await mkdir(footage, { recursive: true });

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
manifest.host_permissions = [
  "http://127.0.0.1/*",
  "https://api.groq.com/*",
  "https://generativelanguage.googleapis.com/*",
];
await writeFile(join(extension, "manifest.json"), JSON.stringify(manifest));

const now = new Date().toISOString();
const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
const later = new Date(Date.now() + 2 * 86_400_000).toISOString();
const library = emptyLibrary();
const pages = [
  {
    url: "https://www.dailydoseofds.com/building-rag-systems-course-part-20-with-implementation/",
    title: "Why Retrieval Systems Rot",
    sourceText:
      "Daily Dose of Data Science part 20. Retrieval quality can fall after launch while latency and error dashboards stay green.",
    estimatedMinutes: 66,
    dueAt: now,
    topics: ["RAG", "Retrieval", "Evaluation", "Production"],
  },
  {
    url: "https://www.dailydoseofds.com/building-rag-systems-course-part-16-with-implementation/",
    title: "When the Model Decides What to Retrieve",
    sourceText:
      "Daily Dose of Data Science part 16. Agentic retrieval lets the model search, read, and decide whether to search again.",
    estimatedMinutes: 53,
    dueAt: tomorrow,
    topics: ["RAG", "Agents", "Tool use"],
  },
  {
    url: "https://www.dailydoseofds.com/p/build-agents-that-never-forget/",
    title: "Build Agents That Never Forget",
    sourceText:
      "Daily Dose of Data Science. Agent memory needs persistence, retrieval, and relationships, not only a longer context window.",
    estimatedMinutes: 18,
    dueAt: later,
    topics: ["Agents", "Memory", "Context"],
  },
  {
    url: "https://blog.dailydoseofds.com/p/rag-vs-graph-rag-vs-agentic-rag",
    title: "RAG vs. Graph RAG vs. Agentic RAG",
    sourceText:
      "Daily Dose of Data Science. Standard RAG, Graph RAG, and Agentic RAG solve different query types.",
    estimatedMinutes: 8,
    dueAt: later,
    topics: ["RAG", "Graph RAG", "Agents"],
  },
  {
    url: "https://www.dailydoseofds.com/p/5-chunking-strategies-for-rag/",
    title: "5 Chunking Strategies For RAG",
    sourceText:
      "Daily Dose of Data Science. Fixed-size, semantic, recursive, structure-based, and LLM chunking change what retrieval can find.",
    estimatedMinutes: 12,
    dueAt: later,
    topics: ["RAG", "Chunking", "Embeddings"],
  },
  {
    url: "https://www.dailydoseofds.com/a-practical-guide-to-integrate-evaluation-and-observability-into-llm-apps/",
    title:
      "A Practical Guide to Integrate Evaluation and Observability into LLM Apps",
    sourceText:
      "Daily Dose of Data Science. Evaluation and observability track retrieval quality, hallucination, and faithfulness after launch.",
    estimatedMinutes: 16,
    dueAt: later,
    topics: ["Evaluation", "Observability", "LLM apps"],
  },
  {
    url: "https://blog.dailydoseofds.com/p/5-embedding-compression-techniques",
    title: "5 Embedding Compression Techniques",
    sourceText:
      "Daily Dose of Data Science. Projection and prefix compression shrink embedding size while keeping retrieval useful.",
    estimatedMinutes: 14,
    dueAt: later,
    topics: ["Embeddings", "Compression", "Vectors"],
  },
];
for (const page of pages) {
  addCapture(
    library,
    {
      url: page.url,
      title: page.title,
      sourceText: page.sourceText,
    },
    now,
  );
  Object.assign(library.items.at(-1), {
    estimatedMinutes: page.estimatedMinutes,
    dueAt: page.dueAt,
    topics: page.topics,
  });
}

async function captureOnce(attempt) {
  const attemptRoot = join(root, `attempt-${attempt}`);
  const stills = join(attemptRoot, "stills");
  await mkdir(stills, { recursive: true });
  const context = await chromium.launchPersistentContext(
    join(attemptRoot, "profile"),
    {
      channel: "chromium",
      headless: true,
      viewport: { width: 840, height: 1080 },
      recordVideo: {
        dir: join(attemptRoot, "raw"),
        size: { width: 840, height: 1080 },
      },
      args: [
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
      ],
    },
  );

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
            tx.onerror = () =>
              fail(new Error("Could not seed the demo library"));
          };
        }),
      library,
    );
    await page.evaluate(
      async ({ sessionKey, selected }) => {
        const browser = globalThis.chrome;
        await browser.storage.session.setAccessLevel({
          accessLevel: "TRUSTED_CONTEXTS",
        });
        if (selected === "gemini")
          await browser.storage.session.set({ geminiKey: sessionKey });
        else if (selected === "groq")
          await browser.storage.session.set({ groqKey: sessionKey });
        await browser.storage.local.set({ aiProvider: selected });
      },
      { sessionKey: key, selected: provider },
    );
    await page.reload();
    await page.getByRole("heading", { name: /A little time/ }).waitFor();
    await page.getByLabel("Agent model").selectOption(provider);
    await page.getByRole("button", { name: "10 min", exact: true }).click();
    await page.locator(".agent-panel").scrollIntoViewIfNeeded();
    await page.waitForTimeout(2800);
    await page.screenshot({ path: join(stills, "agent.png") });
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
    await page.screenshot({ path: join(stills, "agent-step.png") });
    // Keep Query 1 on camera long enough for the film scene.
    await page.waitForTimeout(8000);
    const deadline = Date.now() + 180_000;
    let seen = 1;
    let heldQuery3 = false;
    while (Date.now() < deadline) {
      if (await alert.count())
        throw new Error(
          (await alert.innerText()) || "The live agent request failed.",
        );
      const count = await page.locator(".agent-step").count();
      if (count > seen) {
        seen = count;
        const latest = page.locator(".agent-step").nth(count - 1);
        await latest.scrollIntoViewIfNeeded();
        await page.waitForTimeout(2200);
        if (count >= 3 && !heldQuery3) {
          heldQuery3 = true;
          await latest.scrollIntoViewIfNeeded();
          await page.screenshot({ path: join(stills, "agent-query3.png") });
          // Keep Query 3 and its tool result on camera for the film.
          await page.waitForTimeout(8000);
        }
      }
      if (await page.locator(".callout").count()) break;
      await page.waitForTimeout(200);
    }
    await page.locator(".callout").waitFor({ timeout: 5_000 });
    const suggestion = page.getByRole("button", { name: /Suggested read/ });
    await suggestion.waitFor({ timeout: 5_000 });
    const query3 = page.locator(".agent-step").nth(2);
    await query3.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    if (!heldQuery3)
      await page.screenshot({ path: join(stills, "agent-query3.png") });
    await suggestion.scrollIntoViewIfNeeded();
    await page.waitForTimeout(5000);
    await page.screenshot({ path: join(stills, "agent-answer.png") });
    const chain = (await page.locator(".agent-chain").innerText()) ?? "";
    const suggestionText = (await suggestion.innerText()) ?? "";
    const answerText = (await page.locator(".callout").innerText()) ?? "";
    if (/^[[{]/.test(answerText.trim()))
      throw new Error("The live agent answer was a JSON dump.");
    const query3Text = (await query3.innerText()) ?? "";
    const toolSteps = await page.locator(".agent-tool-button").count();
    if (toolSteps < 3)
      throw new Error(
        "The live agent run did not show three tool-call buttons.",
      );
    if (
      !chain.includes("Pages") ||
      !chain.includes("Total time") ||
      !chain.includes("Next read")
    )
      throw new Error(
        "The live agent run did not show Pages, Total time, and Next read.",
      );
    if (!chain.includes("Query 3"))
      throw new Error("The live agent run did not show Query 3.");
    if (
      !query3Text.includes("Pages") &&
      !query3Text.includes("Total time") &&
      !query3Text.includes("Next read")
    )
      throw new Error("Query 3 did not show a tool call.");
    if (!chain.includes("Chunking") || !chain.includes("Embeddings"))
      throw new Error("The Pages result did not show the extra demo topics.");
    if (!suggestionText.includes("Open page"))
      throw new Error(
        "The live agent run did not show the Suggested read button.",
      );
    const video = page.video();
    await page.close();
    await video.saveAs(join(footage, "live-agent.webm"));
    for (const name of [
      "agent.png",
      "agent-step.png",
      "agent-query3.png",
      "agent-answer.png",
    ]) {
      await cp(join(stills, name), join(images, name));
      await cp(join(stills, name), join(footage, name));
    }
    await writeFile(
      join(root, "provenance.json"),
      JSON.stringify(
        {
          fixture: "Daily Dose of Data Science article library",
          model:
            provider === "ollama"
              ? "llama3.2"
              : provider === "gemini"
                ? "gemini-3.8-flash"
                : "openai/gpt-oss-20b",
          live: true,
          chain,
          note:
            provider === "ollama"
              ? "Local Ollama ran on this computer. No provider key is visible in frames."
              : provider === "gemini"
                ? "Gemini key was injected into session storage and is not visible in frames."
                : "Groq key was injected into session storage and is not visible in frames.",
        },
        null,
        2,
      ),
    );
    console.log("Captured live reading-agent run");
    console.log(chain);
  } finally {
    await context.close();
  }
}

let lastFailure;
for (let attempt = 1; attempt <= 5; attempt += 1) {
  try {
    await captureOnce(attempt);
    lastFailure = undefined;
    break;
  } catch (failure) {
    lastFailure = failure;
    console.error(
      `Live agent capture attempt ${attempt} failed: ${
        failure instanceof Error ? failure.message : "unknown error"
      }`,
    );
    if (attempt < 5) await new Promise((done) => setTimeout(done, 8_000));
  }
}
if (lastFailure) throw lastFailure;
