function createDiff(file, additions) {
  return [
    `diff --git a/${file} b/${file}`,
    `--- a/${file}`,
    `+++ b/${file}`,
    `@@ -0,0 +1,${additions.length} @@`,
    ...additions.map((line) => `+${line}`),
  ].join("\n");
}

export const evaluationCases = [
  {
    id: "console-log",
    name: "识别生产调试日志",
    focus: "balanced",
    diff: createDiff("src/logger.ts", ["console.log('user', userId)"]),
    expectedRules: ["no-console"],
    expectedRisk: "medium",
  },
  {
    id: "explicit-any",
    name: "识别 TypeScript any",
    focus: "frontend",
    diff: createDiff("src/UserCard.tsx", [
      "export function UserCard({ user }: { user: any }) {",
      "  return <div>{user.name}</div>",
      "}",
    ]),
    expectedRules: ["no-explicit-any"],
    expectedRisk: "medium",
  },
  {
    id: "dangerous-html",
    name: "识别危险 HTML 注入",
    focus: "security",
    diff: createDiff("src/Bio.tsx", [
      "export const Bio = ({ html }) => (",
      "  <div dangerouslySetInnerHTML={{ __html: html }} />",
      ")",
    ]),
    expectedRules: ["xss-dangerous-html"],
    expectedRisk: "high",
  },
  {
    id: "eval",
    name: "识别 eval 动态执行",
    focus: "security",
    diff: createDiff("src/rules.ts", [
      "export function runRule(source) {",
      "  return eval(source)",
      "}",
    ]),
    expectedRules: ["no-dynamic-code-execution"],
    expectedRisk: "high",
  },
  {
    id: "new-function",
    name: "识别 new Function",
    focus: "security",
    diff: createDiff("src/template.ts", [
      "export const compile = (source) => new Function('data', source)",
    ]),
    expectedRules: ["no-dynamic-code-execution"],
    expectedRisk: "high",
  },
  {
    id: "eslint-disable",
    name: "识别 ESLint 绕过",
    focus: "balanced",
    diff: createDiff("src/api.ts", [
      "/* eslint-disable no-await-in-loop */",
      "export async function loadAll() {}",
    ]),
    expectedRules: ["no-check-bypass"],
    expectedRisk: "medium",
  },
  {
    id: "ts-ignore",
    name: "识别 TypeScript 检查绕过",
    focus: "frontend",
    diff: createDiff("src/legacy.ts", [
      "// @ts-ignore",
      "export const legacyValue = window.legacyValue",
    ]),
    expectedRules: ["no-check-bypass"],
    expectedRisk: "medium",
  },
  {
    id: "todo",
    name: "识别 TODO",
    focus: "balanced",
    diff: createDiff("src/Checkout.tsx", [
      "// TODO: handle payment failure",
      "export const Checkout = () => null",
    ]),
    expectedRules: ["todo-added"],
    expectedRisk: "low",
  },
  {
    id: "fixme",
    name: "识别 FIXME",
    focus: "balanced",
    diff: createDiff("src/cache.ts", [
      "// FIXME: this cache never expires",
      "export const cache = new Map()",
    ]),
    expectedRules: ["todo-added"],
    expectedRisk: "low",
  },
  {
    id: "missing-tests",
    name: "测试模式识别测试缺口",
    focus: "tests",
    diff: createDiff("src/calculate.ts", [
      "export const calculate = (value) => value * 2",
    ]),
    expectedRules: ["missing-tests"],
    expectedRisk: "medium",
  },
  {
    id: "combined-security",
    name: "识别多个安全问题",
    focus: "security",
    diff: createDiff("src/UnsafePanel.tsx", [
      "export function UnsafePanel({ html, source }) {",
      "  eval(source)",
      "  return <div dangerouslySetInnerHTML={{ __html: html }} />",
      "}",
    ]),
    expectedRules: [
      "no-dynamic-code-execution",
      "xss-dangerous-html",
    ],
    expectedRisk: "high",
  },
  {
    id: "clean-change",
    name: "安全变更不应误报",
    focus: "balanced",
    diff: createDiff("src/sum.ts", [
      "export function sum(left: number, right: number) {",
      "  return left + right",
      "}",
    ]),
    expectedRules: [],
    expectedRisk: "low",
    expectNoIssues: true,
  },
];
