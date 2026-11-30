import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { createdAt } from "./accounts.js";

// Counts of a UTC day for the caps no account can be held to: login codes
// are asked for before anyone signs in (audit C1). Kept for the day only.
export const serviceCounters = sqliteTable(
  "service_counters",
  {
    /** What is counted: "device_codes" for the service, "device_codes:<key>" per network. */
    name: text("name").notNull(),
    /** The UTC date, YYYY-MM-DD. */
    day: text("day").notNull(),
    /** A count; for spend, millionths of a US dollar. */
    n: integer("n").notNull().default(0),
  },
  // Day first: retention deletes past days by it.
  (t) => [primaryKey({ columns: [t.day, t.name] })],
);

/**
 * A rate limit's current window per key, for self-hosted servers that run
 * several processes against one database (RATE_LIMITS=database). Unused on
 * Workers, where the rate limiting bindings count.
 */
export const rateWindows = sqliteTable(
  "rate_windows",
  {
    /** The limit and what it counts, as "gateway:<account id>" or "device_codes:<address>". */
    key: text("key").primaryKey(),
    /** When the window began, in milliseconds. */
    start: integer("start").notNull(),
    n: integer("n").notNull(),
  },
  // Retention deletes windows long over by it.
  (t) => [index("rate_windows_start").on(t.start)],
);

/**
 * The remote runners that ask this deployment for hosted jobs
 * (src/auto-review/runner-api.ts), by the name each gives itself: when one
 * last asked is how the console tells whether reviews will start. No
 * account's: a runner serves the deployment.
 */
export const reviewRunners = sqliteTable("review_runners", {
  name: text("name").primaryKey(),
  version: text("version").notNull(),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * A self-hosted server's settings saved from its setup page (src/setup/), by
 * the name of the environment variable each stands for; a variable set in
 * the environment wins. A secret is sealed under the master key. No
 * account's: the server's.
 */
export const serverSettings = sqliteTable("server_settings", {
  name: text("name").primaryKey(),
  /** The value, or a secret's sealed form: its wrapped data key, a dot, its ciphertext. */
  value: text("value").notNull(),
  sealed: integer("sealed", { mode: "boolean" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/**
 * A platform webhook delivery whose signature or secret proved it
 * (src/inbound/), one per platform, host and the platform's delivery id, so
 * a redelivery does nothing. `work` holds what its side effects still need,
 * only the fields they read (src/inbound/fields.ts), until they are done or
 * given up; a runner takes an attempt by moving retryAt past its lease,
 * compare-and-set on attempts. No account's: it arrives for a repository
 * before any account is known, and it may concern none.
 */
export const inboundEvents = sqliteTable(
  "inbound_events",
  {
    id: text("id").primaryKey(),
    platform: text("platform", { enum: ["github", "gitlab"] }).notNull(),
    host: text("host").notNull(),
    deliveryId: text("delivery_id").notNull(),
    event: text("event").notNull(),
    /** The platform's id of the repository, which a sweep takes turns by. */
    repo: text("repo").notNull(),
    state: text("state", { enum: ["pending", "done", "failed"] })
      .notNull()
      .default("pending"),
    attempts: integer("attempts").notNull().default(1),
    work: text("work", { mode: "json" }).$type<unknown>(),
    retryAt: integer("retry_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("inbound_events_delivery").on(t.platform, t.host, t.deliveryId),
    index("inbound_events_retry").on(t.retryAt),
    index("inbound_events_created").on(t.createdAt),
  ],
);
