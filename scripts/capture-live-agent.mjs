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

const DEMO_TOPIC = "retrieval-augmented generation";
const DEMO_PROMPT = `Find three pages to read about ${DEMO_TOPIC}. Search the web, fetch one public page, look up Open Library, save a research brief of this topic and the three URLs, and show a dashboard that mixes those pages with my queued pages and next read.`;
const READ_ONLY_REFUSAL =
  "research_notes write is refused in read-only mode. Nothing was written. Ask the owner to turn off read-only research, then retry.";
const MCP_CHIPS = [
  "Search",
  "Fetch page",
  "Open Library",
  "Notes",
  "Dashboard",
];
const READING_CHIPS = ["Pages", "Next read", "Total time"];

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

async function notebookBytes() {
  try {
    return await readFile(".local/readslot-mcp/research-briefs.json");
  } catch (failure) {
    if (failure && typeof failure === "object" && "code" in failure) {
      if (failure.code === "ENOENT") return Buffer.from("");
    }
    throw failure;
  }
}

async function resetDemoNotebook() {
  await mkdir(".local/readslot-mcp", { recursive: true });
  await writeFile(
    ".local/readslot-mcp/research-briefs.json",
    `${JSON.stringify({ records: {} }, null, 2)}\n`,
  );
}

function findPanel(page) {
  return page.locator(".find-pages-panel");
}

async function seedPanel(page, { readOnly }) {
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
  await page.evaluate(
    async ({ sessionKey, selected, writesOff }) => {
      const browser = globalThis.chrome;
      await browser.storage.session.setAccessLevel({
        accessLevel: "TRUSTED_CONTEXTS",
      });
      if (selected === "gemini")
        await browser.storage.session.set({ geminiKey: sessionKey });
      else if (selected === "groq")
        await browser.storage.session.set({ groqKey: sessionKey });
      await browser.storage.local.set({
        aiProvider: selected,
        mcpEnabled: true,
        mcpReadOnly: writesOff,
      });
    },
    { sessionKey: key, selected: provider, writesOff: readOnly },
  );
  await page.reload();
  await page.getByRole("heading", { name: /A little time/ }).waitFor();
  await page.getByLabel("Find pages model").selectOption(provider);
  await page.getByLabel("Find pages topic").fill(DEMO_TOPIC);
}

