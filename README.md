# AI Code Review Agent

一个使用 React 构建的代码审查工具：输入 Git diff，实时查看处理进度，并获得结构化的风险和修复建议。

## 技术栈

- React 19
- Vite 6
- Node.js HTTP 服务
- Server-Sent Events 流式进度
- DeepSeek Chat Completions API

## 本地运行

```bash
npm install
npm run dev
```

打开 `http://localhost:3000`。

## 配置 DeepSeek

项目从本地 `.env` 读取以下配置：

```text
DEEPSEEK_API_KEY=你的_key
DEEPSEEK_BASE_URL=https://api.deepseek.com
DEEPSEEK_MODEL=deepseek-v4-pro
```

`.env` 已被 Git 忽略。未配置 `DEEPSEEK_API_KEY` 时，项目会自动使用本地规则引擎。

## 模型观测

每次审查都会在页面展示：

- 实际执行的服务和模型
- 模型完成、本地规则或本地回退状态
- 调用耗时
- 输入、输出和总 Token
- 用于关联服务端日志的请求 ID

服务端只记录请求 ID、模型、状态、耗时和 Token，不记录 API Key 或完整 diff。

## 评估

免费运行本地规则评估：

```bash
npm run eval
```

显式调用 DeepSeek 运行模型评估：

```bash
npm run eval:model
```

模型评估会产生 API 用量。可以先限制用例数量：

```bash
npm run eval:model -- --limit=3
```

报告包含用例通过率、规则召回率、总耗时和总 Token。

## 常用命令

```bash
npm run dev
npm test
npm run build
npm run eval
npm run eval:model
npm start
```

`npm start` 会运行 `dist` 中已构建的 React 页面，因此需要先执行 `npm run build`。
