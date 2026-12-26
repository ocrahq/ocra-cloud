import {
  FINDING_RULE_KINDS,
  REVIEW_SOURCES,
  RISK_TIERS,
  SEVERITIES,
  VERDICTS,
  VERIFICATIONS,
} from "@open-cr-agent/cloud-contract";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  DISMISS_REASONS,
  FINDING_STATUSES,
  FIXED_VIA,
  type LinkedTaskView,
  type MergeCheckVerdictView,
  REVIEW_CHAT_ROLES,
  type ReviewerCounts,
  type ReviewTraceView,
  type ReviewWalkthroughView,
  type TestPlanView,
} from "../../shared/index.js";
import { accountId, createdAt } from "./accounts.js";

// Review metadata the CLI uploads after a review: counts only. The
// repository is a hash salted on the user's machine, so the server cannot
// tell which repository it is; no paths, titles, findings text or code.
export const reviews = sqliteTable(
  "reviews",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    runId: text("run_id").notNull(),
    repoHash: text("repo_hash").notNull(),
    source: text("source", { enum: REVIEW_SOURCES }).notNull(),
    tier: text("tier", { enum: RISK_TIERS }),
    verdict: text("verdict", { enum: VERDICTS }),
    complete: integer("complete", { mode: "boolean" }).notNull().default(true),
    findings: integer("findings").notNull().default(0),
    critical: integer("critical").notNull().default(0),
    warning: integer("warning").notNull().default(0),
    suggestion: integer("suggestion").notNull().default(0),
    filesReviewed: integer("files_reviewed").notNull().default(0),
    filesNotReviewed: integer("files_not_reviewed").notNull().default(0),
    tasksCompleted: integer("tasks_completed").notNull().default(0),
    tasksFailed: integer("tasks_failed").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    ocraVersion: text("ocra_version"),
    // ADR-0038: the pull request a PR-mode review was of; null for other reviews.
    prRepository: text("pr_repository"),
    prNumber: integer("pr_number"),
    prHeadSha: text("pr_head_sha"),
    // The pull request's linked tasks as uploaded; null when the review did not look them up.
    linkedTasks: text("linked_tasks", { mode: "json" }).$type<LinkedTaskView[]>(),
    // The ids of the learnings the review was given; null when the upload did not say.
    learnings: text("learnings", { mode: "json" }).$type<(string | null)[]>(),
    // Its plain-language checks' outcomes; null when it was given none.
    mergeChecks: text("merge_checks", { mode: "json" }).$type<MergeCheckVerdictView[]>(),
    // ADR-0028, 1: numbers per reviewer and the run's outcomes; never text.
    byReviewer: text("by_reviewer", { mode: "json" }).$type<Record<string, ReviewerCounts>>(),
    verification: text("verification", { mode: "json" }).$type<Partial<Record<string, number>>>(),
    fixed: integer("fixed").notNull().default(0),
    dismissed: integer("dismissed").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reviews_account_run").on(t.accountId, t.runId),
    index("reviews_account_created").on(t.accountId, t.createdAt),
    // The inbox's verdict of each listed pull request: its newest review.
    index("reviews_account_pull").on(t.accountId, t.prNumber, t.createdAt),
  ],
);

