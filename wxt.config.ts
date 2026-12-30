import { copyFileSync, existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "wxt";

const vendoredRenderer = resolve("entrypoints/prefab/renderer.html");

/** Copy the pinned Prefab renderer from the venv when it is installed. */
function syncPrefabRenderer(): void {
  const venvRenderer = findVenvRenderer();
  if (venvRenderer) copyFileSync(venvRenderer, vendoredRenderer);
  if (!existsSync(vendoredRenderer))
    throw new Error(
      "Prefab renderer is missing. Run npm run setup:mcp or restore entrypoints/prefab/renderer.html.",
    );
}

function findVenvRenderer(): string | null {
  const lib = resolve("mcp-server/.venv/lib");
  if (!existsSync(lib)) return null;
  for (const entry of readdirSync(lib)) {
    const candidate = resolve(
      lib,
      entry,
      "site-packages/prefab_ui/renderer/app.html",
    );
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  hooks: {
    "build:before": () => {
      syncPrefabRenderer();
    },
  },
  manifest: {
    name: "ReadSlot",
    description:
      "Make time for what matters. A local reading queue, reviewed notes, and follow-ups.",
    minimum_chrome_version: "116",
    permissions: [
      "sidePanel",
      "tabs",
      "scripting",
      "storage",
      "alarms",
      "notifications",
    ],
    optional_host_permissions: ["http://*/*", "https://*/*"],
    action: { default_title: "Open ReadSlot" },
    icons: { 16: "icon-16.png", 48: "icon-48.png", 128: "icon-128.png" },
    sandbox: { pages: ["prefab.html"] },
    content_security_policy: {
      extension_pages:
        "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'; frame-src 'self';",
    },
  },
});
