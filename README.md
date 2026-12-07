# Ocra Cloud

[![Live Demo](https://img.shields.io/badge/demo-try%20live-blue)](https://app.ocracloud.com/demo)
[![CI](https://github.com/ocrahq/ocra-cloud/actions/workflows/ci.yml/badge.svg)](https://github.com/ocrahq/ocra-cloud/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

[Live Demo](https://app.ocracloud.com/demo) · [Self-Hosting Guide](docs/self-hosting.md) · [User Guide](https://ocracloud.com/docs/cloud) · [Product Site](https://ocracloud.com/) · [Ocra Engine](https://github.com/ocrahq/Open-CR-Agent)

**Ocra Cloud** is the open-source, self-hostable review console and BYOK model gateway for the [Ocra multi-agent AI code review engine](https://github.com/ocrahq/Open-CR-Agent).

Want code reviews with zero server setup? The [Ocra CLI and GitHub Action](https://github.com/ocrahq/Open-CR-Agent) run standalone on your machine or in CI without Ocra Cloud. Deploy **Ocra Cloud** on your own infrastructure when you want a unified pull-request review inbox, automatic webhook-driven reviews with no per-repository workflows or model secrets, encrypted BYOK model routing, and support for GitHub Enterprise or self-managed GitLab.

> **Try the login-free live demo:** Open [app.ocracloud.com/demo](https://app.ocracloud.com/demo) to explore a real pull-request review, walkthrough, and committable fixes in your browser — no sign-in, repository cloning, or model API calls required.

## Self-hosting quickstart

Run Postgres, the Ocra Cloud server, and Caddy (automatic TLS) on one machine with Docker Compose:

```sh
git clone https://github.com/ocrahq/ocra-cloud.git
cd ocra-cloud/selfhost
docker compose up -d
```

The first start generates the master key, session secret, and database password automatically, applies migrations, and brings up the server at `https://localhost` (copy `selfhost/.env.example` to `selfhost/.env` to set `OCRA_DOMAIN` and `OCRA_TLS` for a custom domain).

1. **Get the first-run setup code:**

   ```sh
   docker compose exec ocra node dist/setup-code.mjs
   ```

2. **Complete setup in the browser:** Open `https://localhost` (or `https://<OCRA_DOMAIN>/setup`) and configure network/CA, sign-in (GitHub App or OIDC), code host, and model endpoints. Each step verifies its connection before saving.

3. **Connect the `ocra` CLI (optional):**

   ```sh
   export OCRA_CLOUD_URL=https://ocra.example.com
   ocra login
   ocra review
   ```

See the full guides for production deployments and custom setups:

- [Self-hosting guide](docs/self-hosting.md) — environment variables, backups, upgrades, OIDC, company models, and standalone Docker / Node runs
- [Self-managed GitLab guide](docs/gitlab.md) — GitLab OAuth/OIDC, per-project bot tokens, group auto-enroll, and custom CAs
- [Remote runners](docs/runner.md) — running review workers on separate machines over outbound HTTPS
- [Key rotation](docs/rotation.md) — rotating the master key and re-wrapping stored provider keys

## What Ocra Cloud adds

- **Unified PR inbox and review console** — Group pull requests across repositories in one inbox. Inspect diffs alongside review walkthroughs, anchored findings, committable fixes, pre-merge checks, and bot-assisted fixes.
- **Zero-workflow auto review** — Connect a GitHub App or GitLab webhooks to review pull and merge requests automatically — no review workflow or model secrets in each repository.
- **Encrypted BYOK model gateway** — Model keys are encrypted at rest. The gateway forwards prompts and responses without logging their bodies, while the [usage ledger](docs/usage-reconciliation.md) tracks tokens and estimated costs.
- **GitHub and self-managed GitLab** — Supports GitHub.com, GitHub Enterprise Server, GitLab.com, and [self-managed GitLab](docs/gitlab.md) with OIDC/SSO, corporate CAs/proxies, and internal OpenAI-compatible or Anthropic model endpoints.
- **Flexible deployment** — Self-host on Node with Postgres or libSQL (SQLite) and local or remote runners, or deploy the same API and console on Cloudflare Workers + D1 with [remote runners](docs/runner.md).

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
| **CLI signed in with `ocra login`** | The CLI still runs the review locally. When configured to use your Cloud gateway, model requests pass through the server to your provider using your stored key. Review uploads contain counts and run metadata by default; findings and quoted code are opt-in. |
| **Auto review** | Platform webhooks queue jobs for enrolled repositories with automatic reviews enabled. A runner clones the repository and runs the bundled Ocra CLI; results return to the server and the bot publishes the review on the platform. By default, server-run reviews retain redacted findings and quoted code even if CLI findings sharing is off. |
| **Self-hosted deployment** | A Node server serves the Hono API and React console with Postgres or libSQL (SQLite). It can execute reviews locally or delegate to [remote runners](docs/runner.md). Docker Compose includes Postgres, Caddy, and first-run web setup. |
| **Cloudflare Workers deployment** | The same Hono API and React console can run on Cloudflare Workers with D1, queuing reviews for [remote runners](docs/runner.md) rather than cloning repositories inside the Worker. |

### Security and privacy

- **Account isolation:** Account data is accessed exclusively through the scoped database layer (`src/db/scoped.ts`).
- **Encrypted keys, no prompt logging:** Provider keys are encrypted at rest. The gateway forwards model requests and responses without logging their bodies; the [usage ledger](docs/usage-reconciliation.md) records only token counts and estimated costs.
- **Documentation:** See the [data policy](https://app.ocracloud.com/privacy), [architecture & layer checks](docs/architecture.md), [ADR-0024](https://github.com/ocrahq/Open-CR-Agent/blob/main/docs/adr/0024-ocra-cloud.md) (Cloud design), and [ADR-0046](https://github.com/ocrahq/Open-CR-Agent/blob/main/docs/adr/0046-hosted-review-runner.md) (hosted review runner).

<details>
<summary>Repository layout</summary>

The layers and the checks that keep them are documented in [docs/architecture.md](docs/architecture.md).

| Path | What |
|---|---|
| `src/app.ts` | The API under `/api` (Hono), shared across every host: `createApp(openDb)` |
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

The public demo and early-access instance at [app.ocracloud.com](https://app.ocracloud.com) runs on Cloudflare Workers; caps in `wrangler.jsonc` are sized for the Workers free plan, and `test/quota-budget.test.ts` checks per-request quota usage against those caps. For team or production usage, self-hosting with Docker Compose is recommended.

## Contact

- **Email:** [hello@ocracloud.com](mailto:hello@ocracloud.com)
- **Issues & feedback:** [GitHub Issues](https://github.com/ocrahq/ocra-cloud/issues)
- **Documentation:** [ocracloud.com/docs/cloud](https://ocracloud.com/docs/cloud)

## License

Licensed under the [Apache License 2.0](LICENSE).
