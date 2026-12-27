import { RUNTIMES } from "@open-cr-agent/cloud-contract";
import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import {
  type AgentPrefs,
  type ApiTokenScope,
  CODE_PLATFORMS,
  DEFAULT_SHIP_LEVEL,
  type ModelChains,
  type ReviewSettings,
  SHIP_LEVELS,
  SHIP_MINE,
  SHIP_MODES,
  SIGN_IN_PROVIDERS,
} from "../../shared/index.js";

// Every table but accounts carries accountId, and is read and written only
// through scoped() in ./scoped.ts, which filters by it. The isolation test
// fails when a table here has no case there.

export const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`);

export const accountId = () =>
  text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" });

export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    login: text("login").notNull(),
    // ADR-0028: findings and their quoted code are uploaded only when on.
    shareFindings: integer("share_findings", { mode: "boolean" }).notNull().default(false),
    // Whether reviews this server runs keep their findings: null until it
    // runs the account's first one, which turns it on; false once switched off.
    hostedFindings: integer("hosted_findings", { mode: "boolean" }),
    // The repository-hash salt shared by the account's machines when sharing is on.
    salt: text("salt"),
    createdAt: createdAt(),
    // The last UTC day whose digest was sent, so that it goes once (src/notify/digest.ts).
    digestDay: text("digest_day"),
    // The weekly report's slot (UTC weekday 0 = Sunday, hour) and the last
    // slot sent, so that it goes once (src/notify/report.ts).
    reportWeekday: integer("report_weekday").notNull().default(1),
    reportHour: integer("report_hour").notNull().default(9),
    reportSentFor: integer("report_sent_for", { mode: "timestamp_ms" }),
    // When the inbox was first listed: a pull request with no read mark
    // updated before it reads as read (src/db/pull-seen.ts). Set once.
    inboxSince: integer("inbox_since", { mode: "timestamp_ms" }),
    // The IANA time zone a channel's quiet hours are read in (src/notify/reminders.ts).
    timeZone: text("time_zone").notNull().default("UTC"),
    // Whether the account matched SIGN_IN_ALLOW (src/sign-in-gate.ts): the
    // list's hash it was checked against, the answer, and when; and when
    // GitHub last could not answer, so that it is not asked on every request.
    signInAllowKey: text("sign_in_allow_key"),
    signInAllowed: integer("sign_in_allowed", { mode: "boolean" }),
    signInCheckedAt: integer("sign_in_checked_at", { mode: "timestamp_ms" }),
    signInTriedAt: integer("sign_in_tried_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("accounts_login").on(t.login)],
);

// Who signs in as an account: a sign-in provider's user, by the id it never
// reuses (a GitHub user id, an OpenID Connect `sub`).
export const identities = sqliteTable(
  "identities",
  {
    provider: text("provider", { enum: SIGN_IN_PROVIDERS }).notNull(),
    subject: text("subject").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.subject] }),
    index("identities_account").on(t.accountId),
  ],
);

// A signed-in browser or CLI. Only a hash of the token is stored.
export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    tokenHash: text("token_hash").notNull().unique(),
    kind: text("kind", { enum: ["web", "cli"] }).notNull(),
    label: text("label"),
    createdAt: createdAt(),
    // The access token's expiry. A CLI session also has a refresh token,
    // rotated on each use, that outlives it.
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    refreshHash: text("refresh_hash").unique(),
    // Fixed when the CLI session starts: rotation does not extend it.
    refreshExpiresAt: integer("refresh_expires_at", { mode: "timestamp_ms" }),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    // The pair before the last rotation. The access token stays valid until its
    // own expiry, for another process still using it; the refresh token, once
    // used again, either answers a lost response (within REFRESH_GRACE_MS of
    // rotatedAt) or revokes the session as stolen.
    prevTokenHash: text("prev_token_hash"),
    prevExpiresAt: integer("prev_expires_at", { mode: "timestamp_ms" }),
    prevRefreshHash: text("prev_refresh_hash"),
    rotatedAt: integer("rotated_at", { mode: "timestamp_ms" }),
    // A job can disappear before its CLI session. Null predates this marker.
    hostedJob: integer("hosted_job", { mode: "boolean" }),
  },
  (t) => [
    index("sessions_prev_token").on(t.prevTokenHash),
    index("sessions_prev_refresh").on(t.prevRefreshHash),
    index("sessions_account").on(t.accountId),
    // When the session ends (its last token expires), so retention finds
    // the ended ones without reading every session (audit C3).
    index("sessions_ends").on(sql`coalesce(${t.refreshExpiresAt}, ${t.expiresAt})`),
  ],
);

// A personal API token: a script's read-only way in (src/api-token-access.ts).
// Only the SHA-256 of its secret is kept; revoking it deletes the row.
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    prefix: text("prefix").notNull(),
    scopes: text("scopes", { mode: "json" }).notNull().$type<ApiTokenScope[]>(),
    createdAt: createdAt(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    // Written at most once a minute (API_TOKEN_TOUCH_MS), never on every call.
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("api_tokens_account").on(t.accountId), index("api_tokens_expires").on(t.expiresAt)],
);

// An `ocra login` in progress (RFC 8628). It is found by its codes before
// any account is known, so it is not an account table: approvedAccountId is
// set when a signed-in user approves it, and the CLI session is made then.
export const deviceCodes = sqliteTable("device_codes", {
  id: text("id").primaryKey(),
  deviceCodeHash: text("device_code_hash").notNull().unique(),
  userCode: text("user_code").notNull().unique(),
  label: text("label"),
  status: text("status", { enum: ["pending", "approved", "denied", "consumed"] })
    .notNull()
    .default("pending"),
  approvedAccountId: text("approved_account_id").references(() => accounts.id, {
    onDelete: "cascade",
  }),
  intervalSeconds: integer("interval_seconds").notNull().default(5),
  lastPolledAt: integer("last_polled_at", { mode: "timestamp_ms" }),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: createdAt(),
});

// A model provider key, encrypted with a data key that the master key wraps.
export const providerKeys = sqliteTable(
  "provider_keys",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    provider: text("provider").notNull(),
    wrappedKey: text("wrapped_key").notNull(),
    ciphertext: text("ciphertext").notNull(),
    last4: text("last4").notNull(),
    // The last check of the key against the provider: ok, invalid, error, or
    // unchecked when the provider has no way to check a key in advance.
    checkStatus: text("check_status", { enum: ["ok", "invalid", "error", "unchecked"] }),
    checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  // One key per provider: a save replaces it in place (audit D-hyg).
  (t) => [uniqueIndex("provider_keys_account_provider").on(t.accountId, t.provider)],
);

// Settings of an account, one row: the default models for a review with no
// models configured (ADR-0024 zero configuration).
// One row per account, keyed by it: a save is an upsert on the account.
export const preferences = sqliteTable("preferences", {
  accountId: accountId().primaryKey(),
  models: text("models", { mode: "json" }).$type<ModelChains>(),
  // The runtime and per-agent settings (ADR-0025), layered under a
  // repository's configuration by the CLI.
  runtime: text("runtime", { enum: RUNTIMES }),
  agents: text("agents", { mode: "json" }).$type<AgentPrefs>(),
  // The review's data settings (ADR-0027): never providers, extends or botLogin.
  settings: text("settings", { mode: "json" }).$type<ReviewSettings>(),
  // The id of the preference_versions row these values are: a save sets it
  // only while it is still the version the save started from (audit C6).
  version: text("version"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
});

// An account's Ship mode (src/shared/ship.ts), one row: which mode it is
// in, what its setup chose, and what ocra does on its own pull requests,
// merging them as the user included. No row is Classic, never set up.
export const shipSettings = sqliteTable("ship_settings", {
  accountId: accountId().primaryKey(),
  mode: text("mode", { enum: SHIP_MODES }).notNull().default("classic"),
  /** When the account finished Ship's setup the first time. */
  setUpAt: integer("set_up_at", { mode: "timestamp_ms" }),
  newRepos: text("new_repos", { enum: SHIP_LEVELS }).notNull().default(DEFAULT_SHIP_LEVEL),
  mine: text("mine", { enum: SHIP_MINE }).notNull().default("repository"),
  fixFindings: integer("fix_findings", { mode: "boolean" }).notNull().default(true),
  fixChecks: integer("fix_checks", { mode: "boolean" }).notNull().default(true),
  fixDrafts: integer("fix_drafts", { mode: "boolean" }).notNull().default(false),
  mergeMine: integer("merge_mine", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
  createdAt: createdAt(),
});

// Uses of a key and changes to an account, readable by its owner.
export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    kind: text("kind").notNull(),
    detail: text("detail", { mode: "json" }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  // Pages run newest first by (created_at, id), all kinds or one.
  (t) => [
    index("audit_events_account_created").on(t.accountId, t.createdAt, t.id),
    index("audit_events_account_kind_created").on(t.accountId, t.kind, t.createdAt, t.id),
  ],
);

// One model call through the gateway or the console: the audit log of key
// use, and the ledger of what each call used and cost, from the provider's
// own counts. Never a request or answer body.
export const gatewayCalls = sqliteTable(
  "gateway_calls",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    provider: text("provider").notNull(),
    path: text("path").notNull(),
    model: text("model"),
    status: integer("status").notNull(),
    /** The whole prompt, the cache reads and writes below included. */
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    cacheRead: integer("cache_read").notNull().default(0),
    cacheWrite5m: integer("cache_write_5m").notNull().default(0),
    cacheWrite1h: integer("cache_write_1h").notNull().default(0),
    /** Millionths of a US dollar at the model's list price; null when it has none. */
    costMicroUsd: integer("cost_micro_usd"),
    /** Which prices it was counted at (model-prices.ts's PRICES_VERSION, or "endpoint"). */
    priceVersion: text("price_version"),
    ms: integer("ms").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("gateway_calls_account_created").on(t.accountId, t.createdAt)],
);

// Each save of the preferences (ADR-0027): what was saved and which keys
// changed, so any version can be restored. The newest 50 are kept.
export const preferenceVersions = sqliteTable(
  "preference_versions",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    snapshot: text("snapshot", { mode: "json" }).notNull().$type<Record<string, unknown>>(),
    changed: text("changed", { mode: "json" }).notNull().$type<string[]>(),
    createdAt: createdAt(),
  },
  (t) => [index("preference_versions_account_created").on(t.accountId, t.createdAt)],
);

// What an account used on a UTC day, counted as it happens, so a cap is
// checked by reading a row or a few instead of counting the account's
// records (audit C1). Kept RETENTION_DAYS, like the records.
export const usageCounters = sqliteTable(
  "usage_counters",
  {
    accountId: accountId(),
    kind: text("kind", {
      enum: [
        "uploads",
        "gateway_calls",
        "findings",
        "email_confirmations",
        "slack_confirmations",
        "slack_lookups",
        "report_sends",
        "spend",
        "fix_requests",
      ],
    }).notNull(),
    /** The UTC date, YYYY-MM-DD. */
    day: text("day").notNull(),
    n: integer("n").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.kind, t.day] })],
);

// The account's token on a code platform (GitHub, GitLab, a self-hosted
// GitLab), one per platform and host, encrypted like a provider key and
// bound to the account, so the console can read what the user reaches
// there. Dropped when it no longer decrypts or its refresh is refused; the
// next connection stores a new one.
export const platformLinks = sqliteTable(
  "platform_links",
  {
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    /** The platform's host, such as github.com or gitlab.example.com. */
    host: text("host").notNull(),
    wrappedKey: text("wrapped_key").notNull(),
    ciphertext: text("ciphertext").notNull(),
    // The platform's id of the user the token is of (GitLab), which says
    // which pull request events are this account's own.
    userId: text("user_id"),
    // That user's login (GitLab), which says whom a comment's @-mention names.
    login: text("login"),
    // When a live inbox listing last matched what pull_index answers for the
    // user, and when a webhook last changed what it cannot hold
    // (src/pull/index/inbox.ts): the inbox is read from the index only
    // while the first is newer and recent.
    pullsVerifiedAt: integer("pulls_verified_at", { mode: "timestamp_ms" }),
    pullsStaleAt: integer("pulls_stale_at", { mode: "timestamp_ms" }),
    accessExpiresAt: integer("access_expires_at", { mode: "timestamp_ms" }),
    refreshExpiresAt: integer("refresh_expires_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.platform, t.host] })],
);

// The account's own limits, one row per account (src/shared/budget.ts):
// dailyCalls caps the gateway's calls a UTC day, up to the server's
// ceiling; dailyUsd and monthlyUsd cap what its reviews cost a UTC day and
// calendar month. Null leaves the default, 0 turns the limit off.
export const budgets = sqliteTable("budgets", {
  accountId: accountId().primaryKey(),
  dailyCalls: integer("daily_calls"),
  dailyUsd: real("daily_usd"),
  monthlyUsd: real("monthly_usd"),
  createdAt: createdAt(),
});
