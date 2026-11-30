import {
  FIX_FAILURE_CAUSES,
  FIX_OUTCOMES,
  FIX_REASONS,
  GENERATE_KINDS,
  MEND_ITEM_OUTCOMES,
  MEND_ITEM_REASONS,
  MEND_OUTCOMES,
  type MendState,
} from "@open-cr-agent/cloud-contract";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  type MendCheckView,
  type MendConflictView,
  RESTACK_OUTCOMES,
  REVIEW_DEPTHS,
  REVIEW_JOB_STATES,
} from "../../shared/index.js";
import { accountId, createdAt } from "./accounts.js";
import { reviewRepos } from "./auto-review.js";
import { findings } from "./reviews.js";

// One review of a pull request's head, from queued to done; a newer head
// of the same pull request supersedes the queued ones. A head is reviewed
// again (asked for on the console) as its next run.
export const reviewJobs = sqliteTable(
  "review_jobs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    head: text("head").notNull(),
    run: integer("run").notNull().default(0),
    state: text("state", { enum: REVIEW_JOB_STATES }).notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: integer("not_before", { mode: "timestamp_ms" }),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    error: text("error"),
    reviewId: text("review_id"),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    /** The depth the person chose when asking for this review; null takes the repository's. */
    depth: text("depth", { enum: REVIEW_DEPTHS }),
  },
  (t) => [
    uniqueIndex("review_jobs_pull_head_run").on(t.reviewRepoId, t.number, t.head, t.run),
    index("review_jobs_state").on(t.state, t.createdAt),
    index("review_jobs_account_created").on(t.accountId, t.createdAt),
  ],
);

// An answer to an @ocra-cloud comment on an enrolled repository's pull request,
// one per comment: a webhook retried or delivered twice queues it once.
export const replyJobs = sqliteTable(
  "reply_jobs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    commentId: text("comment_id").notNull(),
    // A review comment on a line (GitHub's pull_request_review_comment).
    inline: integer("inline", { mode: "boolean" }).notNull().default(false),
    state: text("state", { enum: REVIEW_JOB_STATES }).notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: integer("not_before", { mode: "timestamp_ms" }),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    error: text("error"),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reply_jobs_comment").on(t.reviewRepoId, t.commentId),
    index("reply_jobs_state").on(t.state, t.createdAt),
    index("reply_jobs_account_created").on(t.accountId, t.createdAt),
  ],
);

// Tests or docstrings generated on an enrolled repository's pull request and
// committed to its branch by the bot: one per head and kind, so a second
// click on the same commit queues nothing.
export const generateJobs = sqliteTable(
  "generate_jobs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    head: text("head").notNull(),
    kind: text("kind", { enum: GENERATE_KINDS }).notNull(),
    state: text("state", { enum: REVIEW_JOB_STATES }).notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: integer("not_before", { mode: "timestamp_ms" }),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    error: text("error"),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("generate_jobs_pull_head_kind").on(t.reviewRepoId, t.number, t.head, t.kind),
    index("generate_jobs_state").on(t.state, t.createdAt),
    index("generate_jobs_account_pull").on(t.accountId, t.reviewRepoId, t.number),
  ],
);

// A fix asked of `ocra fix` in the runner for a stored finding that came
// without one (src/auto-review/fix-work.ts): one per finding and head, by
// the unique index, so a second click answers the first request. A proposed
// fix is written into the finding's fix columns, where the pull request page
// commits it as it does a review's own.
export const fixJobs = sqliteTable(
  "fix_jobs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    findingId: text("finding_id")
      .notNull()
      .references(() => findings.id, { onDelete: "cascade" }),
    /** The head the finding was reviewed at: `ocra fix --head`. */
    head: text("head").notNull(),
    state: text("state", { enum: REVIEW_JOB_STATES }).notNull().default("queued"),
    outcome: text("outcome", { enum: FIX_OUTCOMES }),
    reason: text("reason", { enum: FIX_REASONS }),
    /** What failed, of a fixer call that did: set only with the reason `failed`. */
    cause: text("cause", { enum: FIX_FAILURE_CAUSES }),
    attempts: integer("attempts").notNull().default(0),
    notBefore: integer("not_before", { mode: "timestamp_ms" }),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    error: text("error"),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("fix_jobs_account_finding_head").on(t.accountId, t.findingId, t.head),
    index("fix_jobs_state").on(t.state, t.createdAt),
    index("fix_jobs_account_pull").on(t.accountId, t.reviewRepoId, t.number),
    index("fix_jobs_finding").on(t.findingId),
  ],
);

// A pull request rebased by the bot onto its new base after the one it was
// stacked on merged (src/stack-merge/restack.ts): one per pull request and
// merge, by the unique index, so the merge's webhook and the stack merge
// that made it queue it once. `parentMerge` is the merge's commit, or the
// merged head where the platform names none; a layer further up is queued
// with the same one once the layer below it was restacked.
export const restackJobs = sqliteTable(
  "restack_jobs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    parentMerge: text("parent_merge").notNull(),
    /** The pull request it was stacked on. */
    parent: integer("parent").notNull(),
    branch: text("branch").notNull(),
    /** Its head when queued: the push's lease. */
    head: text("head").notNull(),
    /** What it is rebased onto: the branch, at `ontoCommit` when one is named. */
    ontoBranch: text("onto_branch").notNull(),
    ontoCommit: text("onto_commit"),
    /**
     * The parent's head before it merged or was restacked: its commits are
     * dropped. Of one asked for by hand, the parent's head as asked: the run
     * drops what the branch shares with it instead.
     */
    upstream: text("upstream").notNull(),
    /** The login of who asked for it on the pull request's page; null when a merge queued it. */
    askedBy: text("asked_by"),
    state: text("state", { enum: REVIEW_JOB_STATES }).notNull().default("queued"),
    outcome: text("outcome", { enum: RESTACK_OUTCOMES }),
    /** The head it pushed. */
    restackedTo: text("restacked_to"),
    attempts: integer("attempts").notNull().default(0),
    notBefore: integer("not_before", { mode: "timestamp_ms" }),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    error: text("error"),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("restack_jobs_pull_merge").on(t.reviewRepoId, t.number, t.parentMerge),
    index("restack_jobs_state").on(t.state, t.createdAt),
    index("restack_jobs_account_repo").on(t.accountId, t.reviewRepoId, t.createdAt),
  ],
);

