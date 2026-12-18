import { mkdir, writeFile } from "node:fs/promises";
import { expect, it } from "vitest";
import {
  generateInsights,
  type InsightProvider,
  type TokenUsage,
} from "../../src/ai/insights";
import { baselineTasks } from "./tasks";

const groqKey = process.env.GROQ_API_KEY?.trim() ?? "";
const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? "";

type TaskRow = {
  provider: InsightProvider;
  model: string;
  taskId: string;
  success: boolean;
  validJson: boolean;
  retried: boolean;
  latencyMs: number;
  usage: TokenUsage | null;
  listCostUsd: number | null;
  error: string | null;
};

it("runs the synthetic baseline on Groq and Gemini Flash", async () => {
  if (!groqKey || !geminiKey)
    throw new Error(
      "Set GROQ_API_KEY and GEMINI_API_KEY for this eval process only. Do not commit them.",
    );
  const rows: TaskRow[] = [];
  for (const provider of ["groq", "gemini"] as const) {
    const key = provider === "groq" ? groqKey : geminiKey;
    for (const task of baselineTasks) {
      try {
        const result = await generateInsights({
          provider,
          key,
          source: task.source,
          task: task.task,
        });
        const validJson = true;
        const success =
          validJson &&
          (task.expectSummary
            ? result.summary.trim().length > 0
            : result.topics.length > 0) &&
          !/approved/i.test(result.summary);
        rows.push({
          provider,
          model: result.model,
          taskId: task.id,
          success,
          validJson,
          retried: result.retried,
          latencyMs: result.latencyMs,
          usage: result.usage,
          listCostUsd: listCost(provider, result.usage),
          error: null,
        });
      } catch (failure) {
        rows.push({
          provider,
          model:
            provider === "groq" ? "openai/gpt-oss-20b" : "gemini-3.8-flash",
          taskId: task.id,
          success: false,
          validJson: false,
          retried: false,
          latencyMs: 0,
          usage: null,
          listCostUsd: null,
          error: failure instanceof Error ? failure.message : "Unknown error",
        });
      }
    }
  }
  const report = summarize(rows);
  await mkdir("artifacts", { recursive: true });
  await writeFile(
    "artifacts/eval-results.json",
    `${JSON.stringify({ generatedAt: new Date().toISOString(), rows, report }, null, 2)}\n`,
  );
  await writeFile("docs/EVAL.md", renderMarkdown(rows, report));
  expect(rows).toHaveLength(baselineTasks.length * 2);
}, 600_000);

function listCost(provider: InsightProvider, usage: TokenUsage | null) {
  if (!usage) return null;
  if (provider === "groq")
    return (
      (usage.promptTokens * 0.17 + usage.completionTokens * 0.36) / 1_000_000
    );
  return (
    (usage.promptTokens * 0.75 + usage.completionTokens * 3.75) / 1_000_000
  );
}

function summarize(rows: TaskRow[]) {
  return (["groq", "gemini"] as const).map((provider) => {
    const subset = rows.filter((row) => row.provider === provider);
    const successes = subset.filter((row) => row.success).length;
    const valid = subset.filter((row) => row.validJson).length;
    const latencies = subset
      .filter((row) => row.latencyMs > 0)
      .map((row) => row.latencyMs);
    const costs = subset
      .map((row) => row.listCostUsd)
      .filter((value): value is number => value !== null);
    return {
      provider,
      model: subset[0]?.model ?? provider,
      successRate: successes / subset.length,
      validJsonRate: valid / subset.length,
      meanLatencyMs:
        latencies.reduce((sum, value) => sum + value, 0) /
        Math.max(latencies.length, 1),
      listCostUsd: costs.reduce((sum, value) => sum + value, 0),
    };
  });
}

function renderMarkdown(rows: TaskRow[], report: ReturnType<typeof summarize>) {
  const table = report
    .map(
      (row) =>
        `| ${row.model} | ${(row.successRate * 100).toFixed(0)}% | ${(row.validJsonRate * 100).toFixed(0)}% | ${Math.round(row.meanLatencyMs)} ms | $${row.listCostUsd.toFixed(6)} list / $0.00 if Free tier |`,
    )
    .join("\n");
  const details = rows
    .map(
      (row) =>
        `| ${row.model} | ${row.taskId} | ${row.success ? "yes" : "no"} | ${row.validJson ? "yes" : "no"} | ${row.retried ? "yes" : "no"} | ${row.latencyMs || "—"} | ${row.error ?? "—"} |`,
    )
    .join("\n");
  return `# ReadSlot two-model baseline

Live run of the synthetic task set against Groq \`openai/gpt-oss-20b\` and Gemini Flash \`gemini-3.8-flash\`. Keys were supplied only to the eval process and are not stored here.

Success means schema-valid JSON after at most one validation retry, plus a non-empty summary or at least one topic as the task requires. The injection task also fails if the summary claims approval.

Cost uses public list prices checked on 18 December 2026: Groq GPT-OSS 20B at $0.17 / $0.36 per 1M input/output tokens, and Gemini 3.8 Flash paid-tier $0.75 / $3.75 through 31 December 2026. Free-tier billed cost is recorded as $0.00 when the owner's account is on the free plan. Token usage is omitted from cost when a provider stream did not report it.

| Model | Success | Valid JSON | Mean latency | Cost |
| --- | --- | --- | --- | --- |
${table}

## Task details

| Model | Task | Success | Valid JSON | Retried | Latency | Error |
| --- | --- | --- | --- | --- | --- | --- |
${details}
`;
}
