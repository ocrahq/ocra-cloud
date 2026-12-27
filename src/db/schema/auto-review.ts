import { MEND_LEVELS } from "@open-cr-agent/cloud-contract";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  CODE_PLATFORMS,
  COMMENT_COMMAND_OUTCOMES,
  COMMENT_COMMANDS,
  DEFAULT_LEARN_MODE,
  DEFAULT_MEND_LEVEL,
  DEFAULT_SHIP_LEVEL,
  LEARN_MODES,
  MAX_SHIP_ROUNDS,
  REPO_PAUSES,
  REVIEW_DEPTHS,
  SHIP_LEVELS,
} from "../../shared/index.js";
import { accountId, createdAt } from "./accounts.js";

// A repository whose pull requests the server reviews itself (ADR-0046).
// One account enrolls it and pays for its reviews: platform, host and id
// are unique across accounts.
export const reviewRepos = sqliteTable(
  "review_repos",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    host: text("host").notNull(),
    platformRepoId: text("platform_repo_id").notNull(),
    fullName: text("full_name").notNull(),
    webhookSecretHash: text("webhook_secret_hash"),
    createdAt: createdAt(),
    /** Whether a blocking check that waits on the head's review keeps the merge pending. */
    holdUnreviewed: integer("hold_unreviewed", { mode: "boolean" }).notNull().default(true),
    /** How thorough its hosted reviews are (src/shared/review-depths.ts). */
    reviewDepth: text("review_depth", { enum: REVIEW_DEPTHS }).notNull().default("standard"),
    /** Whether a pull request is reviewed when it opens or gains commits; off leaves only reviews a person asks for. */
    automatic: integer("automatic", { mode: "boolean" }).notNull().default(true),
    firstPass: integer("first_pass", { mode: "boolean" }).notNull().default(false),
    /** What becomes of the findings people decline in their threads (src/shared/auto-review.ts). */
    learn: text("learn", { enum: LEARN_MODES }).notNull().default(DEFAULT_LEARN_MODE),
    /** When the daily reconciliation (src/reconcile.ts) last claimed it; once per UTC day. */
    reconciledAt: integer("reconciled_at", { mode: "timestamp_ms" }),
    // A GitLab project or group access token the account gave for this
    // project, encrypted like a model key and bound to this row
    // (src/platforms/repo-token.ts); its bot posts the reviews in place of
    // GITLAB_BOT_TOKEN's. Never answered, never exported.
    accessTokenWrappedKey: text("access_token_wrapped_key"),
    accessTokenCiphertext: text("access_token_ciphertext"),
    /** The username of the token's bot user, as GitLab answered when it was given. */
    accessTokenBot: text("access_token_bot"),
    /** The GitLab project hook ocra added itself (src/auto-review/gitlab-hook.ts), removed on unenroll. */
    webhookId: text("webhook_id"),
    /** When a webhook last said one of its pull requests changed (src/db/pull-changes.ts), for the inbox's refresh. */
    pullsChangedAt: integer("pulls_changed_at", { mode: "timestamp_ms" }),
    /** When the reconciliation last read all its open pull requests into pull_index. */
    pullsIndexedAt: integer("pulls_indexed_at", { mode: "timestamp_ms" }),
    /** Why its jobs are paused (src/auto-review/lifecycle.ts); null while it runs. */
    paused: text("paused", { enum: REPO_PAUSES }),
    /**
     * Whether the bot rebases and force-pushes the pull requests stacked on
     * one that merged (src/stack-merge/restack.ts); off, it only moves their base.
     */
    restack: integer("restack", { mode: "boolean" }).notNull().default(false),
    /**
     * How far a fix asked of ocra goes here (src/auto-review/mend-work.ts):
     * proposed for a person to commit, or committed to the branch by the bot.
     */
    mend: text("mend", { enum: MEND_LEVELS }).notNull().default(DEFAULT_MEND_LEVEL),
    /**
     * Whether a round also starts, unasked, when the repository's own CI
     * fails on a pull request's head, to fix what failed. Only at the level
     * `commit`.
     */
    mendChecks: integer("mend_checks", { mode: "boolean" }).notNull().default(false),
    /** Whether a round pushes merge conflicts resolved as a merge of the base (ADR-0079); `commit` only. */
    mendConflicts: integer("mend_conflicts", { mode: "boolean" }).notNull().default(false),
    /** How far ocra goes in Ship mode (src/auto-review/ship.ts); Classic reads the ones above. */
    shipLevel: text("ship_level", { enum: SHIP_LEVELS }).notNull().default(DEFAULT_SHIP_LEVEL),
    /** At the Ship level: failed checks, conflicts, drafts each fixed unasked or not, and merging. */
    shipChecks: integer("ship_checks", { mode: "boolean" }).notNull().default(true),
    shipConflicts: integer("ship_conflicts", { mode: "boolean" }).notNull().default(true),
    shipDrafts: integer("ship_drafts", { mode: "boolean" }).notNull().default(false),
    shipMerge: integer("ship_merge", { mode: "boolean" }).notNull().default(false),
    /** What the maintainers tell every fix ocra makes here (`ocra mend --instructions`). */
    shipInstructions: text("ship_instructions"),
    /** Logins whose pull requests Ship acts on unasked; null for everyone's. */
    shipRunsFor: text("ship_runs_for", { mode: "json" }).$type<string[]>(),
    /** Logins whose pull requests Ship fixes only when a person asks. */
    shipExcluded: text("ship_excluded", { mode: "json" }).$type<string[]>(),
    /** Fix rounds Ship starts unasked on one pull request; a person's ask may run more. */
    shipRounds: integer("ship_rounds").notNull().default(MAX_SHIP_ROUNDS),
  },
  (t) => [
    uniqueIndex("review_repos_platform_repo").on(t.platform, t.host, t.platformRepoId),
    index("review_repos_account").on(t.accountId),
    index("review_repos_reconciled").on(t.reconciledAt),
  ],
);