async function waitForFindProgress(page, { approveWrites, stills, prefix }) {
  const panel = findPanel(page);
  const firstStep = panel.locator(".agent-step").first();
  const alert = page.getByRole("alert");
  const approval = page.getByRole("heading", {
    name: "Approve research write",
  });
  const started = await Promise.race([
    firstStep.waitFor({ timeout: 90_000 }).then(() => "step"),
    alert.waitFor({ timeout: 90_000 }).then(() => "alert"),
    approval.waitFor({ timeout: 90_000 }).then(() => "approval"),
  ]);
  if (started === "alert")
    throw new Error(
      (await alert.innerText()) || "The live Find pages request failed.",
    );
  const deadline = Date.now() + 300_000;
  let seen = 0;
  let approved = false;
  let capturedApproval = false;
  let capturedChips = false;
  let capturedFetch = false;
  let capturedSearch = false;
  let capturedOpenLibrary = false;
  while (Date.now() < deadline) {
    if (await alert.count())
      throw new Error(
        (await alert.innerText()) || "The live Find pages request failed.",
      );
    if (approveWrites && (await approval.count())) {
      await approval.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1800);
      const approveButton = page.getByRole("button", {
        name: "Approve",
        exact: true,
      });
      const refuseButton = page.getByRole("button", {
        name: "Refuse",
        exact: true,
      });
      const approveBox = await approveButton.boundingBox();
      const refuseBox = await refuseButton.boundingBox();
      const viewport = page.viewportSize();
      if (
        !approveBox ||
        !refuseBox ||
        !viewport ||
        approveBox.y < 0 ||
        refuseBox.y < 0 ||
        approveBox.y + approveBox.height > viewport.height ||
        refuseBox.y + refuseBox.height > viewport.height
      )
        throw new Error(
          "Approve / Refuse were not fully visible while a write was pending.",
        );
      if (!capturedApproval) {
        await page.screenshot({ path: join(stills, `${prefix}-approval.png`) });
        capturedApproval = true;
      }
      await page.getByRole("button", { name: "Approve", exact: true }).click();
      approved = true;
      await page.waitForTimeout(800);
    }
    const count = await panel.locator(".agent-step").count();
    if (count > seen) {
      seen = count;
      const latest = panel.locator(".agent-step").nth(count - 1);
      await latest.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1400);
      const chain = (await panel.locator(".agent-chain").innerText()) ?? "";
      if (!capturedSearch && chain.includes("Search")) {
        const searchChip = panel
          .locator(".agent-tool")
          .filter({ hasText: "Search" })
          .last();
        await searchChip.scrollIntoViewIfNeeded();
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(stills, `${prefix}-search.png`) });
        capturedSearch = true;
      }
      if (!capturedFetch && chain.includes("Fetch page")) {
        const fetchChip = panel
          .locator(".agent-tool")
          .filter({ hasText: "Fetch page" })
          .last();
        await fetchChip.scrollIntoViewIfNeeded();
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(stills, `${prefix}-fetch.png`) });
        capturedFetch = true;
      }
      if (!capturedOpenLibrary && chain.includes("Open Library")) {
        const openLibraryChip = panel
          .locator(".agent-tool")
          .filter({ hasText: "Open Library" })
          .last();
        await openLibraryChip.scrollIntoViewIfNeeded();
        await page.waitForTimeout(800);
        await page.screenshot({
          path: join(stills, `${prefix}-open-library.png`),
        });
        capturedOpenLibrary = true;
      }
      if (!capturedChips && MCP_CHIPS.every((chip) => chain.includes(chip))) {
        await page.screenshot({ path: join(stills, `${prefix}-chips.png`) });
        capturedChips = true;
        await page.waitForTimeout(2500);
      }
    }
    if (await panel.locator("iframe.prefab-frame").count()) {
      const frame = panel.locator("iframe.prefab-frame");
      await frame.scrollIntoViewIfNeeded();
      await page.waitForTimeout(1800);
      const prefabText = await prefabDashboardText(page);
      if (
        prefabText.includes("Next read") &&
        !prefabText.includes("No next read is known")
      ) {
        if (!/Due today|Due [A-Z][a-z]{2} \d{1,2}|Overdue|—/.test(prefabText))
          throw new Error("Prefab due labels were not readable.");
        await page.screenshot({ path: join(stills, `${prefix}-prefab.png`) });
      }
    }
    if (await panel.locator(".callout").count()) break;
    if (
      !approveWrites &&
      ((await panel.locator(".agent-chain").innerText()) ?? "").includes(
        READ_ONLY_REFUSAL,
      )
    ) {
      await page.waitForTimeout(2000);
      break;
    }
    await page.waitForTimeout(250);
  }
  return {
    approved,
    capturedApproval,
    capturedChips,
    capturedFetch,
    capturedSearch,
    capturedOpenLibrary,
  };
}

async function prefabDashboardText(page) {
  try {
    return (
      (await page
        .frameLocator("iframe.prefab-frame")
        .locator("body")
        .innerText()) ?? ""
    );
  } catch {
    return "";
  }
}

