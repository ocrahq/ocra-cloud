import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  CODE_PLATFORMS,
  type PullChecks,
  type PullFilters,
  type PullItem,
  type PullReview,
  REVIEW_CHAT_ROLES,
  THREAD_DISMISSAL_STATES,
} from "../../shared/index.js";
import { accountId, createdAt } from "./accounts.js";
import { reviewRepos } from "./auto-review.js";

const PULL_INDEX_STATES = ["open", "closed", "merged"] as const;

const PULL_CHECK_STATES = [
  "passing",
  "failing",
  "pending",
] as const satisfies NonNullable<PullChecks>[];

const PULL_REVIEW_STATES = [
  "approved",
  "changes_requested",
  "required",
] as const satisfies NonNullable<PullReview>[];

// The account's own inbox sections, in position order, one name once.
export const pullViews = sqliteTable(
  "pull_views",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    name: text("name").notNull(),
    filters: text("filters", { mode: "json" }).$type<PullFilters>().notNull(),
    position: integer("position").notNull(),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("pull_views_account_position").on(t.accountId, t.position),
    uniqueIndex("pull_views_account_name").on(t.accountId, t.name),
  ],
);

// When the account last saw each pull request: the platform's updated_at
// and head it saw then, so the inbox tells what changed since. A mark never
// moves to an older updated_at; `unread` is the account's own "unread again".
export const pullSeen = sqliteTable(
  "pull_seen",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    // Lower case: platforms compare repository paths without case.
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    head: text("head"),
    unread: integer("unread", { mode: "boolean" }).notNull().default(false),
    seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_seen_account_pull").on(t.accountId, t.platform, t.repo, t.number),
    index("pull_seen_account_seen").on(t.accountId, t.seenAt),
  ],
);

// The files of a GitLab merge request the account ticked as viewed, with
// the file's version then (a hash of its diff, src/platforms/gitlab-changes.ts):
// a tick counts only while the version matches, so a file that changed in a
// later head reads as not viewed. GitHub keeps its own (viewerViewedState).
export const pullFileViews = sqliteTable(
  "pull_file_views",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    // Lower case: platforms compare repository paths without case.
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    path: text("path").notNull(),
    sha: text("sha").notNull(),
    viewedAt: integer("viewed_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_file_views_file").on(t.accountId, t.platform, t.repo, t.number, t.path),
    index("pull_file_views_account_viewed").on(t.accountId, t.viewedAt),
  ],
);

// An enrolled repository's pull request as its platform said it ended:
// merged or closed, one row per pull request; a later close (after a
// reopen) replaces an earlier one. The title is the platform's, as sent.
export const closedPulls = sqliteTable(
  "closed_pulls",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    merged: integer("merged", { mode: "boolean" }).notNull(),
    openedAt: integer("opened_at", { mode: "timestamp_ms" }),
    closedAt: integer("closed_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("closed_pulls_pull").on(t.reviewRepoId, t.number),
    index("closed_pulls_account_closed").on(t.accountId, t.closedAt),
  ],
);

// How an enrolled repository's pull request moved before it ended, from
// its platform's webhooks (src/auto-review/flows.ts): one row per pull
// request. The first times keep the earliest delivered; title, author,
// size and draft the latest. seen_at is the last event, for retention.
export const pullFlows = sqliteTable(
  "pull_flows",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    author: text("author"),
    // The platform's id of the author, which outlives a renamed login.
    authorId: text("author_id"),
    draft: integer("draft", { mode: "boolean" }).notNull().default(false),
    // Lines added plus deleted, where the platform says (GitHub).
    size: integer("size"),
    openedAt: integer("opened_at", { mode: "timestamp_ms" }),
    readyAt: integer("ready_at", { mode: "timestamp_ms" }),
    reopenedAt: integer("reopened_at", { mode: "timestamp_ms" }),
    firstReviewRequestedAt: integer("first_review_requested_at", { mode: "timestamp_ms" }),
    firstReviewAt: integer("first_review_at", { mode: "timestamp_ms" }),
    firstApprovalAt: integer("first_approval_at", { mode: "timestamp_ms" }),
    seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_flows_pull").on(t.reviewRepoId, t.number),
    index("pull_flows_account_seen").on(t.accountId, t.seenAt),
  ],
);

