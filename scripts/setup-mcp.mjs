import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const venvPython = "mcp-server/.venv/bin/python";
const venvPip = "mcp-server/.venv/bin/pip";

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(venvPython)) {
  run("python3", ["-m", "venv", "mcp-server/.venv"]);
}

run(venvPip, ["install", "-r", "mcp-server/requirements.lock"]);
run(venvPip, ["install", "-e", "./mcp-server", "--no-deps"]);
