import { z } from "zod";

/** Draft-only structured inference result; accepting suggestions is a separate user action. */
export const insightsSchema = z
  .object({
    summary: z.string().max(20_000),
    topics: z.array(z.string().trim().min(1).max(60)).max(8),
    actions: z.array(z.string().trim().min(1).max(300)).max(8),
  })
  .strict();

/** JSON Schema sent to providers that support structured output. */
export const insightsJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    topics: { type: "array", items: { type: "string" } },
    actions: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "topics", "actions"],
} as const;

/** Parsed draft fields returned after local schema validation. */
export type InsightsDraft = z.infer<typeof insightsSchema>;

/** Parse a model reply and throw a retryable validation error when it is not schema-valid JSON. */
export function parseInsights(raw: string): InsightsDraft {
  try {
    return insightsSchema.parse(JSON.parse(raw));
  } catch (failure) {
    const detail =
      failure instanceof Error
        ? failure.message
        : "The reply was not valid JSON.";
    throw new Error(`Draft failed validation: ${detail}`, { cause: failure });
  }
}
