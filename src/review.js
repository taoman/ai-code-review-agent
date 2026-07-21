export const reviewSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "riskLevel", "issues", "nextActions"],
  properties: {
    summary: {
      type: "string",
      description: "一句话总结本次 diff 的整体风险。",
    },
    riskLevel: {
      type: "string",
      enum: ["low", "medium", "high"],
    },
    issues: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "severity",
          "file",
          "line",
          "title",
          "reason",
          "suggestion",
          "rule",
        ],
        properties: {
          severity: {
            type: "string",
            enum: ["info", "warning", "error"],
          },
          file: { type: "string" },
          line: { type: "integer" },
          title: { type: "string" },
          reason: { type: "string" },
          suggestion: { type: "string" },
          rule: { type: "string" },
        },
      },
    },
    nextActions: {
      type: "array",
      items: { type: "string" },
    },
  },
};

export function reviewDiffWithLocalRules(diff, focus = "balanced") {
  const files = parseChangedFiles(diff);
  const issues = [];

  for (const file of files) {
    for (const change of file.additions) {
      const text = change.text;
      const line = change.line || 1;

      if (/\bconsole\.(log|debug|info)\b/.test(text)) {
        issues.push(
          issue(
            "warning",
            file.path,
            line,
            "调试日志可能泄露到生产环境",
            "新增代码包含 console 调试输出，容易污染日志或暴露运行细节。",
            "删除调试日志，或改用受环境变量控制的日志工具。",
            "no-console",
          ),
        );
      }

      if (/\bany\b/.test(text) && /\.(ts|tsx)$/.test(file.path)) {
        issues.push(
          issue(
            "warning",
            file.path,
            line,
            "新增 any 降低了类型约束",
            "any 会绕过 TypeScript 检查，容易让接口变更和空值问题进入运行时。",
            "替换为明确类型、泛型，或使用 unknown 后进行类型收窄。",
            "no-explicit-any",
          ),
        );
      }

      if (/dangerouslySetInnerHTML/.test(text)) {
        issues.push(
          issue(
            "error",
            file.path,
            line,
            "存在潜在 XSS 风险",
            "dangerouslySetInnerHTML 会直接注入 HTML；如果内容来自用户或外部系统，可能导致脚本注入。",
            "优先使用 React 节点渲染；必须注入时，先进行可靠的 HTML 清洗，并补充安全测试。",
            "xss-dangerous-html",
          ),
        );
      }

      if (/\beval\s*\(|new Function\s*\(/.test(text)) {
        issues.push(
          issue(
            "error",
            file.path,
            line,
            "动态执行代码的风险很高",
            "eval 或 new Function 会执行字符串代码，既有安全风险，也会降低可调试性。",
            "改为显式分支、配置映射，或使用安全的表达式解析器。",
            "no-dynamic-code-execution",
          ),
        );
      }

      if (/eslint-disable|ts-ignore/.test(text)) {
        issues.push(
          issue(
            "warning",
            file.path,
            line,
            "新增静态检查绕过",
            "禁用 lint 或 TypeScript 检查可能掩盖真实缺陷。",
            "说明禁用原因并尽量缩小作用范围；能够修复类型或规则时优先修正。",
            "no-check-bypass",
          ),
        );
      }

      if (/TODO|FIXME/.test(text)) {
        issues.push(
          issue(
            "info",
            file.path,
            line,
            "新增未完成标记",
            "TODO/FIXME 可能表示功能或边界处理尚未完成。",
            "确认是否必须在本次合并前处理；否则关联 issue 并写清上下文。",
            "todo-added",
          ),
        );
      }
    }
  }

  if (focus === "tests" && !diff.match(/(\.test\.|\.spec\.|__tests__)/)) {
    issues.push(
      issue(
        "warning",
        "diff",
        1,
        "未看到测试文件变更",
        "本次 diff 没有明显的测试更新，回归风险无法被自动覆盖。",
        "为核心分支、边界输入和错误状态补充单元测试或组件测试。",
        "missing-tests",
      ),
    );
  }

  const hasError = issues.some((item) => item.severity === "error");
  const hasWarning = issues.some((item) => item.severity === "warning");
  const errorCount = issues.filter((item) => item.severity === "error").length;

  return {
    summary:
      issues.length === 0
        ? "本地规则未发现明显问题，建议继续使用模型审查业务语义。"
        : `发现 ${issues.length} 个需要关注的问题，其中 ${errorCount} 个为高风险问题。`,
    riskLevel: hasError ? "high" : hasWarning ? "medium" : "low",
    issues,
    nextActions: buildNextActions(issues),
  };
}

function parseChangedFiles(diff) {
  const files = [];
  let current = null;
  let newLine = 0;

  for (const rawLine of diff.split(/\r?\n/)) {
    if (rawLine.startsWith("diff --git ")) {
      const match = rawLine.match(/ b\/(.+)$/);
      current = {
        path: match ? match[1] : "unknown",
        additions: [],
      };
      files.push(current);
      newLine = 0;
      continue;
    }

    if (!current && rawLine.startsWith("+++ b/")) {
      current = { path: rawLine.slice(6), additions: [] };
      files.push(current);
      continue;
    }

    if (!current) continue;

    if (rawLine.startsWith("@@")) {
      const match = rawLine.match(/\+(\d+)/);
      newLine = match ? Number(match[1]) - 1 : newLine;
      continue;
    }

    if (rawLine.startsWith("+") && !rawLine.startsWith("+++")) {
      newLine += 1;
      current.additions.push({ line: newLine, text: rawLine.slice(1) });
      continue;
    }

    if (!rawLine.startsWith("-")) {
      newLine += 1;
    }
  }

  return files;
}

function issue(severity, file, line, title, reason, suggestion, rule) {
  return { severity, file, line, title, reason, suggestion, rule };
}

function buildNextActions(issues) {
  if (issues.length === 0) {
    return [
      "使用真实模型再审查一次业务语义。",
      "补充至少 3 条代表性评估用例。",
    ];
  }

  const actions = ["优先处理严重级别的问题。"];
  if (issues.some((item) => item.rule === "missing-tests")) {
    actions.push("补充覆盖主要用户路径和边界状态的测试。");
  }
  if (
    issues.some(
      (item) => item.rule.includes("xss") || item.rule.includes("dynamic"),
    )
  ) {
    actions.push("对安全相关修改增加人工复核和回归测试。");
  }
  actions.push("修复后重新提交 diff 给 agent 复审。");
  return actions;
}
