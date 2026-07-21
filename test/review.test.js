import test from "node:test";
import assert from "node:assert/strict";
import { reviewDiffWithLocalRules } from "../src/review.js";

test("local review detects frontend risk patterns", () => {
  const diff = `diff --git a/src/App.tsx b/src/App.tsx
--- a/src/App.tsx
+++ b/src/App.tsx
@@ -1,3 +1,8 @@
+export function App({ value }: { value: any }) {
+  console.log(value)
+  return <div dangerouslySetInnerHTML={{ __html: value }} />
+}
`;

  const result = reviewDiffWithLocalRules(diff, "balanced");
  const rules = result.issues.map((issue) => issue.rule);

  assert.equal(result.riskLevel, "high");
  assert.ok(rules.includes("no-console"));
  assert.ok(rules.includes("no-explicit-any"));
  assert.ok(rules.includes("xss-dangerous-html"));
});

test("test focus adds missing test issue", () => {
  const diff = `diff --git a/src/App.tsx b/src/App.tsx
--- a/src/App.tsx
+++ b/src/App.tsx
@@ -1,2 +1,3 @@
+export const ok = true
`;

  const result = reviewDiffWithLocalRules(diff, "tests");

  assert.ok(result.issues.some((issue) => issue.rule === "missing-tests"));
});