// The open pull requests of an enrolled repository, and those that closed
// lately, as its webhooks, the daily reconciliation and the account's own
// live inbox listings last said (src/pull/index/), so the inbox can be
// answered without asking the platform (src/pull/index/inbox.ts). A source
// older than the row (its platform update time, changedAt) changes nothing;
// every write compares revision, so two never interleave. Checks and the
// review decision are only ever the live listing's.
export const pullIndex = sqliteTable(
  "pull_index",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    /** The platform's own id of it: GitHub's node id, GitLab's global id. */
    pullId: text("pull_id"),
    title: text("title").notNull(),
    url: text("url").notNull(),
    author: text("author"),
    authorId: text("author_id"),
    authorAvatar: text("author_avatar"),
    draft: integer("draft", { mode: "boolean" }).notNull().default(false),
    state: text("state", { enum: PULL_INDEX_STATES }).notNull(),
    openedAt: integer("opened_at", { mode: "timestamp_ms" }).notNull(),
    /** When the platform says it last changed: what orders the sources. */
    changedAt: integer("changed_at", { mode: "timestamp_ms" }).notNull(),
    mergedAt: integer("merged_at", { mode: "timestamp_ms" }),
    closedAt: integer("closed_at", { mode: "timestamp_ms" }),
    labels: text("labels", { mode: "json" }).notNull().$type<string[]>(),
    additions: integer("additions"),
    deletions: integer("deletions"),
    head: text("head"),
    /** Its branch names; null when its head is in a fork. */
    headBranch: text("head_branch"),
    baseBranch: text("base_branch"),
    /** The platform's ids of the users whose review it asks now. */
    reviewerIds: text("reviewer_ids", { mode: "json" }).notNull().$type<string[]>(),
    assigneeIds: text("assignee_ids", { mode: "json" }).notNull().$type<string[]>(),
    checks: text("checks", { enum: PULL_CHECK_STATES }),
    mergeGate: text("merge_gate").$type<NonNullable<PullItem["mergeGate"]>>(),
    review: text("review", { enum: PULL_REVIEW_STATES }),
    revision: integer("revision").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_index_pull").on(t.reviewRepoId, t.number),
    index("pull_index_account_state").on(t.accountId, t.state, t.changedAt),
  ],
);

// A review someone other than the author submitted on an enrolled
// repository's pull request, once per platform review (an approval on
// GitLab, once per approver), for reviewer load.
export const pullReviews = sqliteTable(
  "pull_reviews",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    reviewKey: text("review_key").notNull(),
    reviewer: text("reviewer").notNull(),
    approved: integer("approved", { mode: "boolean" }).notNull(),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_reviews_review").on(t.reviewRepoId, t.reviewKey),
    index("pull_reviews_account_submitted").on(t.accountId, t.submittedAt),
  ],
);

// A review thread started on an enrolled repository's pull request, from its
// platform's webhooks: who started it (the platform's id), and when someone
// else and the starter last wrote in it, for thread_replied and the inbox's
// replies waiting. One row per platform thread (GitHub's first comment id,
// GitLab's discussion id), the earliest start kept; a thread started before
// ocra kept threads is not on record. Kept like pull_flows (seenAt).
export const reviewThreads = sqliteTable(
  "review_threads",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    threadKey: text("thread_key").notNull(),
    starterId: text("starter_id").notNull(),
    starterLogin: text("starter_login").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    // The newest reply by someone else, and by the starter, by the platform's clock.
    repliedAt: integer("replied_at", { mode: "timestamp_ms" }),
    starterRepliedAt: integer("starter_replied_at", { mode: "timestamp_ms" }),
    seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("review_threads_thread").on(t.reviewRepoId, t.threadKey),
    index("review_threads_pull").on(t.reviewRepoId, t.number, t.starterId),
    index("review_threads_account_seen").on(t.accountId, t.seenAt),
  ],
);

