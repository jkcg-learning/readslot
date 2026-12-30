import { test, expect, chromium } from "@playwright/test";
import { mkdtemp, readFile, cp } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:http";

test("real unpacked extension: first-save permission, switching sites, notes, read, follow-up, and offline restart", async () => {
  const article = await readFile("tests/fixtures/article.html");
  const server = createServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end(
      request.headers.host?.startsWith("second.test")
        ? article
            .toString()
            .replaceAll(
              "Make room for deep reading",
              "Small steps make reading stick",
            )
        : article,
    );
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No fixture port");
  const url = `http://first.test:${address.port}/article`;
  const temporary = await mkdtemp(join(tmpdir(), "readslot-e2e-"));
  const extension = join(temporary, "extension");
  await cp(resolve(".output/chrome-mv3"), extension, { recursive: true });
  // Use the production manifest, with no site access pre-granted.
  const options = {
    channel: "chromium",
    headless: true,
    viewport: { width: 420, height: 900 },
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      "--host-resolver-rules=MAP first.test 127.0.0.1, MAP second.test 127.0.0.1",
      "--no-proxy-server",
    ],
  };
  let context = await chromium.launchPersistentContext(
    join(temporary, "profile"),
    options,
  );
  try {
    let worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    const extensionId = new URL(worker.url()).host;
    const manager = await context.newPage();
    await manager.goto("chrome://extensions");
    const panel = await context.newPage();
    const panelSession = await context.newCDPSession(panel);
    // Playwright cannot operate Chrome's native consent dialog. Simulate consent
    // only: record the request/gesture, then grant through Chrome's own manager.
    // No hosts are granted until the production Save handler requests that site.
    const requestedSites: string[][] = [];
    await panel.exposeFunction(
      "readslotTestConsent",
      async (origins: string[], userGesture: boolean) => {
        expect(userGesture).toBe(true);
        expect(origins).toHaveLength(1);
        expect(["http://first.test/*", "http://second.test/*"]).toContain(
          origins[0],
        );
        requestedSites.push(origins);
        await manager.evaluate(
          async ({ id, host }) => {
            const api = chrome as unknown as {
              developerPrivate: {
                addHostPermission: (id: string, host: string) => Promise<void>;
              };
            };
            await api.developerPrivate.addHostPermission(id, host);
          },
          { id: extensionId, host: origins[0]! },
        );
        // Chrome's manager records consent; the real optional-permission API
        // can now activate it without an inaccessible native dialog.
        const permission = await panelSession.send("Runtime.evaluate", {
          expression: `window.readslotTestNativeRequest(${JSON.stringify({ origins })})`,
          userGesture: true,
          awaitPromise: true,
          returnByValue: true,
        });
        if (permission.exceptionDetails)
          throw new Error("Chrome rejected the consented site permission");
        return permission.result.value;
      },
    );
    await panel.addInitScript(() => {
      Object.defineProperty(window, "readslotTestNativeRequest", {
        value: chrome.permissions.request.bind(chrome.permissions),
      });
      Object.defineProperty(chrome.permissions, "request", {
        value: (permissions: { origins: string[] }) =>
          (
            window as unknown as {
              readslotTestConsent: (
                origins: string[],
                gesture: boolean,
              ) => Promise<boolean>;
            }
          ).readslotTestConsent(
            permissions.origins,
            navigator.userActivation.isActive,
          ),
      });
    });
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(
      panel.getByRole("heading", { name: /A little time/ }),
    ).toBeVisible();
    expect(requestedSites).toEqual([]);
    const source = await context.newPage();
    await source.goto(url);
    await source.bringToFront();
    await expect(
      panel.getByText("Save from first.test", { exact: true }),
    ).toBeVisible();
    expect(
      await worker.evaluate(() =>
        chrome.permissions.contains({ origins: ["http://first.test/*"] }),
      ),
    ).toBe(false);
    // Preserve the real click's user gesture while the webpage remains the active tab.
    await panelSession.send("Runtime.evaluate", {
      expression: 'document.querySelector("button.save-page").click()',
      userGesture: true,
    });
    await expect(
      panel.getByRole("heading", {
        name: "Make room for deep reading",
        exact: true,
      }),
    ).toBeVisible();
    expect(requestedSites).toEqual([["http://first.test/*"]]);
    expect(
      await worker.evaluate(() =>
        chrome.permissions.contains({ origins: ["http://first.test/*"] }),
      ),
    ).toBe(true);
    expect(
      await worker.evaluate(() =>
        chrome.permissions.contains({ origins: ["http://second.test/*"] }),
      ),
    ).toBe(false);
    await panel
      .getByLabel("Your notes")
      .fill("Give one article ten minutes and record one useful action.");
    await expect(
      panel.getByText("Saved locally", { exact: true }),
    ).toBeVisible();
    await panel.getByText("Reading details", { exact: false }).first().click();
    await panel.getByLabel("Estimated minutes").fill("8");
    await panel.getByLabel("Topics, comma separated").fill("Focus, Learning");
    await panel
      .getByRole("button", { name: "Save reading details", exact: true })
      .click();
    await panel
      .getByRole("button", { name: "Mark as read", exact: true })
      .click();
    await panel
      .getByLabel("Follow-up title")
      .fill("Try a ten-minute reading slot");
    await panel.getByLabel("When", { exact: true }).fill("2026-12-20T09:00");
    await panel.getByLabel("Remind me in Chrome").uncheck();
    await panel
      .getByRole("button", { name: "Add follow-up", exact: true })
      .click();
    await expect(
      panel.getByText("Try a ten-minute reading slot", { exact: true }),
    ).toBeVisible();
    await panel
      .getByText("Saved source text", { exact: false })
      .first()
      .click();
    const captured = await panel
      .getByLabel("Source text", { exact: true })
      .inputValue();
    expect(captured).toContain("A little protected time");
    expect(captured).not.toContain("PRIVATE-FORM-VALUE");
    expect(captured).not.toContain("PRIVATE-TEXTAREA-VALUE");
    await expect(panel.getByLabel("AI model")).toBeVisible();
    await expect(panel.getByLabel("AI model").locator("option")).toHaveText([
      "Groq · openai/gpt-oss-20b",
      "Gemini Flash · gemini-3.8-flash",
      "Ollama · llama3.2",
    ]);
    await expect(panel.getByLabel("AI model")).toContainText(
      "Ollama · llama3.2",
    );
    await panel.getByLabel("AI model").selectOption("gemini");
    await panel
      .getByRole("button", { name: "Draft summary", exact: true })
      .click();
    await expect(panel.getByRole("alert")).toContainText(
      "Add a Groq or Gemini key",
    );
    await panel.screenshot({
      path: "test-results/readslot-detail.png",
      fullPage: true,
    });
    await panel.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(
      panel.getByRole("heading", { name: "Optional Gemini Flash inference" }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", { name: "Optional local Ollama" }),
    ).toBeVisible();
    await expect(
      panel.getByRole("heading", { name: "Optional local MCP" }),
    ).toBeVisible();
    await panel
      .getByRole("button", { name: "ReadSlot home", exact: true })
      .click();
    await panel
      .getByRole("button", { name: "Ask the reading agent", exact: true })
      .click();
    await expect(panel.getByRole("alert")).toContainText(
      "Add a Groq or Gemini key",
    );
    await source.goto(`http://second.test:${address.port}/article`);
    await source.bringToFront();
    await expect(
      panel.getByText("Save from second.test", { exact: true }),
    ).toBeVisible();
    await panelSession.send("Runtime.evaluate", {
      expression: 'document.querySelector("button.save-page").click()',
      userGesture: true,
    });
    await expect(
      panel.getByRole("heading", {
        name: "Small steps make reading stick",
        exact: true,
      }),
    ).toBeVisible();
    expect(
      await worker.evaluate(() =>
        chrome.permissions.contains({ origins: ["http://second.test/*"] }),
      ),
    ).toBe(true);
    expect(requestedSites).toEqual([
      ["http://first.test/*"],
      ["http://second.test/*"],
    ]);
    expect(
      await worker.evaluate(() =>
        chrome.permissions.contains({
          origins: ["https://unrelated.example/*"],
        }),
      ),
    ).toBe(false);
    await context.close();
    context = await chromium.launchPersistentContext(
      join(temporary, "profile"),
      options,
    );
    worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"));
    await context.setOffline(true);
    const restored = await context.newPage();
    await restored.goto(
      `chrome-extension://${new URL(worker.url()).host}/sidepanel.html`,
    );
    await expect(
      restored.getByText("Try a ten-minute reading slot", { exact: true }),
    ).toBeVisible();
    await restored.getByRole("button", { name: /Library/ }).click();
    await restored.getByLabel("Filter by reading status").selectOption("read");
    await restored
      .getByRole("button", { name: /Make room for deep reading/ })
      .click();
    await expect(restored.getByLabel("Your notes")).toHaveValue(
      "Give one article ten minutes and record one useful action.",
    );
  } finally {
    await context.close();
    await new Promise<void>((done) => server.close(() => done()));
  }
});