// A finding of an uploaded review, only while the account shares findings
// (ADR-0028). Redacted and bounded; deleted with its review.
export const findings = sqliteTable(
  "findings",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    reviewer: text("reviewer").notNull(),
    severity: text("severity", { enum: SEVERITIES }).notNull(),
    category: text("category"),
    verification: text("verification", { enum: VERIFICATIONS }),
    file: text("file").notNull(),
    lineStart: integer("line_start"),
    lineEnd: integer("line_end"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    suggestion: text("suggestion"),
    code: text("code"),
    redacted: integer("redacted", { mode: "boolean" }).notNull().default(false),
    truncated: integer("truncated", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    // What the account decided about the finding in the console, or what
    // its platform said of one still open (FINDING_STATUSES); after
    // createdAt, in the order the migration added them (insertReview names
    // every column in this order).
    status: text("status", { enum: FINDING_STATUSES }).notNull().default("open"),
    reason: text("reason", { enum: DISMISS_REASONS }),
    note: text("note"),
    decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
    // Where the finding was in the upload: the report's order, kept on any database.
    position: integer("position").notNull().default(0),
    // Its fix as the CLI sent it, unredacted and whole (the contract's
    // sharedFixSchema): lines of the reviewed head and their replacement.
    fixStartLine: integer("fix_start_line"),
    fixEndLine: integer("fix_end_line"),
    fixReplacement: text("fix_replacement"),
    // How it became fixed, set in the write that fixes it; null while not
    // fixed, and on one fixed before this column was added.
    fixedVia: text("fixed_via", { enum: FIXED_VIA }),
    // When a person resolved its comment's thread, from the console or on the
    // platform; cleared when they reopen it. A resolved thread says neither
    // fixed nor dismissed: an open finding becomes addressed (FINDING_STATUSES).
    threadResolvedAt: integer("thread_resolved_at", { mode: "timestamp_ms" }),
    // Kept by --ultra though the judge would drop it: `ocra fix` asks no fix
    // for it. False on a finding uploaded before this column was added.
    lowConfidence: integer("low_confidence", { mode: "boolean" }).notNull().default(false),
    // What the reviewer read to reach it, one redacted fact per entry; null when none was sent.
    evidence: text("evidence", { mode: "json" }).$type<string[]>(),
    // The 👍 and 👎 people gave its comment on the platform, as last read
    // (src/finding-reactions.ts), and when; 0 and null before any read.
    thumbsUp: integer("thumbs_up").notNull().default(0),
    thumbsDown: integer("thumbs_down").notNull().default(0),
    reactionsReadAt: integer("reactions_read_at", { mode: "timestamp_ms" }),
    // The rule or learning the finding says it applies, as the upload named
    // it (ADR-0080 of the engine); null when it named none, or before the
    // columns were added.
    ruleKind: text("rule_kind", { enum: FINDING_RULE_KINDS }),
    ruleId: text("rule_id"),
  },
  // review_id: a review's delete cascades here (by the user or retention).
  // findings_account_status_created leads with account_id, so it also
  // serves every read by account: one index per finding row written.
  (t) => [
    index("findings_review").on(t.reviewId),
    index("findings_account_status_created").on(t.accountId, t.status, t.createdAt, t.id),
  ],
);

// The issue the account opened from a finding, in the reviewed repository,
// as the user (src/finding-issues.ts): one per finding, so a second click
// answers the issue already opened. A row without a number is the claim of
// a creation in flight; one older than ISSUE_CLAIM_MS is taken over.
export const findingIssues = sqliteTable(
  "finding_issues",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    findingId: text("finding_id")
      .notNull()
      .references(() => findings.id, { onDelete: "cascade" }),
    // The finding's review, for its page; the finding's own cascade removes the row with it.
    reviewId: text("review_id").notNull(),
    number: integer("number"),
    url: text("url"),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  // finding_id first for the delete's cascade; the review page reads by (account_id, review_id).
  (t) => [
    uniqueIndex("finding_issues_finding").on(t.findingId, t.accountId, t.reviewId),
    index("finding_issues_account_review").on(t.accountId, t.reviewId),
  ],
);

// A review's walkthrough of the change (ADR-0047 of the engine), kept as
// shared findings are: only while the account shares them, redacted again
// on the server, and gone with its review.
export const reviewWalkthroughs = sqliteTable(
  "review_walkthroughs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    overview: text("overview").notNull(),
    groups: text("groups", { mode: "json" }).$type<ReviewWalkthroughView["groups"]>().notNull(),
    diagram: text("diagram"),
    redacted: integer("redacted", { mode: "boolean" }).notNull().default(false),
    truncated: integer("truncated", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("review_walkthroughs_review").on(t.reviewId),
    index("review_walkthroughs_account_created").on(t.accountId, t.createdAt),
  ],
);

// A review's trace (ADR-0081 of the engine): how the run came to its
// findings, kept as its walkthrough is: only while the account shares
// findings, redacted again on the server, gone with its review.
export const reviewTraces = sqliteTable(
  "review_traces",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    trace: text("trace", { mode: "json" }).$type<ReviewTraceView>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("review_traces_review").on(t.reviewId),
    index("review_traces_account_created").on(t.accountId, t.createdAt),
  ],
);

// Findings the account remembers (ADR-0028, 4), applied with a repository's
// .ocra/memory.json. Kept until deleted; at most 500 per repository.
export const accountMemory = sqliteTable(
  "account_memory",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    repoHash: text("repo_hash").notNull(),
    fingerprint: text("fingerprint").notNull(),
    file: text("file"),
    title: text("title"),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("account_memory_account_created").on(t.accountId, t.createdAt),
    index("account_memory_repo_created").on(t.accountId, t.repoHash, t.createdAt),
  ],
);

// The name the account gave a repository the CLI knows only by its hash
// (ADR-0028 keeps uploads to the hash). Kept until the account clears it.
export const repositories = sqliteTable(
  "repositories",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    repoHash: text("repo_hash").notNull(),
    name: text("name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("repositories_account_repo").on(t.accountId, t.repoHash)],
);

// "Ask ocra" about a review: the account's questions and the answers, kept
// as long as the review (deleted with it, by the user or retention) and at
// most MAX_CHAT_MESSAGES of them (./review-chat.ts).
export const reviewChatMessages = sqliteTable(
  "review_chat_messages",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    role: text("role", { enum: REVIEW_CHAT_ROLES }).notNull(),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  // review_id first for the delete's cascade; the account's reads go by
  // (account_id, review_id, created_at).
  (t) => [
    index("review_chat_messages_review").on(t.reviewId),
    index("review_chat_messages_account_review").on(t.accountId, t.reviewId, t.createdAt),
  ],
);

// One immutable snapshot per stored review. Decisions address a position
// in this snapshot and change only with a successful revision check.
export const reviewTestPlans = sqliteTable(
  "review_test_plans",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewId: text("review_id")
      .notNull()
      .references(() => reviews.id, { onDelete: "cascade" }),
    repository: text("repository").notNull(),
    number: integer("pr_number").notNull(),
    head: text("head").notNull(),
    base: text("base").notNull(),
    evidence: text("evidence", { mode: "json" }).$type<TestPlanView["evidence"]>().notNull(),
    decisions: text("decisions", { mode: "json" }).$type<TestPlanView["decisions"]>().notNull(),
    revision: integer("revision").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("review_test_plans_review").on(t.reviewId),
    index("review_test_plans_recent").on(t.accountId, t.repository, t.createdAt),
    index("review_test_plans_pull").on(
      t.accountId,
      t.repository,
      t.number,
      t.head,
      t.base,
      t.createdAt,
    ),
  ],
);