// A review thread that ocra's comment of a finding started on an enrolled
// repository's pull request, from its platform's webhooks
// (src/notify/finding-thread-hooks.ts): the finding's fingerprint, read
// from the comment's marker, whether a person resolved the thread or opened
// it again (who, by platform login, and when), and the newest reply a
// person wrote in it, the reason the engine's learnings read. One row per
// platform thread; the reply's text is redacted and cut like a finding's,
// kept only when the account keeps that finding, and dropped when the
// account deletes its findings. Kept like review_threads (seenAt).
export const findingThreads = sqliteTable(
  "finding_threads",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    // The repository as a review's prRepository names it, lower case.
    repository: text("repository").notNull(),
    number: integer("number").notNull(),
    threadKey: text("thread_key").notNull(),
    fingerprint: text("fingerprint").notNull(),
    // The platform's id of who wrote the comment: its own replies and resolutions are not a person's.
    starterId: text("starter_id").notNull(),
    state: text("state", { enum: THREAD_DISMISSAL_STATES }),
    stateBy: text("state_by"),
    stateAt: integer("state_at", { mode: "timestamp_ms" }),
    reason: text("reason"),
    reasonBy: text("reason_by"),
    reasonAt: integer("reason_at", { mode: "timestamp_ms" }),
    reasonRedacted: integer("reason_redacted", { mode: "boolean" }).notNull().default(false),
    reasonTruncated: integer("reason_truncated", { mode: "boolean" }).notNull().default(false),
    seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
    // The platform's id of ocra's comment that starts the thread, which its
    // reactions are read by: GitHub's review comment id (the thread key),
    // GitLab's note id. Null on a GitLab thread kept before it was.
    commentId: text("comment_id"),
    // When its comment's reactions were last read: reads are spaced by it.
    reactionsAt: integer("reactions_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    uniqueIndex("finding_threads_thread").on(t.reviewRepoId, t.threadKey),
    index("finding_threads_pull").on(t.accountId, t.repository, t.number),
    index("finding_threads_account_seen").on(t.accountId, t.seenAt),
  ],
);

// The directories a reviewed pull request of an enrolled repository
// changes, top-level and second-level, at most MAX_PULL_PREFIXES of them,
// as read at the head its latest review saw, for suggested reviewers
// (src/review-paths.ts). A newer head replaces the set.
export const pullPaths = sqliteTable(
  "pull_paths",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    head: text("head").notNull(),
    prefix: text("prefix").notNull(),
    seenAt: integer("seen_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_paths_prefix").on(t.reviewRepoId, t.number, t.prefix),
    index("pull_paths_account_seen").on(t.accountId, t.seenAt),
  ],
);

// A review asked of a user on an enrolled repository's pull request, from
// its platform's webhooks (src/auto-review/requests.ts): one row per pull
// request and reviewer, by the platform's id of the reviewer. A later ask
// moves requested_at, the reviewer's review or the ask's removal done_at;
// the ask still waits while done_at is before requested_at. For reminders.
export const reviewRequests = sqliteTable(
  "review_requests",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    reviewerId: text("reviewer_id").notNull(),
    // The reviewer's login when asked, where the event names it.
    reviewer: text("reviewer"),
    requestedAt: integer("requested_at", { mode: "timestamp_ms" }).notNull(),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("review_requests_pull_reviewer").on(t.reviewRepoId, t.number, t.reviewerId),
    index("review_requests_account_requested").on(t.accountId, t.requestedAt),
  ],
);

// "Ask ocra" on a pull request's page: the account's questions about the
// pull request and the answers, at most MAX_PULL_CHAT_MESSAGES per pull
// request (src/db/pull-chat.ts), each question with the finding or file it
// was asked about. Deleted after RETENTION_DAYS, with the account, and when
// it stops sharing findings.
export const pullChatMessages = sqliteTable(
  "pull_chat_messages",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    // Lower case: platforms compare repository paths without case.
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    role: text("role", { enum: REVIEW_CHAT_ROLES }).notNull(),
    text: text("text").notNull(),
    findingId: text("finding_id"),
    file: text("file"),
    createdAt: createdAt(),
  },
  (t) => [
    index("pull_chat_messages_account_pull").on(
      t.accountId,
      t.platform,
      t.repo,
      t.number,
      t.createdAt,
    ),
    index("pull_chat_messages_account_created").on(t.accountId, t.createdAt),
  ],
);

/** The tables scoped by account, by the name scoped() uses. */
// Each head an enrolled repository's pull request has had, from its
// platform's webhooks (src/pull/versions/hooks.ts): one row per head, the
// first push of it kept, for the pull request page's versions
// (src/pull/versions.ts), which adds what the platform still lists.
export const pullVersions = sqliteTable(
  "pull_versions",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    head: text("head").notNull(),
    pushedAt: integer("pushed_at", { mode: "timestamp_ms" }).notNull(),
    /** Pushed by opening the pull request: no version came before it. */
    opened: integer("opened", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_versions_head").on(t.reviewRepoId, t.number, t.head),
    index("pull_versions_pull").on(t.reviewRepoId, t.number, t.pushedAt),
    index("pull_versions_account_pushed").on(t.accountId, t.pushedAt),
  ],
);
