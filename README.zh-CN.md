<div align="center">

[English](README.md) | 简体中文

<img src="web/public/favicon.svg" width="96" height="96" alt="Ocra Cloud icon">

# Ocra Cloud

**开源、可自托管的 AI 代码审查控制台与 BYOK 模型网关，支持 GitHub 与 GitLab。**

[![在线演示](https://img.shields.io/badge/demo-在线演示-blue)](https://app.ocracloud.com/demo)
[![GitHub stars](https://img.shields.io/github/stars/ocrahq/ocra-cloud?style=flat)](https://github.com/ocrahq/ocra-cloud/stargazers)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![部署方式: Docker Compose · Node · Workers](https://img.shields.io/badge/deploy-Docker%20Compose%20%C2%B7%20Node%20%C2%B7%20Workers-lightgrey)](#自托管快速开始)
[![ocracloud.com](https://img.shields.io/badge/site-ocracloud.com-black)](https://ocracloud.com)
[![CI](https://github.com/ocrahq/ocra-cloud/actions/workflows/ci.yml/badge.svg)](https://github.com/ocrahq/ocra-cloud/actions/workflows/ci.yml)

[在线演示](https://app.ocracloud.com/demo) · [官网](https://ocracloud.com) · [用户手册](https://ocracloud.com/zh/docs/cloud) · [自托管快速开始](#自托管快速开始) · [为什么选择 Ocra Cloud](#为什么选择-ocra-cloud) · [核心功能](#核心功能) · [架构概览](#架构概览) · [安全与隐私](#安全与隐私) · [参与贡献](#参与贡献)

</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/inbox-dark.webp">
    <img src="docs/images/inbox.webp" alt="Ocra Cloud 统一 PR 收件箱界面，按仓库分组展示代码审查结论、CI 状态和快捷键。">
  </picture>
  <br><sub>跨仓库统一 PR 收件箱与实时审查状态 · <a href="https://app.ocracloud.com/demo">无需登录直接体验在线演示</a></sub>
</p>

**Ocra Cloud** 是 [Ocra 多智能体 AI 代码审查引擎](https://github.com/ocrahq/Open-CR-Agent) 的开源控制台、BYOK 模型网关与自动审查服务端。

如果只想零服务器接入代码审查，[Ocra CLI 与 GitHub Action](https://github.com/ocrahq/Open-CR-Agent) 可直接在本机或 CI 中独立运行，无需任何 Cloud 账号。当团队需要统一的 PR 审查收件箱、免配置 workflow 的自动审查、加密的 BYOK 模型网关，或希望在 GitHub Enterprise / 自建 GitLab 旁私有部署时，再部署 **Ocra Cloud**。

> **免登录在线演示：** 打开 [app.ocracloud.com/demo](https://app.ocracloud.com/demo)，直接在浏览器中体验完整的 PR 审查流程、变更导览、代码行锚定问题与一键提交修复——无需登录、无需克隆仓库，也不消耗任何模型 API 调用。

## 为什么选择 Ocra Cloud

- **自托管优先，几分钟启动：** 一条 `docker compose up -d` 即可拉起 Postgres、Ocra Cloud 服务与自动配置 TLS 的 Caddy，并提供浏览器向导式首次配置，无需手写繁琐配置文件。
- **CLI 与 GitHub Action 完全独立：** 个人与小团队可继续独立使用 `ocra review` 或 GitHub Action；需要集中审查记录、自动审查与成本管控时再接入 Ocra Cloud。
- **零 Workflow 自动审查：** 接入 GitHub App 或 GitLab Webhook 后，已纳管仓库即可自动触发 PR / MR 审查，无需在每个仓库里重复维护 CI workflow 和模型密钥。
- **加密 BYOK 模型网关，不记录 Prompt：** 模型密钥静态加密存储，CLI 与 Runner 永远接触不到原始密钥；网关转发请求与响应时不记录正文，仅通过[用量账本](docs/usage-reconciliation.md)统计 Token 与预估费用。
- **适配企业内部基础设施：** 支持 GitHub.com、GitHub Enterprise Server、GitLab.com 以及[自建 GitLab](docs/gitlab.md)，内置 OIDC/SSO 登录、企业自签 CA 与代理、`SIGN_IN_ALLOW` 准入控制以及内部 OpenAI / Anthropic 兼容模型端点。

## 自托管快速开始

使用 Docker Compose 在单机一键启动 Postgres、Ocra Cloud 服务与 Caddy（自动 TLS）：

```sh
git clone https://github.com/ocrahq/ocra-cloud.git
cd ocra-cloud/selfhost
docker compose up -d
```

首次启动会自动生成主密钥、会话密钥与 Postgres 密码，执行数据库迁移并在 `https://localhost` 提供服务。如需绑定自定义域名，启动前复制 `selfhost/.env.example` 为 `selfhost/.env` 并设置 `OCRA_DOMAIN` 与 `OCRA_TLS`。

1. **获取首次配置验证码：**

   ```sh
   docker compose exec ocra node dist/setup-code.mjs
   ```

2. **在浏览器完成引导配置：** 访问 `https://localhost`（或 `https://<OCRA_DOMAIN>/setup`），依次配置网络/CA、登录方式（GitHub App 或 OIDC）、代码托管平台与模型端点；每一步保存前都会实测连通性。

3. **连接 `ocra` CLI（可选）：**

   ```sh
   export OCRA_CLOUD_URL=https://ocra.example.com
   ocra login
   ocra review
   ```

更多部署与运维文档：

- [自托管指南](docs/self-hosting.md) — 环境变量、备份恢复（`backup.sh` / `restore.sh`）、升级（`upgrade.sh`）、OIDC、企业模型与独立 Docker / Node 运行
- [自建 GitLab 指南](docs/gitlab.md) — GitLab OAuth/OIDC、项目级 Bot Token、群组自动纳管与企业 CA
- [远程 Runner 指南](docs/runner.md) — 在独立机器上通过出站 HTTPS 运行审查 Worker
- [密钥轮换指南](docs/rotation.md) — 主密钥轮换与已存储模型密钥重新封装

## 核心功能

### 精准锚定问题与一键提交修复

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/finding-dark.webp">
    <img src="docs/images/finding.webp" alt="Ocra Cloud PR Diff 视图，展示精准锚定到代码行的严重问题及一键 Commit fix 按钮。">
  </picture>
  <br><sub>问题锚定到引用的源码行，支持控制台一键提交修复</sub>
</p>

- 在 Diff 旁同步查看结构化变更导览、严重级别标签与代码行锚定问题。
- 直接在控制台一键提交单个修复，或勾选多个修复合并为一次提交（`Commit fix` / `Commit with others`）。
- 支持标记已修复或忽略、合入前检查（pre-merge checks）、Bot 辅助修复与 `@ocra-cloud` 评论区问答。
- 全键盘操作收件箱与 PR 页面（`j`/`k`、`Enter`、`o`、`u`、`/`、`r`），内置全局搜索（支持 `#123` 与 `owner/repo#123` 快速跳转）。

### 审查历史、用量与成本可视化

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/reviews-dark.webp">
    <img src="docs/images/reviews.webp" alt="Ocra Cloud 审查历史面板，展示审查次数、发现问题数、Token 消耗及各 PR 记录。">
  </picture>
  <br><sub>跨仓库查看审查历史、严重级别分布、耗时与 Token 用量</sub>
</p>

- 按 7 / 30 / 90 天统计审查次数、各级别问题数、未完成审查、耗时与 Token 消耗。
- 查看实时运行中的审查任务，并支持与模型厂商账单导出对账（[docs/usage-reconciliation.md](docs/usage-reconciliation.md)）。
- 提供基于游标分页的账户审计日志（`GET /api/audit`），记录登录、Token 创建、Webhook 轮换与仓库纳管变更，不记录任何密钥。

### 零 Workflow 自动审查

- 在控制台按单个、批量或 GitLab 群组自动纳管仓库，开启自动审查后监听 PR / MR 事件自动排队执行。
- Runner 在隔离临时目录克隆代码、使用单仓库作用域 Token 与临时网关会话运行内置 `ocra` CLI、回传结果并立即清理目录，绝不执行被审查仓库中的代码。
- 自托管 Node 服务可本机直接运行审查，也可水平扩展至多台仅需出站 HTTPS 的[远程 Runner](docs/runner.md)。

### 支持 GitHub、GitHub Enterprise 与自建 GitLab

- 支持 GitHub、GitHub Enterprise Server 或任意 OpenID Connect 身份源（GitLab、Keycloak、Okta、Azure AD）。
- 支持 `SIGN_IN_ALLOW`（`org:`、`user:`、`domain:`、`group:`）登录白名单、企业自签 CA（`NODE_EXTRA_CA_CERTS` 或向导页粘贴）及 HTTP 代理（`HTTPS_PROXY`、`NO_PROXY`）。
- 支持 Anthropic、OpenAI、Gemini、OpenRouter 以及企业内部 OpenAI / Anthropic 兼容端点（配置 `MODEL_ENDPOINTS` 并设置 `BUILTIN_PROVIDERS=off` 即可确保所有流量留在内网）。

## 架构概览

```mermaid
flowchart LR
  User["浏览器 / ocra CLI"] --> Server["Ocra Cloud API 与控制台<br/>(Hono + React)"]
  Platforms["GitHub / GitLab<br/>Webhooks 与 API"] <--> Server
  Server --> DB[("Postgres / libSQL（自托管）<br/>或 D1（Cloudflare Workers）")]
  Server --> Gateway["BYOK 模型网关<br/>（密钥加密、不记 Prompt）"]
  Gateway --> Models["Anthropic / OpenAI /<br/>Gemini / 企业内部模型"]
  Server --> Runners["审查 Runner<br/>（本机 Node 或远程 Runner）"]
  Runners --> Engine["内置 Ocra CLI"]
  Engine --> Gateway
```

### 运行模式对比

| 使用路径 | 工作方式 |
|---|---|
| **独立使用 CLI 或 GitHub Action** | 审查引擎直接在本机或 CI Runner 上运行，无需部署 Ocra Cloud。 |
| **CLI 登录自托管 / Cloud 实例（`ocra login`）** | 审查仍在本地运行；配置走网关时模型调用经由服务端使用已存密钥转发。默认仅上传计数与元数据，问题明细与引用代码需显式开启。 |
| **自动审查（Auto review）** | 平台 Webhook 为已开启自动审查的仓库入队任务，Runner 克隆仓库并运行内置 Ocra CLI，服务端通过 Bot 发布审查结果。 |
| **自托管部署（推荐）** | Node 服务运行同一套 Hono API 与 React 控制台，搭配 Postgres 或 libSQL（SQLite），可本机执行审查或交由[远程 Runner](docs/runner.md)。Docker Compose 预置 Postgres、Caddy 与向导式初始化。 |
| **Cloudflare Workers 部署** | 同一套 Hono API 与 React 控制台运行在 Cloudflare Workers + D1，通过 Durable Object 推送实时收件箱状态，并将审查任务分发给[远程 Runner](docs/runner.md)。 |

<details>
<summary>仓库目录结构</summary>

分层约束及对应自动化检查详见 [docs/architecture.md](docs/architecture.md)。

| 路径 | 说明 |
|---|---|
| `src/app.ts` | `/api` 下的 Hono API，各运行宿主共用：`createApp(openDb)` |
| `src/node/` | 自托管 Node 服务端（Postgres 或 libSQL/SQLite）、内存或数据库限流与静态资源托管（`docs/self-hosting.md`、`Dockerfile`） |
| `src/index.ts` | Cloudflare Worker 入口：D1、限流绑定、每日数据清理、每小时维护任务与实时收件箱 Durable Object |
| `src/auto-review/` | 自动审查任务队列、服务端任务处理（`work.ts`）与远程 Runner API（`runner-api.ts`）；Runner 实现在 `src/node/review-runner.ts` 与 `src/node/runner.ts` |
| `src/db/client.ts` | `Db`：统一封装 D1、libSQL 与 Postgres 的查询接口 |
| `src/db/schema/` | 数据库表定义（Drizzle，同时生成 SQLite/D1 与 Postgres 迁移） |
| `src/db/scoped.ts` | 账户隔离数据访问层，所有查询强制按账户过滤 |
| `src/shared/` | 服务端与前端共享的领域类型与工具（不含 Drizzle/zod，由 `test/shared-boundary.test.ts` 强制校验） |
| `src/audit-log.ts` | `GET /api/audit` 账户审计日志 |
| `src/search.ts` | `GET /api/search` 控制台全局搜索 |
| `migrations/`, `migrations-pg/` | 由 `npm run db:generate` 同步生成的 D1/SQLite 与 Postgres 迁移文件 |
| `web/` | React + Vite Web 控制台源码（构建输出至 `web/dist`） |
| `selfhost/` | Docker Compose 部署编排（Postgres、Ocra Cloud、Caddy）及备份升级脚本 |
| `test/`, `test-node/`, `test-pg/` | 基于 workerd 本地 D1、PGlite Postgres 与 Node 服务端的完整测试套件 |
| `scripts/` | 运维脚本（`rewrap-master-key.ts`、`bind-provider-keys.ts`） |

</details>

## 安全与隐私

- **严格账户隔离：** 所有账户数据读写均通过 `src/db/scoped.ts` 中的 `scoped()` 进行，由 `test/isolation.test.ts` 与 `test/shared-boundary.test.ts` 强制保障。
- **密钥加密、零 Prompt 日志：** 模型密钥与平台 Bot Token 使用 `MASTER_KEY` 静态加密存储（支持无停机轮换，见 [docs/rotation.md](docs/rotation.md)）；网关透传模型请求与响应，绝不记录正文。
- **可配置保留周期：** 每日定时清理超出 `RETENTION_DAYS` 的历史记录（默认 90 天，自托管支持 30–3650 天）。
- **设计与隐私文档：** [隐私与数据策略](https://app.ocracloud.com/privacy) · [架构与分层检查](docs/architecture.md) · [ADR-0024](https://github.com/ocrahq/Open-CR-Agent/blob/main/docs/adr/0024-ocra-cloud.md) · [ADR-0046](https://github.com/ocrahq/Open-CR-Agent/blob/main/docs/adr/0046-hosted-review-runner.md)

## 使用边界与说明

- **在线演示 vs. 团队生产部署：** [app.ocracloud.com/demo](https://app.ocracloud.com/demo) 在浏览器中回放示例审查数据，无需登录。`app.ocracloud.com` 早期体验实例目前运行在 Cloudflare Workers Free Plan 上并设有严格配额上限（见 `wrangler.jsonc`）；团队或生产使用推荐通过 Docker Compose 自托管，或直接使用 [Ocra CLI / GitHub Action](https://github.com/ocrahq/Open-CR-Agent)。
- **Cloudflare Workers 不直接克隆仓库：** Worker 部署模式通过[远程 Runner](docs/runner.md) 执行代码克隆与 CLI 审查；自托管 Node 服务既可本机运行审查，也可接入远程 Runner。
- **SQLite 与 Postgres 选择：** SQLite（libSQL）适合快速试用；正式自托管部署请使用 Postgres（`selfhost/docker-compose.yml` 已默认内置），两者之间不支持自动迁移。

## 本地开发

需安装 `.nvmrc` 指定的 Node.js 版本：

```sh
npm ci
npm run verify          # Biome、knip、类型检查、全部测试及 web/Node/runner 构建
npm run dev             # 构建前端并启动 wrangler dev（http://localhost:8787）
npm run db:generate     # 修改 schema 后同步生成 SQLite 与 Postgres 迁移
npm run types           # 修改 wrangler.jsonc 后重新生成 Env 类型
npm run deploy          # 远程执行 D1 迁移并部署 Worker（需已登录 Cloudflare）
```

引擎契约包 `@open-cr-agent/cloud-contract` 为精确版本锁定，协议变更先在 [Open-CR-Agent](https://github.com/ocrahq/Open-CR-Agent) 发布后再在此升级。

## 参与贡献

如果 Ocra Cloud 符合你的团队工作流，欢迎 **Star 本仓库** 关注更新，也让更多开发者发现这款开源、可自托管的 AI 代码审查控制台。

- **问题反馈与功能建议：** 前往 [GitHub Issues](https://github.com/ocrahq/ocra-cloud/issues)。
- **提交 Pull Request：**
  1. Fork 本仓库并从 `main` 拉出分支（`<type>/<short-kebab-description>`）。
  2. 阅读 [`AGENTS.md`](AGENTS.md) 与 [`docs/architecture.md`](docs/architecture.md) 中的分层与规范要求。
  3. 推送前在本地运行 `npm run verify` 确保全部检查通过。
  4. 按 [Conventional Commits](https://www.conventionalcommits.org/) 规范提交 PR（`feat:`、`fix:`、`docs:`、`refactor:`、`chore:`）。

## 联系我们

- **邮箱：** [hello@ocracloud.com](mailto:hello@ocracloud.com)
- **问题与反馈：** [GitHub Issues](https://github.com/ocrahq/ocra-cloud/issues)
- **用户手册：** [ocracloud.com/zh/docs/cloud](https://ocracloud.com/zh/docs/cloud)
- **审查引擎：** [ocrahq/Open-CR-Agent](https://github.com/ocrahq/Open-CR-Agent)

## 开源协议

基于 [Apache License 2.0](LICENSE) 开源。
