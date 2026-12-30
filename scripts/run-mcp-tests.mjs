import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const venvPython = "mcp-server/.venv/bin/python";

if (!existsSync(venvPython)) {
  console.error(
    "mcp-server/.venv is missing. Run npm run setup:mcp, then retry npm run test:mcp.",
  );
  process.exit(1);
}

const result = spawnSync(
  venvPython,
  ["-m", "pytest", "mcp-server/tests", ...process.argv.slice(2)],
  { stdio: "inherit" },
);
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
