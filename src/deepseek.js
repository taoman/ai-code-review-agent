import OpenAI from "openai";
import { reviewSchema } from "./review.js";

export function getDeepSeekConfig(env = process.env) {
  return {
    apiKey: env.DEEPSEEK_API_KEY || "",
    baseUrl: env.DEEPSEEK_BASE_URL || "https://api.deepseek.com",
    model: env.DEEPSEEK_MODEL || "deepseek-v4-pro",
  };
}

export async function reviewDiffWithDeepSeek(diff, focus, config) {
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseUrl,
  });

  const response = await client.chat.completions.create({
    model: config.model,
    messages: buildReviewMessages(diff, focus),
    response_format: { type: "json_object" },
    thinking: { type: "enabled" },
    reasoning_effort: "high",
    max_tokens: 4096,
    stream: false,
  });

  return parseDeepSeekResponse(response);
}

export function parseDeepSeekResponse(response) {
  const outputText = response?.choices?.[0]?.message?.content;
  if (typeof outputText !== "string" || !outputText.trim()) {
    throw new Error("DeepSeek response did not include output content.");
  }

  const result = JSON.parse(stripCodeFence(outputText));
  validateReviewResult(result);

  return {
    result,
    model: response.model || null,
    usage: normalizeUsage(response.usage),
  };
}

function buildReviewMessages(diff, focus) {
  return [
    {
      role: "system",
      content: [
        "你是一名严谨的前端代码审查 agent。",
        "只基于用户提供的 diff 审查，不要猜测未出现的代码。",
        "只输出一个合法 JSON 对象，不要输出 Markdown 或额外说明。",
        "rule 字段尽量使用稳定标识，例如 no-console、no-explicit-any、xss-dangerous-html、no-dynamic-code-execution、no-check-bypass、todo-added、missing-tests。",
        `输出必须符合以下 JSON Schema：${JSON.stringify(reviewSchema)}`,
      ].join("\n"),
    },
    {
      role: "user",
      content: [
        `审查重点：${focus}`,
        "请审查下面的 Git diff，重点查找 bug、回归风险、安全问题、缺失测试和可维护性问题。",
        "每个 issue 必须给出文件、行号、严重程度、原因和可执行建议。",
        "请以 JSON 格式返回审查结果。",
        "",
        diff,
      ].join("\n"),
    },
  ];
}

function validateReviewResult(result) {
  if (
    !result ||
    typeof result.summary !== "string" ||
    !["low", "medium", "high"].includes(result.riskLevel) ||
    !Array.isArray(result.issues) ||
    !Array.isArray(result.nextActions)
  ) {
    throw new Error("DeepSeek response did not match the review schema.");
  }
}

function normalizeUsage(usage) {
  if (!usage) return null;

  const promptTokens = usage.prompt_tokens ?? null;
  const completionTokens = usage.completion_tokens ?? null;
  const totalTokens =
    usage.total_tokens ??
    (Number.isFinite(promptTokens) && Number.isFinite(completionTokens)
      ? promptTokens + completionTokens
      : null);
  const reasoningTokens =
    usage.completion_tokens_details?.reasoning_tokens ??
    usage.reasoning_tokens ??
    null;

  return {
    promptTokens,
    completionTokens,
    reasoningTokens,
    totalTokens,
  };
}

function stripCodeFence(value) {
  return value
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
}
