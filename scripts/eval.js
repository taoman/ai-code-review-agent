import path from "node:path";
import { evaluationCases } from "../evals/cases.js";
import {
  getDeepSeekConfig,
  reviewDiffWithDeepSeek,
} from "../src/deepseek.js";
import { loadDotEnv } from "../src/env.js";
import { reviewDiffWithLocalRules } from "../src/review.js";

loadDotEnv(path.join(process.cwd(), ".env"));

const useModel = process.argv.includes("--model");
const limitArg = process.argv.find((value) => value.startsWith("--limit="));
const requestedLimit = limitArg ? Number(limitArg.split("=")[1]) : null;
const cases = Number.isFinite(requestedLimit)
  ? evaluationCases.slice(0, Math.max(1, requestedLimit))
  : evaluationCases;
const config = getDeepSeekConfig();

if (useModel && !config.apiKey) {
  console.error("缺少 DEEPSEEK_API_KEY，无法运行模型评估。");
  process.exit(1);
}

console.log(
  useModel
    ? `运行 DeepSeek 模型评估：${config.model}（${cases.length} 个用例）`
    : `运行本地规则评估（${cases.length} 个用例，不调用模型）`,
);
console.log("");

let passedCases = 0;
let expectedRuleCount = 0;
let matchedRuleCount = 0;
let totalDurationMs = 0;
let totalTokens = 0;

for (const evaluationCase of cases) {
  const startedAt = Date.now();

  try {
    const response = useModel
      ? await reviewDiffWithDeepSeek(
          evaluationCase.diff,
          evaluationCase.focus,
          config,
        )
      : { result: reviewDiffWithLocalRules(evaluationCase.diff, evaluationCase.focus) };
    const durationMs = Date.now() - startedAt;
    const result = response.result;
    const rules = new Set(result.issues.map((issue) => issue.rule));
    const missingRules = evaluationCase.expectedRules.filter(
      (rule) => !rules.has(rule),
    );
    const riskMatches = result.riskLevel === evaluationCase.expectedRisk;
    const noUnexpectedIssues =
      !evaluationCase.expectNoIssues || result.issues.length === 0;
    const passed =
      missingRules.length === 0 && riskMatches && noUnexpectedIssues;

    expectedRuleCount += evaluationCase.expectedRules.length;
    matchedRuleCount +=
      evaluationCase.expectedRules.length - missingRules.length;
    totalDurationMs += durationMs;
    totalTokens += response.usage?.totalTokens || 0;
    if (passed) passedCases += 1;

    const details = [];
    if (missingRules.length) details.push(`缺少 ${missingRules.join(", ")}`);
    if (!riskMatches) {
      details.push(
        `风险应为 ${evaluationCase.expectedRisk}，实际为 ${result.riskLevel}`,
      );
    }
    if (!noUnexpectedIssues) {
      details.push(`安全变更产生 ${result.issues.length} 个误报`);
    }

    console.log(
      `${passed ? "PASS" : "FAIL"}  ${evaluationCase.name}  ${durationMs} ms${details.length ? `  · ${details.join("；")}` : ""}`,
    );
  } catch (error) {
    totalDurationMs += Date.now() - startedAt;
    console.log(
      `ERROR ${evaluationCase.name}  · ${String(error.message || error).slice(0, 160)}`,
    );
  }
}

const casePassRate = cases.length
  ? Math.round((passedCases / cases.length) * 100)
  : 0;
const ruleRecall = expectedRuleCount
  ? Math.round((matchedRuleCount / expectedRuleCount) * 100)
  : 100;

console.log("");
console.log(`用例通过率：${passedCases}/${cases.length}（${casePassRate}%）`);
console.log(
  `规则召回率：${matchedRuleCount}/${expectedRuleCount}（${ruleRecall}%）`,
);
console.log(`总耗时：${(totalDurationMs / 1000).toFixed(1)} s`);
if (useModel) console.log(`总 Token：${totalTokens}`);

if (passedCases !== cases.length) {
  process.exitCode = 1;
}
