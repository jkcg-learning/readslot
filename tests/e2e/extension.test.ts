import { test, expect, chromium } from "@playwright/test";
import { mkdtemp, readFile, cp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:http";

test("real unpacked extension: capture, notes, deadline, read, follow-up, and offline restart", async () => {
  const article = await readFile("tests/fixtures/article.html");
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end(article);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No fixture port");
  const url = `http://127.0.0.1:${address.port}/article`;
  const temporary = await mkdtemp(join(tmpdir(), "readslot-e2e-"));
  const extension = join(temporary, "extension");
  await cp(resolve(".output/chrome-mv3"), extension, { recursive: true });
  // This isolated test grants only the fixture origin, substituting for a toolbar activeTab grant.
  const manifest = JSON.parse(
    await readFile(join(extension, "manifest.json"), "utf8"),
  );
  manifest.host_permissions = ["http://127.0.0.1/*"];
  await writeFile(join(extension, "manifest.json"), JSON.stringify(manifest));
  const options = {
    channel: "chromium",
    headless: true,
    viewport: { width: 420, height: 900 },
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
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
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await expect(
      panel.getByRole("heading", { name: /A little time/ }),
    ).toBeVisible();
    const source = await context.newPage();
    await source.goto(url);
    await source.bringToFront();
    // Keep the webpage active, as it is when interacting with the real side panel.
    await panel
      .getByRole("button", { name: /Save this page/ })
      .evaluate((button: HTMLButtonElement) => button.click());
    await expect(
      panel.getByRole("heading", {
        name: "Make room for deep reading",
        exact: true,
      }),
    ).toBeVisible();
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
    await panel
      .getByRole("button", { name: "Draft summary", exact: true })
      .click();
    await expect(panel.getByRole("alert")).toContainText("Add your Groq key");
    await panel.screenshot({
      path: "test-results/readslot-detail.png",
      fullPage: true,
    });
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
