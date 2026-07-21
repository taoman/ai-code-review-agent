const diffInput = document.querySelector("#diffInput");
const focusSelect = document.querySelector("#focus");
const reviewButton = document.querySelector("#reviewButton");
const sampleButton = document.querySelector("#sampleButton");
const runtimeStatus = document.querySelector("#runtimeStatus");
const progressLog = document.querySelector("#progressLog");
const summary = document.querySelector("#summary");
const issueList = document.querySelector("#issueList");
const nextActions = document.querySelector("#nextActions");
const riskLevel = document.querySelector("#riskLevel");

const sampleDiff = `import { defineConfig, ENV } from '../types'

const getDebugEnv = (key: string, fallback: string) => {
  if (typeof window === 'undefined') {
    return fallback
  }

  try {
    const TestDebugEnvConfig = JSON.parse(localStorage.getItem('TestDebugEnvConfig') || '{}')

    return TestDebugEnvConfig?.[key] || fallback
  } catch (error) {
    return fallback
  }
}

export default defineConfig({
  ENV: ENV.test,
  // BASE_API: 'http://172.17.89.232:8030/',
  BASE_API: 'https://customerservice.test.bestpay.net',
  BASE_URL: 'https://h5.test.bestpay.net/subapps/cs-unite-reception-h5',
  MUNE_URL: 'https://h5.test.bestpay.net/subapps/cs-intelligent-plus-h5',
  BBOSS_URL: 'https://bboss.test.bestpay.net',
  CONFIGURATION: {
    host: '172.17.132.95',
    port: '5060',
    fsHost: 'wss://172.17.132.95',
    fsPort: '7443',
  },
  WG_WEBSOCKET: 'wss://172.17.132.95/gateway',
  // test分支这里合并的时候不要动,也不要合并到其他分支
  VOICE_ENV: getDebugEnv('VoicePlus', 'DEV_SI14478592'),
  ONLINE_ENV: getDebugEnv('AuthCore', 'DEV_SI72368128'),
  INTELLIGENT_PLUS: getDebugEnv('IntelligentPlus', 'DEV_SI2026070603'),
  WORK_ORDER_ENV: getDebugEnv('WorkOrder', 'DEV_GROUP_20260706110041'),
})
`

sampleButton.addEventListener("click", () => {
  diffInput.value = sampleDiff;
  diffInput.focus();
});

reviewButton.addEventListener("click", async () => {
  const diff = diffInput.value.trim();
  if (!diff) {
    summary.textContent = "请先粘贴 Git diff。";
    return;
  }

  setLoading(true);
  resetResult();

  try {
    const response = await fetch("/api/review/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diff,
        focus: focusSelect.value,
      }),
    });

    if (!response.ok || !response.body) {
      throw new Error(`请求失败：${response.status}`);
    }

    await readEventStream(response.body);
  } catch (error) {
    addProgress("error", error.message || "审查失败。");
    summary.textContent = "审查失败，请查看服务端日志。";
  } finally {
    setLoading(false);
  }
});

async function readEventStream(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split("\n\n");
    buffer = events.pop() || "";

    for (const rawEvent of events) {
      handleServerEvent(rawEvent);
    }
  }
}

function handleServerEvent(rawEvent) {
  const lines = rawEvent.split("\n");
  const event = lines.find((line) => line.startsWith("event: "))?.slice(7);
  const dataLine = lines.find((line) => line.startsWith("data: "));
  const payload = dataLine ? JSON.parse(dataLine.slice(6)) : {};

  if (event === "progress") {
    addProgress(payload.step, payload.message);
    return;
  }

  if (event === "result") {
    renderResult(payload);
    return;
  }

  if (event === "warning") {
    addProgress("warning", payload.message);
    return;
  }

  if (event === "error") {
    addProgress("error", payload.message);
  }
}

function renderResult(result) {
  summary.textContent = result.summary || "审查完成。";
  riskLevel.textContent = result.riskLevel || "-";
  riskLevel.className = `risk ${result.riskLevel || ""}`;

  issueList.innerHTML = "";
  for (const issue of result.issues || []) {
    const card = document.createElement("article");
    card.className = "issue-card";
    card.innerHTML = `
      <div class="issue-topline">
        <h3 class="issue-title"></h3>
        <span class="severity"></span>
      </div>
      <div class="issue-meta"></div>
      <p class="reason"></p>
      <p class="suggestion"></p>
    `;

    card.querySelector(".issue-title").textContent = issue.title;
    const severity = card.querySelector(".severity");
    severity.textContent = issue.severity;
    severity.classList.add(issue.severity);
    card.querySelector(".issue-meta").textContent = `${issue.file}:${issue.line} · ${issue.rule}`;
    card.querySelector(".reason").textContent = issue.reason;
    card.querySelector(".suggestion").textContent = `建议：${issue.suggestion}`;
    issueList.appendChild(card);
  }

  if (!result.issues?.length) {
    issueList.innerHTML = `<div class="progress-item">没有发现明确问题。</div>`;
  }

  nextActions.innerHTML = "";
  for (const action of result.nextActions || []) {
    const item = document.createElement("li");
    item.textContent = action;
    nextActions.appendChild(item);
  }
}

function resetResult() {
  progressLog.innerHTML = "";
  issueList.innerHTML = "";
  nextActions.innerHTML = "";
  summary.textContent = "正在审查...";
  riskLevel.textContent = "-";
  riskLevel.className = "risk";
}

function addProgress(step, message) {
  const item = document.createElement("div");
  item.className = "progress-item";
  item.textContent = `${step}: ${message}`;
  progressLog.appendChild(item);
}

function setLoading(isLoading) {
  reviewButton.disabled = isLoading;
  sampleButton.disabled = isLoading;
  runtimeStatus.textContent = isLoading ? "Running" : "Ready";
}