// The declined findings of a pull request of an enrolled repository, to be
// drafted into learnings by `ocra learn feedback` in the runner
// (src/db/learn-jobs.ts): one row per pull request, queued again by each
// thread a person answers or resolves. `again` is set by one that arrives
// while its run is under way, which the run's end then queues once more.
export const learnJobs = sqliteTable(
  "learn_jobs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    state: text("state", { enum: REVIEW_JOB_STATES }).notNull().default("queued"),
    again: integer("again", { mode: "boolean" }).notNull().default(false),
    attempts: integer("attempts").notNull().default(0),
    notBefore: integer("not_before", { mode: "timestamp_ms" }),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    error: text("error"),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("learn_jobs_pull").on(t.reviewRepoId, t.number),
    index("learn_jobs_state").on(t.state, t.createdAt),
    index("learn_jobs_account_repo").on(t.accountId, t.reviewRepoId, t.finishedAt),
  ],
);

// The fix loop of a pull request of an enrolled repository (ADR-0078,
// src/db/mend-jobs.ts): one row per pull request, queued again by each
// finding a person asks ocra to fix, as learn_jobs is by each thread. Each
// run is one round of `ocra mend` in the runner over the findings that wait
// (mend_items); `loop` is what that round printed for the next one.
export const mendJobs = sqliteTable(
  "mend_jobs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    state: text("state", { enum: REVIEW_JOB_STATES }).notNull().default("queued"),
    again: integer("again", { mode: "boolean" }).notNull().default(false),
    attempts: integer("attempts").notNull().default(0),
    notBefore: integer("not_before", { mode: "timestamp_ms" }),
    leaseUntil: integer("lease_until", { mode: "timestamp_ms" }),
    error: text("error"),
    /** How its last round ended, and the commit that round made. */
    outcome: text("outcome", { enum: MEND_OUTCOMES }),
    commitSha: text("commit_sha"),
    /** The contract's mendStateSchema: attempts per finding, rounds and spend so far. */
    loop: text("loop", { mode: "json" }).$type<MendState>(),
    /** The head's failed checks wait for the next round (`ocra mend --checks`). */
    checks: integer("checks", { mode: "boolean" }).notNull().default(false),
    /** The head whose failed CI last asked for that: a head asks once. */
    checksHead: text("checks_head"),
    /** What the last round did with each failed check it worked on. */
    checkItems: text("check_items", { mode: "json" }).$type<MendCheckView[]>(),
    /** A person asked for the pull request's merge conflicts: they wait for the next round. */
    conflicts: integer("conflicts", { mode: "boolean" }).notNull().default(false),
    /**
     * The conflicts were asked of a repository that does not let ocra merge
     * its base branch: the round proposes a resolution and writes nothing.
     */
    suggest: integer("suggest", { mode: "boolean" }).notNull().default(false),
    /** What the last round did with each conflicted file it was given; rounds before regions were kept have none. */
    conflictItems: text("conflict_items", { mode: "json" }).$type<
      (Omit<MendConflictView, "regions"> & Partial<Pick<MendConflictView, "regions">>)[]
    >(),
    /** `@ocra-cloud stop` came during a round: the loop runs none after it until it is asked again. */
    stop: integer("stop", { mode: "boolean" }).notNull().default(false),
    /** The bot put the fixing label on the pull request, which it takes off once no round waits or runs. */
    labeled: integer("labeled", { mode: "boolean" }).notNull().default(false),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("mend_jobs_pull").on(t.reviewRepoId, t.number),
    index("mend_jobs_state").on(t.state, t.createdAt),
    index("mend_jobs_account_repo").on(t.accountId, t.reviewRepoId, t.number),
  ],
);

// A finding a person asked ocra to fix, in its pull request's loop: one per
// finding, by the unique index, so a second click answers the first. It
// waits while `outcome` is null; a round of the loop then says what became
// of it, and `commitSha` names the commit that fixed it.
export const mendItems = sqliteTable(
  "mend_items",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    jobId: text("job_id")
      .notNull()
      .references(() => mendJobs.id, { onDelete: "cascade" }),
    findingId: text("finding_id")
      .notNull()
      .references(() => findings.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    outcome: text("outcome", { enum: MEND_ITEM_OUTCOMES }),
    reason: text("reason", { enum: MEND_ITEM_REASONS }),
    cause: text("cause", { enum: FIX_FAILURE_CAUSES }),
    commitSha: text("commit_sha"),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("mend_items_account_finding").on(t.accountId, t.findingId),
    index("mend_items_job").on(t.jobId, t.createdAt),
    index("mend_items_finding").on(t.findingId),
  ],
);
