import test from "node:test";
import assert from "node:assert/strict";
import { parseDeepSeekResponse } from "../src/deepseek.js";

test("parses DeepSeek review response and usage metadata", () => {
  const parsed = parseDeepSeekResponse({
    model: "deepseek-v4-pro",
    choices: [
      {
        message: {
          content: JSON.stringify({
            summary: "发现一个问题。",
            riskLevel: "medium",
            issues: [],
            nextActions: [],
          }),
        },
      },
    ],
    usage: {
      prompt_tokens: 120,
      completion_tokens: 30,
      total_tokens: 150,
      completion_tokens_details: { reasoning_tokens: 12 },
    },
  });

  assert.equal(parsed.model, "deepseek-v4-pro");
  assert.equal(parsed.result.riskLevel, "medium");
  assert.deepEqual(parsed.usage, {
    promptTokens: 120,
    completionTokens: 30,
    reasoningTokens: 12,
    totalTokens: 150,
  });
});

test("rejects malformed DeepSeek review response", () => {
  assert.throws(
    () =>
      parseDeepSeekResponse({
        choices: [{ message: { content: "{}" } }],
      }),
    /review schema/,
  );
});
