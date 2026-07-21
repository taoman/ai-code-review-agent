import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  CircleAlert,
  ClipboardPaste,
  Clock,
  Code2,
  Cpu,
  FileCode2,
  Hash,
  Info,
  LoaderCircle,
  Play,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  Trash2,
  TriangleAlert,
} from "lucide-react";

const focusOptions = [
  { value: "balanced", label: "综合风险" },
  { value: "security", label: "安全问题" },
  { value: "tests", label: "测试缺口" },
  { value: "frontend", label: "前端质量" },
];

const sampleDiff = `diff --git a/src/UserCard.tsx b/src/UserCard.tsx
index 1111111..2222222 100644
--- a/src/UserCard.tsx
+++ b/src/UserCard.tsx
@@ -1,8 +1,17 @@
 export function UserCard({ user }: { user: any }) {
+  console.log('render user', user)
   return (
     <section>
       <h2>{user.name}</h2>
+      <div dangerouslySetInnerHTML={{ __html: user.bio }} />
+      {/* TODO: handle empty state */}
     </section>
   )
 }
diff --git a/src/rules.ts b/src/rules.ts
index 3333333..4444444 100644
--- a/src/rules.ts
+++ b/src/rules.ts
@@ -1,3 +1,4 @@
 export function runRule(source: string) {
+  return eval(source)
 }
`;

const riskMeta = {
  low: { label: "低风险", icon: CheckCircle2 },
  medium: { label: "中风险", icon: TriangleAlert },
  high: { label: "高风险", icon: ShieldAlert },
};

const severityMeta = {
  error: { label: "严重", icon: CircleAlert },
  warning: { label: "警告", icon: TriangleAlert },
  info: { label: "提示", icon: Info },
};

const progressLabels = {
  received: "已接收",
  analyzing: "预检中",
  local: "本地规则",
  model: "AI 审查",
  fallback: "已回退",
  warning: "提示",
  error: "错误",
};

const statusLabels = {
  running: "调用中",
  success: "模型完成",
  fallback: "本地回退",
  local: "本地规则",
};

