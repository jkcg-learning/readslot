import { z } from "zod";

/** One agent turn: a tool request or the final answer. */
export const agentStepSchema = z
  .object({
    thought: z.string().trim().min(1).max(500),
    action: z.enum(["tool", "final"]),
    tool: z.string().max(60),
    argumentsJson: z.string().max(8_000),
    answer: z.string().max(4_000),
  })
  .strict()
  .superRefine((step, ctx) => {
    if (step.action === "tool" && !step.tool.trim())
      ctx.addIssue({
        code: "custom",
        message: "A tool step needs a tool name.",
      });
    if (step.action === "final" && !step.answer.trim())
      ctx.addIssue({
        code: "custom",
        message: "A final step needs an answer.",
      });
  });

/** JSON Schema sent to Groq and Gemini for each agent turn. */
export const agentStepJsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    thought: { type: "string" },
    action: { type: "string", enum: ["tool", "final"] },
    tool: { type: "string" },
    argumentsJson: { type: "string" },
    answer: { type: "string" },
  },
  required: ["thought", "action", "tool", "argumentsJson", "answer"],
} as const;

/** Parsed agent turn after local validation. */
export type AgentStep = z.infer<typeof agentStepSchema>;

/** Parse one model reply and throw when it is not a valid agent step. */
export function parseAgentStep(raw: string): AgentStep {
  try {
    return agentStepSchema.parse(JSON.parse(raw));
  } catch (failure) {
    const detail =
      failure instanceof Error
        ? failure.message
        : "The reply was not valid JSON.";
    throw new Error(`Agent step failed validation: ${detail}`, {
      cause: failure,
    });
  }
}
