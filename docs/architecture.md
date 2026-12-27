# Architecture

How the code is layered, and which check keeps each rule. The product's design is in the engine's ADRs ([ADR-0024](https://github.com/ocrahq/Open-CR-Agent/blob/main/docs/adr/0024-ocra-cloud.md) first); the README's layout table says where things are.

## Layers

Each layer imports only the ones below it.

| Layer | Where | What it holds |
|---|---|---|
| Hosts | `src/index.ts` (Workers), `src/node/` (self-hosted server and runner) | Open the database, build the services a host has, call `createApp` |
| Routes | modules that mount a Hono router (`src/app.ts`, `*-routes.ts`, a root module named for its resource) | Read the request through `src/http.ts`, call the domain, answer with a projection |
| Domain | the feature folders (`src/auto-review/`, `src/notify/`, `src/graph/`, ...) and the root modules that mount nothing | Rules, queues, webhooks' side effects, sweeps; what runs the same in a request, a cron and a runner |
| Platforms | `src/platforms/` | GitHub and GitLab behind `CodePlatform` |
| Database | `src/db/` | The tables (one file per feature in `src/db/schema/`, read by everyone through `src/db/schema.ts`, which drizzle-kit also takes), `scoped()`, every query; D1, SQLite and Postgres through `dialect.ts` |
| Shared | `src/shared/` | Words and shapes the web console also uses; no Drizzle, no zod |

The web console (`web/src/`) is its own program: it sees the server only through `/api` and `src/shared/`.

## Rules and their checks

| Rule | Check |
|---|---|
| Account data is reached only through `scoped()`; nothing outside `src/db/` imports the tables | `test/isolation.test.ts`, `test/shared-boundary.test.ts` |
| A route module is imported only by route modules and by the hosts' entries. What a cron, a webhook step or a runner also needs lives in a module that mounts nothing | `test/layers.test.ts` |
| A route module takes from another route module only the router it mounts; a schema, a view or a helper two routes share lives in a module that mounts nothing | `test/layers.test.ts` |
| `src/db/` imports, outside itself, only `src/shared/` and the leaves `config`, `crypto`, `log`, `page-cursor`, `time`, which import only `src/shared/` | `test/layers.test.ts` |
| `src/platforms/` imports, outside itself, only `src/shared/`, the settings type (`src/bindings.ts`), a few leaves, and `Scoped` as a type | `test/layers.test.ts` |
| `src/shared/` imports only itself and the contract's types; the web imports `src/` only from there | `test/shared-boundary.test.ts` |
| A git object id's shape (`COMMIT_ID`) and a bot account's login (`isBot`, `isBotLogin`) are spelled once, in `src/platforms/` | `test/layers.test.ts` |
| OAuth refresh deletes a platform link only when the provider explicitly refuses the stored grant, and only if that grant is still current | `test/platforms.test.ts` |
| GitLab group enrollment stops before a project whose read can be retried, without releasing the sweep's daily claim | `test-node/gitlab-groups.test.ts` |
| No import cycle between files | Biome `noImportCycles` |
| A scheduled report uses the first occurrence of a repeated local hour, or the first valid instant after a clock gap | `test/scheduled-reports.test.ts` |
| Request bodies are read by `jsonBody(schema)` alone | `test/boundary.test.ts` |
| A silent re-review cannot clear an earlier finding on the same head. Rank each fingerprint before testing its status. | `test/pull-findings.test.ts` |
| Hosted review runners report structured answers and failure codes, never raw subprocess diagnostics; the server discards legacy runner stderr | `test-node/fix-loop-runner.test.ts` |
| The server marks hosted sessions independently of job lifetime. Bind both the history read and the plan insert in their SQL statements to the same account, hosted session, active first run, lease, platform, enrolled repository, PR and head. Deleting the repository cannot make its session a personal CLI. Reset grants with the sharing change in one transaction. | `test/auto-enroll.test.ts`, `test/test-plans.test.ts`, `test/upload-atomic.test.ts` |
| An expired or cancelled assignment cannot start a clone or a review. Check the lease before spawning and after asynchronous setup. | `test-node/remote-runner.test.ts`, `test-node/fix-loop-runner.test.ts` |
| Initial review focus is opt-in. Hosted jobs need both a repository grant and findings sharing. Revoking sharing resets the grants. The CLI submits only admitted-path evidence. The server returns an index for a single structural target with two earlier independent confirmations. Neither a rerun in the snapshot window nor co-edit history alone qualifies. Only an uploaded schedule is shown as a decision, never an eligibility preview. | `test/test-plans.test.ts`, `test-node/review-runner-clone.test.ts`, `test-node/remote-runner.test.ts`, `web/src/impact/saved-tests.test.tsx` |
| A web review question may opt in to move one admitted modified source patch first. Recheck sharing, repository, base, head, live completeness, single source and current support. Later votes can veto, never add support retroactively. A feedback edit or undo refreshes only the candidate and never transfers consent or overwrites the draft. Allocate with original limits before moving blocks. No historical text, additional files or model calls. | `test/chat-path.test.ts`, `test/review-chat.test.ts`, `web/src/review-chat/chat.test.tsx` |
| Rank two pages of repositories by their latest possible timestamp and verify the newest bound plan for each. Rank all bound plans when the cutoff is inconclusive. | `test-node/knowledge-performance.test.ts` |
| Knowledge insights require a web session and sharing. Only joined account and revision matches are considered. Use the 20 newest plans for one of up to 100 active repositories, plus 50 prior snapshots for history. Each suggestion has one state, with explicit feedback taking precedence. An expanded row shows the same test and overlapping targets across all states in the displayed period. Keep historical counts and reported dispatch separate from current Ask eligibility. Reuse the latest 51 bound snapshots from the same read, including the plan itself. Rank by independent confirmations then suggestion order. Later vetoes count immediately and later support cannot apply retroactively. Repeated PRs or heads never add support but still interrupt it on changed evidence or negative feedback. Only current candidates expose the two newest counted PR numbers, their 90-day deadlines and the corresponding review IDs and suggestion positions. Carry the exact counted observation through deduplication, even outside the displayed period. Never reconstruct links from a PR number. Age each snapshot from creation even if the vote was late. | `test/test-plans.test.ts`, `test/knowledge-current.test.ts`, `web/src/insights/knowledge.test.tsx` |
| A test link carries only a one-based position in an immutable review plan. Open the matching suggestion once, after fresh review and plan reads, unless the user has moved on. Never infer the position from filtered rows or submit feedback on navigation. | `test/knowledge-current.test.ts`, `web/src/insights/knowledge.test.tsx`, `web/src/pages/review-detail.test.tsx` |
| Uploaded test suggestions are optional, account-scoped and inserted atomically with the review under explicit sharing. Feedback and undo compare the base, head and revision. Only freshly retrieved pairs can show prior confirmations from other PRs in the 50 preceding repository snapshots within 90 days. A rejection interrupts that history and takes priority over a simultaneous confirmation. Reusing a vote requires the full import route, co-edit source and rule identity at each observed occurrence of that test with an overlapping source target. A change interrupts continuity even without feedback. Absence alone does not. The saved plan history shows only counts, reasons and latest confirmation or reset PR numbers. Manual checks revisit broken continuity first, then preserve recorded order. Weak evidence first is optional in saved plans and illustrated in Demo. Never reorder engine candidates or change verdicts. | `test/test-plans.test.ts`, `web/src/impact/saved-tests.test.tsx` |
| Graph-only test suggestions require a refreshed impact result with the same PR head, a current base graph and a complete file list. Dismissals stay within the mounted view. | `web/src/pages/impact.test.tsx` |
| Hosted runners send impact locations and symbol metadata, not source previews; the server discards previews from older runners | `test-node/remote-graphs.test.ts` |
| The console reads and writes the browser's storage only through `web/src/stored.ts` | `web/src/stored.test.tsx` |
| No D1 migration drops a table that another references: D1 keeps foreign keys on, so the rebuild would delete the children's rows | `test-node/migration-drops.test.ts` |
| No source file over 500 lines, tests and stylesheets included; the ones already over may only shrink | `test-node/file-size.test.ts` |
| The console reads through `useCached` or `useRead` (a kept answer first, then a fresh one); `useLoad` is for what must start from nothing, in the places the test lists | `web/src/cache.test.tsx` |
| The inbox settles optimistic unread marks per row and checks server state when a bulk write reports partial success | `web/src/inbox-unread.test.tsx` |
| The console's tokens, type, spacing, motion and contrast (`web/DESIGN.md`) | `web/src/styles.test.ts`, `web/src/contrast.test.ts` |

## Naming

- `<feature>/service.ts`: what a host gives the API for that feature (`AutoReviewService`, `GraphService`).
- `<feature>/routes.ts` or `*-routes.ts`: routers only. A helper two routers share that takes the request's context sits beside them in a module that mounts nothing (`src/pull/reach.ts`).

## Webhook deliveries

Each step that reads a delivery (the pull request index, notices, auto review, merge when ready, automations, the stack) keeps its own zod schema of it, on purpose.
A step's schema is also the list of fields the server stores of that delivery (`src/inbound/fields.ts` keeps what the steps' schemas read and nothing else), and steps differ in what they require: the index refuses a pull request without its URL, a notice does not need one.
One event parsed for all of them would either store the union of every field or refuse a delivery for a field only one step reads.
What the schemas do share is spelled once: a commit id (`COMMIT_ID`, `sha` in `src/pull/ref.ts`), a pull request's reference (`pullRef`), a bot (`isBot`).

## Changing the structure

- A rule enters this file with its check. One that only review can hold is written in `AGENTS.md` instead.
- A second copy of a helper, a schema or a limit is the signal: move it to one module, change every caller and delete the copies in the same pull request. No re-export or shim stays behind.
- Move before abstracting. Two things that read alike but answer for different screens or different failures stay apart; a shared module is worth it when a change to one would otherwise have to be made in the other.
- A structural pull request changes no behaviour, and says so; a behaviour change rides in its own.
- A list of exceptions in a check (the files over 500 lines) only shrinks.