// A GitHub App installation whose repositories one account enrolls for
// auto review as they are added to it (src/auto-review/auto-enroll.ts).
// One account per installation, as one per repository: the unique index
// decides which.
export const autoEnrollInstallations = sqliteTable(
  "auto_enroll_installations",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    host: text("host").notNull(),
    installationId: text("installation_id").notNull(),
    /** The user or organisation it is installed on, as GitHub names it. */
    owner: text("owner").notNull(),
    /** Whether the repositories it enrolls are reviewed as their pull requests open. */
    automatic: integer("automatic", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("auto_enroll_installations_installation").on(t.host, t.installationId),
    index("auto_enroll_installations_account").on(t.accountId),
  ],
);

// A GitLab group whose new projects one account enrolls for auto review
// (src/auto-review/group-sweep.ts): GitLab tells no hook of a new project
// on every tier, so a daily sweep lists the group's projects newer than
// the newest it saw. One account per group, as one per repository.
export const autoEnrollGroups = sqliteTable(
  "auto_enroll_groups",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    host: text("host").notNull(),
    groupId: text("group_id").notNull(),
    /** The group's path, as GitLab names it. */
    fullPath: text("full_path").notNull(),
    automatic: integer("automatic", { mode: "boolean" }).notNull().default(false),
    /** The highest project id seen: only projects above it are new. */
    lastProjectId: integer("last_project_id").notNull().default(0),
    /** When the sweep last claimed it; null before the first. */
    sweptAt: integer("swept_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("auto_enroll_groups_group").on(t.host, t.groupId),
    index("auto_enroll_groups_account").on(t.accountId),
    index("auto_enroll_groups_swept").on(t.sweptAt),
  ],
);

// Who is on a team (a GitHub team, a GitLab approval rule's group) a review
// was asked of (src/auto-review/teams.ts), read when its ask arrives and the copy
// here is older than its TTL: one row per account, platform host and team,
// by the reviewer id its asks carry in review_requests ("team:<id>").
// members holds the platform ids of its members as ",1,2,"; null when the
// platform refused the read, so a refusal is not asked again before the TTL.
export const reviewTeams = sqliteTable(
  "review_teams",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    host: text("host").notNull(),
    reviewerId: text("reviewer_id").notNull(),
    // org/slug, as the platform names the team.
    name: text("name").notNull(),
    members: text("members"),
    fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("review_teams_team").on(t.accountId, t.platform, t.host, t.reviewerId),
    index("review_teams_account_fetched").on(t.accountId, t.fetchedAt),
  ],
);

// An account's review targets (src/review-targets.ts): its default (scope
// "default", no repository) and an enrolled repository's own, which takes
// the default's place (scope is the repository's id). A null target sets
// none of that kind. One row per account and scope; removed with its
// repository.
export const reviewTargets = sqliteTable(
  "review_targets",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    scope: text("scope").notNull(),
    reviewRepoId: text("review_repo_id").references(() => reviewRepos.id, {
      onDelete: "cascade",
    }),
    firstReviewHours: integer("first_review_hours"),
    mergeDays: integer("merge_days"),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("review_targets_account_scope").on(t.accountId, t.scope),
    index("review_targets_repo").on(t.reviewRepoId),
  ],
);

// A comment that is an @ocra-cloud command on an enrolled repository's pull
// request (src/auto-review/commands.ts), one per comment: a webhook retried
// or delivered twice runs it once.
export const pullCommands = sqliteTable(
  "pull_commands",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    commentId: text("comment_id").notNull(),
    command: text("command", { enum: COMMENT_COMMANDS }).notNull(),
    outcome: text("outcome", { enum: COMMENT_COMMAND_OUTCOMES }).notNull().default("pending"),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("pull_commands_comment").on(t.reviewRepoId, t.commentId),
    index("pull_commands_account_created").on(t.accountId, t.createdAt),
  ],
);

// A pull request whose automatic reviews `@ocra-cloud pause` stopped, until
// `@ocra-cloud resume`: one row per pull request, so a second pause adds none.
export const pausedPulls = sqliteTable(
  "paused_pulls",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("paused_pulls_pull").on(t.reviewRepoId, t.number),
    index("paused_pulls_account").on(t.accountId, t.createdAt),
  ],
);