async function libraryItemCount(page) {
  return page.evaluate(
    () =>
      new Promise((done, fail) => {
        const request = indexedDB.open("readslot-local", 1);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("library", "readonly");
          const get = tx.objectStore("library").get("current");
          get.onsuccess = () => {
            db.close();
            const snapshot = get.result;
            done(Array.isArray(snapshot?.items) ? snapshot.items.length : 0);
          };
          get.onerror = () =>
            fail(new Error("Could not read the demo library"));
        };
        request.onerror = () =>
          fail(new Error("Could not open the demo library"));
      }),
  );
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
    await seedPanel(page, { readOnly: false });
    const panel = findPanel(page);
    await panel.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1800);
    await page.screenshot({ path: join(stills, "mcp-prompt.png") });
    await resetDemoNotebook();
    const beforeWrite = await notebookBytes();
    const beforeAdd = await libraryItemCount(page);
    await page.getByRole("button", { name: "Find pages", exact: true }).click();
    const writeProgress = await waitForFindProgress(page, {
      approveWrites: true,
      stills,
      prefix: "mcp",
    });
    await panel.locator(".callout").waitFor({ timeout: 20_000 });
    const chain = (await panel.locator(".agent-chain").innerText()) ?? "";
    const answerText = (await panel.locator(".callout").innerText()) ?? "";
    if (/^[[{]/.test(answerText.trim()))
      throw new Error("The live Find pages answer was a JSON dump.");
    const chipLabels = await panel
      .locator(".agent-tool-button")
      .allInnerTexts();
    for (const chip of MCP_CHIPS) {
      if (!chipLabels.includes(chip))
        throw new Error(
          `The live Find pages run did not show the ${chip} chip.`,
        );
    }
    if (chipLabels.includes("Wikipedia"))
      throw new Error("The live Find pages run still showed a Wikipedia chip.");
    for (const chip of READING_CHIPS) {
      if (chipLabels.includes(chip))
        throw new Error(`The live Find pages run showed the Ask chip ${chip}.`);
    }
    if (!writeProgress.approved) {
      await writeFile(join(attemptRoot, "chain.txt"), chain);
      throw new Error(
        "The live Find pages run never asked to approve a notebook write.",
      );
    }
    if (!writeProgress.capturedApproval)
      await page.screenshot({ path: join(stills, "mcp-approval.png") });
    if (!writeProgress.capturedChips)
      await page.screenshot({ path: join(stills, "mcp-chips.png") });
    if (!writeProgress.capturedSearch)
      throw new Error(
        "The live Find pages run did not capture the Search chip.",
      );
    if (!writeProgress.capturedFetch)
      throw new Error(
        "The live Find pages run did not capture the Fetch page chip.",
      );
    if (!writeProgress.capturedOpenLibrary)
      throw new Error(
        "The live Find pages run did not capture the Open Library chip.",
      );
    const cards = panel.locator(".find-pages-card");
    await cards.first().waitFor({ timeout: 8_000 });
    const cardCount = await cards.count();
    if (cardCount < 1)
      throw new Error(
        "The live Find pages run showed no recommendation cards.",
      );
    await cards.first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(1800);
    await page.screenshot({ path: join(stills, "mcp-cards.png") });
    const firstTitle = (
      (await cards.first().locator("strong").innerText()) ?? ""
    ).trim();
    await cards.first().getByRole("button", { name: "Add to library" }).click();
    const savedNotice = page.getByText(
      "Link saved. Add source text or notes if the page could not be captured.",
    );
    await savedNotice.waitFor({ timeout: 8_000 });
    const afterAdd = await libraryItemCount(page);
    if (afterAdd !== beforeAdd + 1)
      throw new Error("Add to library did not save a new queued page.");
    await savedNotice.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(stills, "mcp-added.png") });
    const prefab = panel.locator("iframe.prefab-frame");
    await prefab.waitFor({ timeout: 8_000 });
    const nextReadDeadline = Date.now() + 60_000;
    let prefabText = "";
    while (Date.now() < nextReadDeadline) {
      prefabText = await prefabDashboardText(page);
      if (
        prefabText.includes("Next read") &&
        !prefabText.includes("No next read is known")
      )
        break;
      await page.waitForTimeout(300);
    }
    prefabText = await prefabDashboardText(page);
    if (
      !prefabText.includes("Next read") ||
      prefabText.includes("No next read is known")
    )
      throw new Error("Prefab did not mix the next read into the dashboard.");
    if (!/Due today|Due [A-Z][a-z]{2} \d{1,2}|Overdue|—/.test(prefabText))
      throw new Error("Prefab due labels were not readable.");
    if (/\d{4}-\d{2}-\d{2}T/.test(prefabText))
      throw new Error("Prefab still showed a raw ISO due date.");
    if (prefabText.includes("Saved briefs"))
      throw new Error("Prefab still listed saved briefs.");
    await prefab.scrollIntoViewIfNeeded();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(stills, "mcp-prefab.png") });
    const prefabBox = await prefab.boundingBox();
    if (!prefabBox || prefabBox.height < 120)
      throw new Error(
        "Prefab did not appear as a visible dashboard in the panel.",
      );
    const dashboardChip = panel
      .locator(".agent-tool")
      .filter({ hasText: "Dashboard" })
      .last();
    const dashboardText = (await dashboardChip.innerText()) ?? "";
    if (/^\s*[{[]/.test(dashboardText) || dashboardText.includes('"$prefab"'))
      throw new Error("The dashboard chip showed raw Prefab JSON.");
    const afterWrite = await notebookBytes();
    if (!afterWrite.length || afterWrite.equals(beforeWrite))
      throw new Error(
        "The approved research write did not change the notebook.",
      );
    await page.screenshot({ path: join(stills, "mcp-answer.png") });

    await page.evaluate(async () => {
      await globalThis.chrome.storage.local.set({ mcpReadOnly: true });
    });
    await page.reload();
    await page.getByRole("heading", { name: /A little time/ }).waitFor();
    await page.getByLabel("Find pages model").selectOption(provider);
    await page.getByLabel("Find pages topic").fill(DEMO_TOPIC);
    await findPanel(page).scrollIntoViewIfNeeded();
    const beforeReadOnly = await notebookBytes();
    await page.getByRole("button", { name: "Find pages", exact: true }).click();
    await waitForFindProgress(page, {
      approveWrites: false,
      stills,
      prefix: "mcp-readonly",
    });
    const readonlyDeadline = Date.now() + 180_000;
    let refusalVisible = false;
    while (Date.now() < readonlyDeadline) {
      const body = (await page.locator("body").innerText()) ?? "";
      if (body.includes(READ_ONLY_REFUSAL)) {
        refusalVisible = true;
        break;
      }
      if (await page.getByRole("alert").count()) {
        const alertText = (await page.getByRole("alert").innerText()) ?? "";
        if (alertText.includes(READ_ONLY_REFUSAL)) {
          refusalVisible = true;
          break;
        }
      }
      if (await findPanel(page).locator(".callout").count()) break;
      await page.waitForTimeout(300);
    }
    if (!refusalVisible)
      throw new Error("The read-only run did not show the write refusal.");
    const refusal = page.getByText(READ_ONLY_REFUSAL, { exact: false }).first();
    await refusal.scrollIntoViewIfNeeded();
    await page.waitForTimeout(2500);
    await page.screenshot({ path: join(stills, "mcp-readonly.png") });
    const afterReadOnly = await notebookBytes();
    if (!afterReadOnly.equals(beforeReadOnly))
      throw new Error("Read-only mode changed the research notebook.");

    const video = page.video();
    await page.close();
    await video.saveAs(join(footage, "live-mcp.webm"));
    for (const name of [
      "mcp-prompt.png",
      "mcp-approval.png",
      "mcp-fetch.png",
      "mcp-open-library.png",
      "mcp-chips.png",
      "mcp-cards.png",
      "mcp-added.png",
      "mcp-prefab.png",
      "mcp-answer.png",
      "mcp-readonly.png",
    ]) {
      await cp(join(stills, name), join(images, name));
      await cp(join(stills, name), join(footage, name));
    }
    await cp(join(stills, "mcp-search.png"), join(footage, "mcp-search.png"));
    await cp(join(stills, "mcp-search.png"), join(images, "mcp-search.png"));
    const provenance = {
      fixture: "Daily Dose of Data Science article library",
      topic: DEMO_TOPIC,
      prompt: DEMO_PROMPT,
      model:
        provider === "ollama"
          ? "llama3.2"
          : provider === "gemini"
            ? "gemini-3.8-flash"
            : "openai/gpt-oss-20b",
      live: true,
      chips: MCP_CHIPS.filter((chip) => chipLabels.includes(chip)),
      cards: cardCount,
      addedTitle: firstTitle,
      libraryBeforeAdd: beforeAdd,
      libraryAfterAdd: afterAdd,
      approvedWrite: true,
      prefabVisible: true,
      readOnlyRefusal: READ_ONLY_REFUSAL,
      chain,
      note:
        provider === "ollama"
          ? "Local Ollama ran on this computer. No provider key is visible in frames."
          : provider === "gemini"
            ? "Gemini key was injected into session storage and is not visible in frames."
            : "Groq key was injected into session storage and is not visible in frames.",
    };
    await writeFile(
      join(root, "provenance.json"),
      JSON.stringify(provenance, null, 2),
    );
    console.log("Captured live Find pages run");
    console.log(`Cards: ${cardCount}`);
    console.log(`Added: ${firstTitle}`);
    console.log(chain);
    console.log("Read-only refusal captured");
  } finally {
    await context.close();
  }
}

let lastFailure;
for (let attempt = 1; attempt <= 4; attempt += 1) {
  try {
    await captureOnce(attempt);
    lastFailure = undefined;
    break;
  } catch (failure) {
    lastFailure = failure;
    console.error(
      `Live Find pages capture attempt ${attempt} failed: ${
        failure instanceof Error ? failure.message : "unknown error"
      }`,
    );
    if (attempt < 4) await new Promise((done) => setTimeout(done, 8_000));
  }
}
if (lastFailure) throw lastFailure;
