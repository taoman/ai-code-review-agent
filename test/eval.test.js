import test from "node:test";
import assert from "node:assert/strict";
import { evaluationCases } from "../evals/cases.js";
import { reviewDiffWithLocalRules } from "../src/review.js";

test("local rules pass the complete evaluation set", () => {
  for (const evaluationCase of evaluationCases) {
    const result = reviewDiffWithLocalRules(
      evaluationCase.diff,
      evaluationCase.focus,
    );
    const rules = new Set(result.issues.map((issue) => issue.rule));

    for (const rule of evaluationCase.expectedRules) {
      assert.ok(
        rules.has(rule),
        `${evaluationCase.id} should include ${rule}`,
      );
    }

    assert.equal(
      result.riskLevel,
      evaluationCase.expectedRisk,
      `${evaluationCase.id} risk level`,
    );

    if (evaluationCase.expectNoIssues) {
      assert.equal(result.issues.length, 0, `${evaluationCase.id} false positive`);
    }
  }
});
