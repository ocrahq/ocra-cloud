import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  CODE_PLATFORMS,
  MERGE_CHECK_KINDS,
  MERGE_CHECK_MODES,
  MERGE_INTENT_MODES,
  MERGE_INTENT_REASONS,
  MERGE_INTENT_STATES,
  MERGE_METHODS,
  type MergeCheckResultView,
  type MergeChecksConclusion,
  STACK_MERGE_REASONS,
  STACK_MERGE_STATES,
  type StackMergeLayer,
  type StackMergeStep,
} from "../../shared/index.js";
import { accountId, createdAt } from "./accounts.js";
import { reviewRepos } from "./auto-review.js";

// A pre-merge check an account asks of an enrolled repository's pull
// requests; its settings are checked against its kind's schema on the way
// in and out (src/merge-checks/settings.ts).
export const mergeChecks = sqliteTable(
  "merge_checks",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: MERGE_CHECK_KINDS }).notNull(),
    mode: text("mode", { enum: MERGE_CHECK_MODES }).notNull(),
    settings: text("settings", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("merge_checks_repo").on(t.reviewRepoId, t.createdAt),
    index("merge_checks_account").on(t.accountId),
  ],
);

// How one head of a pull request fared, one row per head: posted to the
// platform when its digest changes, so a result is posted once.
export const mergeCheckRuns = sqliteTable(
  "merge_check_runs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    head: text("head").notNull(),
    conclusion: text("conclusion", { enum: ["success", "neutral", "failure", "pending"] })
      .$type<MergeChecksConclusion>()
      .notNull(),
    results: text("results", { mode: "json" }).$type<MergeCheckResultView[]>().notNull(),
    digest: text("digest").notNull(),
    postedDigest: text("posted_digest"),
    // The platform's id of the check run, to update it rather than add another.
    externalId: text("external_id"),
    postedAt: integer("posted_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("merge_check_runs_head").on(t.reviewRepoId, t.number, t.head),
    index("merge_check_runs_account_created").on(t.accountId, t.createdAt),
  ],
);

// A pull request the account set to merge when ready (src/merge-when-ready/):
// one row per pull request, re-armed in place. The repository's path is
// kept lowercased, as its webhooks are matched to it. claimed_at is the
// compare-and-set of the one runner that merges it.
export const mergeIntents = sqliteTable(
  "merge_intents",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    host: text("host").notNull(),
    fullName: text("full_name").notNull(),
    number: integer("number").notNull(),
    method: text("method", { enum: MERGE_METHODS }).notNull(),
    mode: text("mode", { enum: MERGE_INTENT_MODES }).notNull(),
    head: text("head").notNull(),
    keepOnPush: integer("keep_on_push", { mode: "boolean" }).notNull().default(false),
    state: text("state", { enum: MERGE_INTENT_STATES }).notNull(),
    reason: text("reason", { enum: MERGE_INTENT_REASONS }),
    armedBy: text("armed_by").notNull(),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
  },
  (t) => [
    uniqueIndex("merge_intents_pull").on(t.accountId, t.platform, t.host, t.fullName, t.number),
    index("merge_intents_head").on(t.accountId, t.platform, t.host, t.fullName, t.head),
    index("merge_intents_account_updated").on(t.accountId, t.updatedAt),
  ],
);

// A stack merge the account started (src/stack-merge/): one row per stack
// bottom, started again in place once the last one ended. full_name is
// lowercased, as its webhooks are matched to it; path is the repository as
// the page named it, which the platform is called with. current and head
// are the layer it is on, as its webhooks are matched to it; claimed_at is
// the compare-and-set of the one runner that moves it, and updated_from the
// head it asked the platform to bring up to date (whose new head it takes).
export const stackMerges = sqliteTable(
  "stack_merges",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    host: text("host").notNull(),
    fullName: text("full_name").notNull(),
    path: text("path").notNull(),
    bottom: integer("bottom").notNull(),
    trunk: text("trunk").notNull(),
    method: text("method", { enum: MERGE_METHODS }).notNull(),
    chain: text("chain", { mode: "json" }).notNull().$type<StackMergeLayer[]>(),
    step: integer("step").notNull().default(0),
    current: integer("current").notNull(),
    head: text("head").notNull(),
    updatedFrom: text("updated_from"),
    restacked: text("restacked", { mode: "json" }).notNull().$type<StackMergeStep[]>(),
    state: text("state", { enum: STACK_MERGE_STATES }).notNull(),
    reason: text("reason", { enum: STACK_MERGE_REASONS }),
    startedBy: text("started_by").notNull(),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
  },
  (t) => [
    uniqueIndex("stack_merges_bottom").on(t.accountId, t.platform, t.host, t.fullName, t.bottom),
    index("stack_merges_current").on(t.accountId, t.platform, t.host, t.fullName, t.current),
    index("stack_merges_head").on(t.accountId, t.platform, t.host, t.fullName, t.head),
    index("stack_merges_account_updated").on(t.accountId, t.updatedAt),
    // The sweep, across accounts: the merges that wait, oldest first.
    index("stack_merges_due").on(t.state, t.updatedAt),
  ],
);

// The layers a stack merge under way holds, one row each, so no two merges
// of an account hold one pull request: a merge starts by taking its chain's
// rows in the statement batch that inserts it, and gives them up in the one
// that ends it (./stack-merges.ts).
export const stackMergeLayers = sqliteTable(
  "stack_merge_layers",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    mergeId: text("merge_id")
      .notNull()
      .references(() => stackMerges.id, { onDelete: "cascade" }),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    host: text("host").notNull(),
    fullName: text("full_name").notNull(),
    number: integer("number").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("stack_merge_layers_pull").on(
      t.accountId,
      t.platform,
      t.host,
      t.fullName,
      t.number,
    ),
    // merge_id first for the delete's cascade and a merge's own release.
    index("stack_merge_layers_merge").on(t.mergeId),
  ],
);
