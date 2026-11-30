import { GRAPH_BUILD_STATES } from "@open-cr-agent/cloud-contract";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { CODE_PLATFORMS } from "../../shared/index.js";
import { accountId, createdAt } from "./accounts.js";

// A repository whose default branch the account has the server keep a code
// graph of: symbol names, kinds and line numbers per file, never code. Found
// by a push webhook through (platform, host, platform_repo_id); a GitLab
// project's hook proves itself with the secret whose hash is kept here.
export const graphRepos = sqliteTable(
  "graph_repos",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    host: text("host").notNull(),
    platformRepoId: text("platform_repo_id").notNull(),
    fullName: text("full_name").notNull(),
    branch: text("branch").notNull(),
    webhookSecretHash: text("webhook_secret_hash"),
    // When the account agreed to keep the graph, where the deployment asks.
    consentedAt: integer("consented_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("graph_repos_account_repo").on(t.accountId, t.platform, t.host, t.platformRepoId),
    index("graph_repos_platform_repo").on(t.platform, t.host, t.platformRepoId),
  ],
);

// One build of a graph repository's commit, from queued to done; a done
// build's graph is in graph_chunks.
export const graphBuilds = sqliteTable(
  "graph_builds",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    graphRepoId: text("graph_repo_id")
      .notNull()
      .references(() => graphRepos.id, { onDelete: "cascade" }),
    commit: text("commit").notNull(),
    state: text("state", { enum: GRAPH_BUILD_STATES }).notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: integer("not_before", { mode: "timestamp_ms" }),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    error: text("error"),
    bytes: integer("bytes"),
    files: integer("files"),
    parsed: integer("parsed"),
    reused: integer("reused"),
    skipped: integer("skipped"),
    truncated: integer("truncated", { mode: "boolean" }).notNull().default(false),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("graph_builds_repo_commit").on(t.graphRepoId, t.commit),
    index("graph_builds_state").on(t.state, t.createdAt),
    index("graph_builds_account_created").on(t.accountId, t.createdAt),
  ],
);

// A done build's graph: the engine's serialized graph, gzipped, in base64
// pieces. D1 keeps no value over 2 MB, and passes text between the Worker
// and the database far cheaper than bytes.
export const graphChunks = sqliteTable(
  "graph_chunks",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    buildId: text("build_id")
      .notNull()
      .references(() => graphBuilds.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    data: text("data").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("graph_chunks_build_seq").on(t.buildId, t.seq),
    index("graph_chunks_account").on(t.accountId),
  ],
);

// What a pull request reached when a runner last reviewed it, where the
// server cannot read a graph itself (src/graph/stored-impact.ts): the
// answer of GET /api/graphs/repos/:id/impact, as JSON.
export const pullImpacts = sqliteTable(
  "pull_impacts",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    graphRepoId: text("graph_repo_id")
      .notNull()
      .references(() => graphRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    head: text("head").notNull(),
    view: text("view").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_impacts_repo_number").on(t.graphRepoId, t.number),
    index("pull_impacts_account_created").on(t.accountId, t.createdAt),
  ],
);
