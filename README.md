<div align="center">

English | [简体中文](README.zh-CN.md)

<img src="web/public/favicon.svg" width="96" height="96" alt="Ocra Cloud icon">

# Ocra Cloud

**Self-hosted AI code review console and BYOK model gateway for GitHub and GitLab.**

[![Live Demo](https://img.shields.io/badge/demo-try%20live-blue)](https://app.ocracloud.com/demo)
[![GitHub stars](https://img.shields.io/github/stars/ocrahq/ocra-cloud?style=flat)](https://github.com/ocrahq/ocra-cloud/stargazers)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Deploy: Docker Compose · Node · Workers](https://img.shields.io/badge/deploy-Docker%20Compose%20%C2%B7%20Node%20%C2%B7%20Workers-lightgrey)](#self-hosting-quickstart)
[![ocracloud.com](https://img.shields.io/badge/site-ocracloud.com-black)](https://ocracloud.com)
[![CI](https://github.com/ocrahq/ocra-cloud/actions/workflows/ci.yml/badge.svg)](https://github.com/ocrahq/ocra-cloud/actions/workflows/ci.yml)

[Live Demo](https://app.ocracloud.com/demo) · [Website](https://ocracloud.com) · [Docs](https://ocracloud.com/docs/cloud) · [Self-Hosting](#self-hosting-quickstart) · [Why Ocra Cloud](#why-ocra-cloud) · [Features](#features) · [Architecture](#architecture) · [Security](#security-and-privacy) · [Contributing](#contributing)

</div>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/inbox-dark.webp">
    <img src="docs/images/inbox.webp" alt="Ocra Cloud Inbox grouping pull requests across repositories with review verdicts, CI status, and keyboard shortcuts.">
  </picture>
  <br><sub>Unified pull-request inbox with live review status · <a href="https://app.ocracloud.com/demo">Try the login-free live demo</a></sub>
</p>

**Ocra Cloud** is the open-source, self-hostable review console, BYOK model gateway, and automatic review runner for the [Ocra multi-agent AI code review engine](https://github.com/ocrahq/Open-CR-Agent).

Want code reviews with zero server setup? The [Ocra CLI and GitHub Action](https://github.com/ocrahq/Open-CR-Agent) run standalone on your machine or in CI without Ocra Cloud. Deploy **Ocra Cloud** on your own infrastructure when you want a unified pull-request inbox, webhook-driven automatic reviews with no per-repository workflow or model secrets, encrypted BYOK model routing, or a private deployment alongside GitHub Enterprise or self-managed GitLab.

> **Try the login-free live demo:** Open [app.ocracloud.com/demo](https://app.ocracloud.com/demo) to explore a real pull-request review, walkthrough, anchored findings, and committable fixes right in your browser — no sign-in, repository cloning, or model API calls required.

## Why Ocra Cloud

- **Self-hosted first, ready in minutes:** One `docker compose up -d` brings up Postgres, the Ocra Cloud server, and Caddy with automatic TLS and a guided first-run web setup — no hand-edited config files required.
- **Standalone CLI & Action stay independent:** Developers can run `ocra review` locally or in GitHub Actions without a Cloud server. Add Ocra Cloud only when your team wants centralized reviews, history, and spend controls.
- **Zero-workflow auto review:** Connect a GitHub App or GitLab webhooks to review pull and merge requests automatically across enrolled repositories — no review workflow or model keys duplicated in every repo.
- **Encrypted BYOK model gateway without prompt logs:** Provider keys are encrypted at rest and never exposed to CLI clients or runners. Prompts and responses pass through without logging their bodies while the [usage ledger](docs/usage-reconciliation.md) tracks tokens and estimated costs.
- **Built for real company infrastructure:** Supports GitHub.com, GitHub Enterprise Server, GitLab.com, and [self-managed GitLab](docs/gitlab.md) with OIDC/SSO, corporate CAs/proxies, `SIGN_IN_ALLOW` rules, and internal OpenAI-compatible or Anthropic model endpoints.

## Self-hosting quickstart

Run Postgres, the Ocra Cloud server, and Caddy (automatic TLS) on one machine with Docker Compose:

```sh
git clone https://github.com/ocrahq/ocra-cloud.git
cd ocra-cloud/selfhost
docker compose up -d
```

The first start generates the master key, session secret, and Postgres password automatically, runs database migrations, and starts the server at `https://localhost`. To serve a custom domain, copy `selfhost/.env.example` to `selfhost/.env` and set `OCRA_DOMAIN` and `OCRA_TLS` before starting.

1. **Get the first-run setup code:**

   ```sh
   docker compose exec ocra node dist/setup-code.mjs
   ```

2. **Finish setup in the browser:** Open `https://localhost` (or `https://<OCRA_DOMAIN>/setup`) to configure network/CA, sign-in (GitHub App or OIDC), code host, and model endpoints. Every step tests its connection before saving.

3. **Connect the `ocra` CLI (optional):**

   ```sh
   export OCRA_CLOUD_URL=https://ocra.example.com
   ocra login
   ocra review
   ```

Full deployment and operations guides:

- [Self-hosting guide](docs/self-hosting.md) — environment variables, backups (`backup.sh` / `restore.sh`), upgrades (`upgrade.sh`), OIDC, company models, and standalone Docker or Node runs
- [Self-managed GitLab guide](docs/gitlab.md) — GitLab OAuth/OIDC, per-project bot tokens, group auto-enroll, and custom CAs
- [Remote runners](docs/runner.md) — running review workers on separate machines over outbound HTTPS
- [Key rotation](docs/rotation.md) — rotating the master key and re-wrapping stored provider keys

## Features

### Anchored findings and committable fixes

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/finding-dark.webp">
    <img src="docs/images/finding.webp" alt="Ocra Cloud pull request diff showing a critical finding anchored to code with a one-click Commit fix action.">
  </picture>
  <br><sub>Findings anchored to quoted code with one-click committable fixes</sub>
</p>

- Inspect pull-request diffs alongside structured walkthroughs, severity-tagged findings, and inline code anchors.
- Apply suggested fixes individually or batch multiple fixes into one commit directly from the console (`Commit fix` / `Commit with others`).
- Mark findings fixed or dismissed, run pre-merge checks, and trigger bot-assisted fixes or `@ocra-cloud` thread replies.
- Navigate the inbox and pull requests with keyboard shortcuts (`j`/`k`, `Enter`, `o`, `u`, `/`, `r`) and instant search (`GET /api/search`, including `#123` and `owner/repo#123` jumps).

### Review history, usage and spend visibility

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/reviews-dark.webp">
    <img src="docs/images/reviews.webp" alt="Ocra Cloud Reviews dashboard showing review counts, findings, token usage, and per-PR history.">
  </picture>
  <br><sub>Review history, findings breakdown, duration, and token tracking across repositories</sub>
</p>

- Track review runs, findings by severity, incomplete reviews, duration, and token usage over 7, 30, or 90 days.
- Monitor live review runs and reconcile gateway token usage against provider billing exports ([docs/usage-reconciliation.md](docs/usage-reconciliation.md)).
- Keep a cursor-paginated account audit log (`GET /api/audit`) recording sign-ins, token creation, webhook rotations, and enrollment changes without storing secrets.

### Zero-workflow auto review

- Enroll repositories from the console (individually, in bulk, or via GitLab group auto-enroll) and enable automatic reviews on pull/merge request events.
- Runners clone the repository into an isolated temporary directory, run the bundled `ocra` CLI with a scoped repository token and gateway session, publish the review, and clean up immediately — nothing from the reviewed tree executes.
- Run review workers inside the self-hosted Node server or scale out horizontally with [remote runners](docs/runner.md) that only connect outbound over HTTPS.

### GitHub, GitHub Enterprise and self-managed GitLab

- Authenticate with GitHub, GitHub Enterprise Server, or any OpenID Connect provider (GitLab, Keycloak, Okta, Azure AD).
- Restrict access with `SIGN_IN_ALLOW` (`org:`, `user:`, `domain:`, `group:`) and configure corporate CAs (`NODE_EXTRA_CA_CERTS` / setup page) and HTTP proxies (`HTTPS_PROXY`, `NO_PROXY`).
- Route reviews to Anthropic, OpenAI, Gemini, OpenRouter, or internal OpenAI-compatible / Anthropic-compatible endpoints (`MODEL_ENDPOINTS` with `BUILTIN_PROVIDERS=off` to keep all traffic internal).

## Architecture

```mermaid
flowchart LR
  User["Browser / ocra CLI"] --> Server["Ocra Cloud API & Web Console<br/>(Hono + React)"]
  Platforms["GitHub / GitLab<br/>Webhooks & API"] <--> Server
  Server --> DB[("Postgres / libSQL (Self-hosted)<br/>or D1 (Cloudflare Workers)")]
  Server --> Gateway["BYOK Model Gateway<br/>(Encrypted keys, no prompt logs)"]
  Gateway --> Models["Anthropic / OpenAI /<br/>Gemini / Internal Endpoints"]
  Server --> Runners["Review Runners<br/>(Local Node or Remote Runners)"]
  Runners --> Engine["Bundled Ocra CLI"]
  Engine --> Gateway
```

### How it fits together

| Path | What happens |
|---|---|
| **CLI or GitHub Action without Cloud** | The engine runs on your machine or CI runner. No Cloud server or gateway is required. |
| **CLI signed in with `ocra login`** | The CLI runs the review locally. When configured to use your Cloud gateway, model requests pass through the server using your stored key. Review uploads contain counts and metadata by default; findings and quoted code are opt-in. |
| **Auto review** | Platform webhooks queue jobs for enrolled repositories with automatic reviews enabled. A runner clones the repo and runs the bundled Ocra CLI; results return to the server and the bot posts the review. By default, server-run reviews retain redacted findings even if CLI findings sharing is off. |
| **Self-hosted deployment** | A Node server serves the Hono API and React console with Postgres or libSQL (SQLite). It can execute reviews locally or delegate to [remote runners](docs/runner.md). Docker Compose bundles Postgres, Caddy, and first-run web setup. |
| **Cloudflare Workers deployment** | The same Hono API and React console run on Cloudflare Workers with D1 and a Durable Object for live inbox updates, queuing reviews for [remote runners](docs/runner.md). |

<details>
<summary>Repository layout</summary>

The layers and the automated tests enforcing them are documented in [docs/architecture.md](docs/architecture.md).

| Path | What |
|---|---|
| `src/app.ts` | The Hono API under `/api`, shared across every host: `createApp(openDb)` |
| `src/node/` | Self-hosted Node server (Postgres or libSQL/SQLite), memory or database rate limits, static web assets (`docs/self-hosting.md`, `Dockerfile`) |
| `src/index.ts` | Cloudflare Worker host: D1, rate-limiting bindings, daily retention, hourly maintenance, and a Durable Object for live inbox updates |
| `src/auto-review/` | Hosted review queue, server-side job handling (`work.ts`), and remote runner API (`runner-api.ts`); runner implementation lives in `src/node/review-runner.ts` and `src/node/runner.ts` |
| `src/db/client.ts` | `Db`, the shared query interface for D1, libSQL, and Postgres |
| `src/db/schema/` | Database tables (Drizzle, targeting both SQLite/D1 and Postgres) |
| `src/db/scoped.ts` | Scoped account data access layer; every query filters by account |
| `src/shared/` | Shared domain types and helpers used by both server and web (no Drizzle or zod; enforced by `test/shared-boundary.test.ts`) |
| `src/audit-log.ts` | `GET /api/audit`, cursor-paginated account audit log |
| `src/search.ts` | `GET /api/search`, console search across live PRs, reviews, findings, repositories, and pages |
| `migrations/`, `migrations-pg/` | D1/SQLite and Postgres migrations generated together by `npm run db:generate` |
| `web/` | React web console built with Vite into `web/dist` |
| `selfhost/` | Docker Compose stack (Postgres, Ocra Cloud, Caddy) and backup/upgrade scripts |
| `test/`, `test-node/`, `test-pg/` | API tests on local D1 in workerd (`@cloudflare/vitest-plugin`), Postgres in PGlite, and Node-specific server tests |
| `scripts/` | Maintenance scripts (`rewrap-master-key.ts`, `bind-provider-keys.ts`) |

</details>

## Security and privacy

- **Strict account isolation:** Account data is read and written exclusively through `scoped()` in `src/db/scoped.ts`, enforced by `test/isolation.test.ts` and `test/shared-boundary.test.ts`.
- **Encrypted keys, no prompt logging:** Provider keys and bot tokens are sealed at rest under your `MASTER_KEY` (with zero-downtime key rotation via [docs/rotation.md](docs/rotation.md)). The gateway forwards prompts and responses without logging their bodies.
- **Configurable retention:** Daily retention removes old records after `RETENTION_DAYS` (default 90 days, configurable from 30 to 3650 days on self-hosted instances).
- **Design & policy references:** [Data policy](https://app.ocracloud.com/privacy) · [Architecture & layer checks](docs/architecture.md) · [ADR-0024](https://github.com/ocrahq/Open-CR-Agent/blob/main/docs/adr/0024-ocra-cloud.md) · [ADR-0046](https://github.com/ocrahq/Open-CR-Agent/blob/main/docs/adr/0046-hosted-review-runner.md)

## Limitations and boundaries

- **Public demo vs. team deployment:** The login-free demo at [app.ocracloud.com/demo](https://app.ocracloud.com/demo) replays synthetic review data in your browser. The early-access instance at `app.ocracloud.com` runs on the Cloudflare Workers free plan with strict per-account quota caps (`wrangler.jsonc`); for team or production use, self-host with Docker Compose or run the [Ocra CLI / GitHub Action](https://github.com/ocrahq/Open-CR-Agent) directly.
- **Cloudflare Workers cannot clone repositories:** A Worker deployment queues auto-review jobs for [remote runners](docs/runner.md) instead of executing git or the CLI inside the Worker. A self-hosted Node server can run reviews locally or delegate to remote runners.
- **SQLite vs. Postgres:** Local SQLite (`libSQL`) is suited for quick trials; production self-hosted deployments should use Postgres (included in `selfhost/docker-compose.yml`), as there is no automated migration from SQLite to Postgres.

## Development

Requires the Node.js version specified in `.nvmrc`.

```sh
npm ci
npm run verify          # Biome, knip, types, tests, web/Node/runner builds
npm run dev             # web build + wrangler dev on http://localhost:8787
npm run db:generate     # after a schema change: writes SQLite and Postgres migrations
npm run types           # after a wrangler.jsonc change: regenerates Env
npm run deploy          # migrations on remote D1, then deploy Worker (logged-in machine)
```

The engine's `@open-cr-agent/cloud-contract` (schemas, limits, vocabularies, redaction, fixtures) is an exact dependency. Shape changes are made and released in [Open-CR-Agent](https://github.com/ocrahq/Open-CR-Agent), then bumped here. Vitest majors move together with `@cloudflare/vitest-plugin`.

## Contributing

If Ocra Cloud fits your team's workflow, **star the repository** to follow releases and help others discover an open-source, self-hostable AI code review console.

- **Report bugs or propose improvements** in [GitHub Issues](https://github.com/ocrahq/ocra-cloud/issues).
- **Submit a pull request:**
  1. Fork the repository and create a branch (`<type>/<short-kebab-description>`) from `main`.
  2. Read the architecture and contributor rules in [`AGENTS.md`](AGENTS.md) and [`docs/architecture.md`](docs/architecture.md).
  3. Run `npm run verify` locally before pushing.
  4. Open a pull request with a [Conventional Commits](https://www.conventionalcommits.org/) title (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`).

## Contact

- **Email:** [hello@ocracloud.com](mailto:hello@ocracloud.com)
- **Issues & feedback:** [GitHub Issues](https://github.com/ocrahq/ocra-cloud/issues)
- **User guide:** [ocracloud.com/docs/cloud](https://ocracloud.com/docs/cloud)
- **Review engine:** [ocrahq/Open-CR-Agent](https://github.com/ocrahq/Open-CR-Agent)

## License

Licensed under the [Apache License 2.0](LICENSE).
