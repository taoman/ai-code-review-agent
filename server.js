import http from "node:http";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  getDeepSeekConfig,
  reviewDiffWithDeepSeek,
} from "./src/deepseek.js";
import { loadDotEnv } from "./src/env.js";
import { reviewDiffWithLocalRules } from "./src/review.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, "dist");
const isDev = process.argv.includes("--dev");

loadDotEnv(path.join(__dirname, ".env"));

const port = Number(
  isDev ? process.env.API_PORT || 3001 : process.env.PORT || 3000,
);

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(
      req.url || "/",
      `http://${req.headers.host || "localhost"}`,
    );

    if (req.method === "POST" && url.pathname === "/api/review/stream") {
      await handleReviewStream(req, res);
      return;
    }

    if (req.method === "GET") {
      await serveStatic(url.pathname, res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    console.error(error);
    if (!res.headersSent) {
      sendJson(res, 500, { error: "Internal server error" });
    } else {
      res.end();
    }
  }
});

server.listen(port, () => {
  const service = isDev ? "API service" : "AI Code Review Agent";
  console.log(`${service} running at http://localhost:${port}`);
});

async function handleReviewStream(req, res) {
  const requestId = randomUUID();
  const startedAt = Date.now();
  const body = await readRequestJson(req);
  const diff = String(body.diff || "").trim();
  const focus = String(body.focus || "balanced");
  const deepSeekConfig = getDeepSeekConfig();

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Request-Id": requestId,
  });

  const send = (event, payload) => {
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  send("progress", { step: "received", message: "已收到 diff，开始预检。" });

  if (!diff) {
    send("error", { message: "请先粘贴 Git diff。" });
    res.end();
    return;
  }

  send("progress", {
    step: "analyzing",
    message: "正在识别文件、变更行和风险模式。",
  });

  if (!deepSeekConfig.apiKey) {
    const result = reviewDiffWithLocalRules(diff, focus);
    const meta = createReviewMeta({
      requestId,
      provider: "Local",
      model: "local-rules",
      status: "local",
      durationMs: Date.now() - startedAt,
    });

    send("progress", {
      step: "local",
      message: "未配置 DeepSeek API Key，使用本地规则引擎生成结果。",
    });
    send("meta", meta);
    send("result", result);
    logReview(meta);
    res.end();
    return;
  }

  send("meta", {
    requestId,
    provider: "DeepSeek",
    model: deepSeekConfig.model,
    status: "running",
    durationMs: null,
    usage: null,
  });

  try {
    send("progress", {
      step: "model",
      message: `正在调用 ${deepSeekConfig.model} 进行结构化代码审查。`,
    });

    const modelResponse = await reviewDiffWithDeepSeek(
      diff,
      focus,
      deepSeekConfig,
    );
    const meta = createReviewMeta({
      requestId,
      provider: "DeepSeek",
      model: modelResponse.model || deepSeekConfig.model,
      status: "success",
      durationMs: Date.now() - startedAt,
      usage: modelResponse.usage,
    });

    send("meta", meta);
    send("result", modelResponse.result);
    logReview(meta);
  } catch (error) {
    const fallback = reviewDiffWithLocalRules(diff, focus);
    const safeError = describeModelError(error);
    const meta = createReviewMeta({
      requestId,
      provider: "DeepSeek",
      model: deepSeekConfig.model,
      status: "fallback",
      durationMs: Date.now() - startedAt,
      fallbackReason: safeError,
    });

    fallback.summary = `${fallback.summary} DeepSeek 调用失败，已回退到本地规则引擎。`;
    send("progress", {
      step: "fallback",
      message: "DeepSeek 调用失败，已回退到本地规则引擎。",
    });
    send("meta", meta);
    send("result", fallback);
    send("warning", { message: safeError });
    logReview(meta);
  } finally {
    res.end();
  }
}

function createReviewMeta({
  requestId,
  provider,
  model,
  status,
  durationMs,
  usage = null,
  fallbackReason = null,
}) {
  return {
    requestId,
    provider,
    model,
    status,
    durationMs,
    usage,
    fallbackReason,
    completedAt: new Date().toISOString(),
  };
}

function logReview(meta) {
  const tokenCount = meta.usage?.totalTokens ?? "-";
  console.log(
    [
      "[review]",
      `id=${meta.requestId}`,
      `provider=${meta.provider}`,
      `model=${meta.model}`,
      `status=${meta.status}`,
      `durationMs=${meta.durationMs}`,
      `tokens=${tokenCount}`,
    ].join(" "),
  );
}

function describeModelError(error) {
  const status = Number(error?.status);
  const statusText = Number.isFinite(status) ? `HTTP ${status}` : "请求异常";
  const message = String(error?.message || "DeepSeek request failed")
    .replace(/sk-[A-Za-z0-9_-]+/g, "[REDACTED]")
    .replace(/\s+/g, " ")
    .slice(0, 180);
  return `${statusText}：${message}`;
}

async function serveStatic(pathname, res) {
  const requestedPath =
    pathname === "/"
      ? "index.html"
      : decodeURIComponent(pathname).replace(/^\/+/, "");
  let filePath = resolveInsideDist(requestedPath);

  if (!(await isFile(filePath)) && !path.extname(requestedPath)) {
    filePath = resolveInsideDist("index.html");
  }

  if (!(await isFile(filePath))) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }

  const contentTypes = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
  };
  const contentType =
    contentTypes[path.extname(filePath).toLowerCase()] ||
    "application/octet-stream";

  res.writeHead(200, { "Content-Type": contentType });
  res.end(await readFile(filePath));
}

function resolveInsideDist(relativePath) {
  const filePath = path.resolve(distDir, relativePath);
  const relative = path.relative(distDir, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return filePath;
}

async function isFile(filePath) {
  if (!filePath || !existsSync(filePath)) return false;
  try {
    return (await stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function readRequestJson(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(payload));
}
