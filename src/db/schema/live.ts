import { REVIEW_SOURCES, VERDICTS } from "@open-cr-agent/cloud-contract";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { LIVE_ROLES, LIVE_STATES } from "../../shared/index.js";
import { accountId, accounts, createdAt } from "./accounts.js";

// A review relayed while it runs (ADR-0056), by the CLI's run id; its
// events are kept by seq, first write wins. The share link, while it is on,
// is an HMAC of linkNonce (src/live/link.ts); a new nonce replaces it.
export const liveRuns = sqliteTable(
  "live_runs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    runId: text("run_id").notNull(),
    repoHash: text("repo_hash").notNull(),
    source: text("source", { enum: REVIEW_SOURCES }).notNull(),
    prRepository: text("pr_repository"),
    prNumber: integer("pr_number"),
    target: text("target").notNull().default(""),
    state: text("state", { enum: LIVE_STATES }).notNull().default("running"),
    verdict: text("verdict", { enum: VERDICTS }),
    events: integer("events").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    linkNonce: text("link_nonce"),
    linkRole: text("link_role", { enum: LIVE_ROLES }),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("live_runs_account_run").on(t.accountId, t.runId),
    index("live_runs_account_updated").on(t.accountId, t.updatedAt),
  ],
);

export const liveEvents = sqliteTable(
  "live_events",
  {
    accountId: accountId(),
    liveRunId: text("live_run_id")
      .notNull()
      .references(() => liveRuns.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    kind: text("kind").notNull(),
    data: text("data", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    at: text("at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.liveRunId, t.seq] }),
    index("live_events_account_run").on(t.accountId, t.liveRunId, t.seq),
  ],
);

// Who else the owner lets see a run, and whether they may comment.
export const liveGrants = sqliteTable(
  "live_grants",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    liveRunId: text("live_run_id")
      .notNull()
      .references(() => liveRuns.id, { onDelete: "cascade" }),
    granteeId: text("grantee_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    role: text("role", { enum: LIVE_ROLES }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("live_grants_run_grantee").on(t.liveRunId, t.granteeId),
    index("live_grants_account_run").on(t.accountId, t.liveRunId, t.createdAt),
    index("live_grants_grantee").on(t.granteeId, t.createdAt),
  ],
);

// What the owner and the people they let comment wrote about the run; a
// finding's comment names it by the run's finding id.
export const liveComments = sqliteTable(
  "live_comments",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    liveRunId: text("live_run_id")
      .notNull()
      .references(() => liveRuns.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => accounts.id, { onDelete: "set null" }),
    authorLogin: text("author_login").notNull(),
    findingId: text("finding_id"),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("live_comments_run_created").on(t.liveRunId, t.createdAt),
    index("live_comments_account_created").on(t.accountId, t.createdAt),
  ],
);
