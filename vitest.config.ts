import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "tests/unit/**/*.test.ts",
      ...(process.env.EVAL_LIVE ? ["tests/eval/**/*.eval.ts"] : []),
    ],
    setupFiles: ["fake-indexeddb/auto"],
  },
});