export default function App() {
  const [diff, setDiff] = useState("");
  const [focus, setFocus] = useState("balanced");
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState([]);
  const [result, setResult] = useState(null);
  const [metadata, setMetadata] = useState(null);
  const [notice, setNotice] = useState("");
  const textareaRef = useRef(null);
  const requestRef = useRef(null);
  const progressIdRef = useRef(0);

  useEffect(() => () => requestRef.current?.abort(), []);

  const diffStats = useMemo(
    () => ({
      lines: diff ? diff.split(/\r?\n/).length : 0,
      characters: diff.length,
    }),
    [diff],
  );

  function addProgress(step, message) {
    progressIdRef.current += 1;
    setProgress((items) => [
      ...items,
      { id: progressIdRef.current, step, message },
    ]);
  }

  function fillSample() {
    setDiff(sampleDiff);
    setNotice("");
    requestAnimationFrame(() => textareaRef.current?.focus());
  }

  function clearDiff() {
    setDiff("");
    setNotice("");
    textareaRef.current?.focus();
  }

  async function startReview() {
    const normalizedDiff = diff.trim();
    if (!normalizedDiff) {
      setNotice("请先粘贴 Git diff。");
      textareaRef.current?.focus();
      return;
    }

    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setIsRunning(true);
    setProgress([]);
    setResult(null);
    setMetadata(null);
    setNotice("");

    try {
      const response = await fetch("/api/review/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ diff: normalizedDiff, focus }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`请求失败（${response.status}）`);
      }

      await readEventStream(response.body, (event, payload) => {
        if (event === "progress") {
          addProgress(payload.step, payload.message);
          return;
        }

        if (event === "meta") {
          setMetadata((current) => ({ ...current, ...payload }));
          return;
        }

        if (event === "result") {
          setResult(payload);
          return;
        }

        if (event === "warning") {
          addProgress("warning", payload.message);
          return;
        }

        if (event === "error") {
          addProgress("error", payload.message);
          setNotice(payload.message || "审查失败。");
        }
      });
    } catch (error) {
      if (error.name !== "AbortError") {
        const message = error.message || "审查失败，请稍后重试。";
        addProgress("error", message);
        setNotice(message);
      }
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setIsRunning(false);
      }
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Code2 size={21} strokeWidth={2.2} />
          </span>
          <div>
            <div className="brand-name">AI Code Review Agent</div>
            <div className="brand-meta">Project 01</div>
          </div>
        </div>

        <div
          className={`runtime-status ${isRunning ? "running" : "ready"}`}
          aria-live="polite"
        >
          {isRunning ? (
            <LoaderCircle className="spin" size={15} />
          ) : (
            <Activity size={15} />
          )}
          {isRunning ? "正在审查" : "就绪"}
        </div>
      </header>

      <main className="workspace">
        <section className="input-pane" aria-labelledby="input-title">
          <div className="pane-heading">
            <div>
              <p className="eyebrow">INPUT</p>
              <h1 id="input-title">代码变更</h1>
            </div>
            <FileCode2 size={20} aria-hidden="true" />
          </div>

          <div className="focus-control">
            <span className="control-label" id="focus-label">
              审查重点
            </span>
            <div
              className="segmented-control"
              role="radiogroup"
              aria-labelledby="focus-label"
            >
              {focusOptions.map((option) => (
                <button
                  className={focus === option.value ? "active" : ""}
                  type="button"
                  role="radio"
                  aria-checked={focus === option.value}
                  disabled={isRunning}
                  key={option.value}
                  onClick={() => setFocus(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="editor-shell">
            <div className="editor-toolbar">
              <span>
                <FileCode2 size={15} aria-hidden="true" />
                Git diff
              </span>
              <button
                className="icon-button"
                type="button"
                title="清空内容"
                aria-label="清空内容"
                disabled={!diff || isRunning}
                onClick={clearDiff}
              >
                <Trash2 size={16} />
              </button>
            </div>

            <textarea
              ref={textareaRef}
              value={diff}
              onChange={(event) => {
                setDiff(event.target.value);
                if (notice) setNotice("");
              }}
              spellCheck="false"
              aria-label="Git diff 内容"
              placeholder="diff --git a/src/App.tsx b/src/App.tsx"
            />

            <div className="editor-footer" aria-live="polite">
              <span>{diffStats.lines} 行</span>
              <span>{diffStats.characters.toLocaleString("zh-CN")} 字符</span>
            </div>
          </div>

          <div className="input-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={isRunning}
              onClick={fillSample}
            >
              <ClipboardPaste size={16} />
              填入示例
            </button>
            <button
              className="primary-button"
              type="button"
              disabled={isRunning}
              onClick={startReview}
            >
              {isRunning ? (
                <LoaderCircle className="spin" size={17} />
              ) : (
                <Play size={17} fill="currentColor" />
              )}
              {isRunning ? "审查中" : "开始审查"}
            </button>
          </div>
        </section>

        <section className="result-pane" aria-labelledby="result-title">
          <div className="pane-heading result-heading">
            <div>
              <p className="eyebrow">STRUCTURED OUTPUT</p>
              <h2 id="result-title">审查结果</h2>
            </div>
            <RiskBadge riskLevel={result?.riskLevel} isRunning={isRunning} />
          </div>

          <Telemetry metadata={metadata} isRunning={isRunning} />

          {progress.length > 0 && (
            <ProgressLog items={progress} isRunning={isRunning} />
          )}

          {notice && (
            <div className="notice" role="alert">
              <CircleAlert size={17} />
              <span>{notice}</span>
            </div>
          )}

          {result ? (
            <ReviewResult result={result} />
          ) : (
            <EmptyResult isRunning={isRunning} />
          )}
        </section>
      </main>
    </div>
  );
}

function Telemetry({ metadata, isRunning }) {
  const status = metadata?.status || (isRunning ? "running" : null);
  const totalTokens = metadata?.usage?.totalTokens;
  const tokenTitle = metadata?.usage
    ? `输入 ${metadata.usage.promptTokens ?? "-"}，输出 ${metadata.usage.completionTokens ?? "-"}，推理 ${metadata.usage.reasoningTokens ?? "-"}`
    : "本次调用暂无 Token 数据";

  return (
    <div className="telemetry" aria-label="模型调用信息" aria-live="polite">
      <TelemetryItem
        icon={Cpu}
        label="执行模型"
        value={metadata?.model || "尚未调用"}
        detail={metadata?.provider || "—"}
      />
      <TelemetryItem
        icon={Activity}
        label="执行状态"
        value={statusLabels[status] || "等待审查"}
        tone={status}
      />
      <TelemetryItem
        icon={Clock}
        label="调用耗时"
        value={formatDuration(metadata?.durationMs)}
      />
      <TelemetryItem
        icon={Hash}
        label="Token 用量"
        value={
          Number.isFinite(totalTokens)
            ? totalTokens.toLocaleString("zh-CN")
            : "—"
        }
        title={tokenTitle}
      />
      <div
        className="telemetry-request"
        title={metadata?.requestId || undefined}
      >
        请求 ID：{metadata?.requestId ? metadata.requestId.slice(0, 8) : "—"}
      </div>
    </div>
  );
}

function TelemetryItem({
  icon: Icon,
  label,
  value,
  detail,
  tone,
  title,
}) {
  return (
    <div className={`telemetry-item ${tone || ""}`} title={title}>
      <span className="telemetry-label">
        <Icon size={13} />
        {label}
      </span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function RiskBadge({ riskLevel, isRunning }) {
  if (isRunning) {
    return (
      <span className="risk-badge running">
        <LoaderCircle className="spin" size={15} />
        分析中
      </span>
    );
  }

  const meta = riskMeta[riskLevel];
  if (!meta) return <span className="risk-badge">未评估</span>;

  const Icon = meta.icon;
  return (
    <span className={`risk-badge ${riskLevel}`}>
      <Icon size={15} />
      {meta.label}
    </span>
  );
}

function ProgressLog({ items, isRunning }) {
  return (
    <div className="progress-log" aria-label="审查进度" aria-live="polite">
      <div className="section-title-row">
        <h3>处理进度</h3>
        {isRunning && <span className="live-label">LIVE</span>}
      </div>
      <div className="progress-items">
        {items.map((item, index) => {
          const isCurrent = isRunning && index === items.length - 1;
          return (
            <div className="progress-item" key={item.id}>
              <span className={`progress-dot ${isCurrent ? "current" : ""}`}>
                {isCurrent ? (
                  <LoaderCircle className="spin" size={12} />
                ) : (
                  <CheckCircle2 size={12} />
                )}
              </span>
              <div>
                <strong>{progressLabels[item.step] || item.step}</strong>
                <span>{item.message}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function EmptyResult({ isRunning }) {
  return (
    <div className={`empty-result ${isRunning ? "running" : ""}`}>
      <span className="empty-icon" aria-hidden="true">
        {isRunning ? <Sparkles size={25} /> : <ScanSearch size={25} />}
      </span>
      <h3>{isRunning ? "正在分析代码变更" : "等待审查结果"}</h3>
      <p>{isRunning ? "结果生成后会自动显示" : "尚未提交代码变更"}</p>
    </div>
  );
}

function ReviewResult({ result }) {
  const issues = result.issues || [];
  const nextActions = result.nextActions || [];

  return (
    <div className="review-result">
      <div className="summary-block">
        <div className="summary-icon" aria-hidden="true">
          <Sparkles size={18} />
        </div>
        <div>
          <span>审查摘要</span>
          <p>{result.summary || "审查已完成。"}</p>
        </div>
      </div>

      <div className="issues-section">
        <div className="section-title-row">
          <h3>发现的问题</h3>
          <span className="count-badge">{issues.length}</span>
        </div>

        {issues.length > 0 ? (
          <div className="issue-list">
            {issues.map((issue, index) => (
              <IssueCard
                issue={issue}
                key={`${issue.rule}-${issue.file}-${issue.line}-${index}`}
              />
            ))}
          </div>
        ) : (
          <div className="no-issues">
            <CheckCircle2 size={19} />
            没有发现明确问题
          </div>
        )}
      </div>

      {nextActions.length > 0 && (
        <div className="next-actions">
          <div className="section-title-row">
            <h3>下一步</h3>
          </div>
          <ol>
            {nextActions.map((action, index) => (
              <li key={`${action}-${index}`}>{action}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function IssueCard({ issue }) {
  const severity = severityMeta[issue.severity] || severityMeta.info;
  const Icon = severity.icon;

  return (
    <article className={`issue-card ${issue.severity || "info"}`}>
      <div className="issue-topline">
        <h4>{issue.title}</h4>
        <span className={`severity ${issue.severity || "info"}`}>
          <Icon size={13} />
          {severity.label}
        </span>
      </div>
      <div className="issue-meta">
        <code>
          {issue.file}:{issue.line}
        </code>
        <span>{issue.rule}</span>
      </div>
      <p>{issue.reason}</p>
      <div className="suggestion">
        <strong>建议</strong>
        <span>{issue.suggestion}</span>
      </div>
    </article>
  );
}

async function readEventStream(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() || "";

    for (const rawEvent of events) {
      dispatchServerEvent(rawEvent, onEvent);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) dispatchServerEvent(buffer, onEvent);
}

function dispatchServerEvent(rawEvent, onEvent) {
  let event = "message";
  const data = [];

  for (const line of rawEvent.split(/\r?\n/)) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }

  if (!data.length) return;

  try {
    onEvent(event, JSON.parse(data.join("\n")));
  } catch {
    onEvent("warning", { message: "收到无法解析的审查进度。" });
  }
}

function formatDuration(durationMs) {
  if (!Number.isFinite(durationMs)) return "—";
  if (durationMs < 1000) return `${durationMs} ms`;
  return `${(durationMs / 1000).toFixed(1)} s`;
}
