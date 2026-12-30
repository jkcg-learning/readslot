import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

it("keeps the research write approval card sticky and ahead of the tool chain", () => {
  const app = readFileSync(resolve("src/ui/App.tsx"), "utf8");
  const css = readFileSync(resolve("src/ui/styles.css"), "utf8");
  const findPages = app.slice(app.indexOf("function FindPages("));
  const askPanel = app.slice(
    app.indexOf("function ReadingAgent("),
    app.indexOf("function FindPages("),
  );
  const approvalIndex = findPages.indexOf(
    'aria-label="Research write approval"',
  );
  const chainIndex = findPages.indexOf('className="agent-chain"');
  expect(approvalIndex).toBeGreaterThan(-1);
  expect(chainIndex).toBeGreaterThan(-1);
  expect(approvalIndex).toBeLessThan(chainIndex);
  expect(askPanel).not.toContain('aria-label="Research write approval"');
  expect(askPanel).not.toContain("PrefabHost");
  expect(app).toContain('className="settings-card agent-approval"');
  expect(app).toContain("scrollIntoView");
  expect(css).toMatch(/\.agent-approval\s*\{[^}]*position:\s*sticky;/s);
});

it("lets Settings turn local MCP off and disable Find pages", () => {
  const app = readFileSync(resolve("src/ui/App.tsx"), "utf8");
  const settings = app.slice(app.indexOf("function Settings("));
  const findPages = app.slice(
    app.indexOf("function FindPages("),
    app.indexOf("function Settings("),
  );
  expect(settings).toContain("Disable local MCP");
  expect(settings).toContain("mcpEnabled: false");
  expect(findPages).toContain("disabled={!mcpEnabled || busy}");
  expect(findPages).toContain(
    "disabled={busy || !mcpEnabled || !topic.trim()}",
  );
});

it("installs MCP packages from the lockfile in setup and CI", () => {
  const setup = readFileSync(resolve("scripts/setup-mcp.mjs"), "utf8");
  const ci = readFileSync(resolve(".github/workflows/ci.yml"), "utf8");
  const lockfile = readFileSync(
    resolve("mcp-server/requirements.lock"),
    "utf8",
  );
  expect(setup).toContain("mcp-server/requirements.lock");
  expect(setup).not.toContain("./mcp-server[dev]");
  expect(ci).toContain("npm run setup:mcp");
  expect(lockfile).toContain("fastmcp==4.2.12");
  expect(lockfile).toContain("prefab-ui==0.22.0");
  expect(lockfile).toContain("pytest==9.2.0");
});
