import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  CODE_PLATFORMS,
  FEED_KINDS,
  NOTIFY_DELIVERY_ERRORS,
  NOTIFY_DELIVERY_STATES,
  NOTIFY_KINDS,
  NOTIFY_WHEN,
  type NotifyDeliveryEvent,
  type NotifyEvent,
  type NotifyWhen,
  REPORT_CADENCES,
  type ReportSection,
} from "../../shared/index.js";
import { accountId, createdAt } from "./accounts.js";

// A chat or an email address the account's reviews are announced in: the
// webhook's address or the email address, encrypted like a model key (a
// webhook is the chat's credential). An email address gets nothing until
// the link sent to it is opened: only its token's hash is kept, until then.
export const notifyChannels = sqliteTable(
  "notify_channels",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    kind: text("kind", { enum: NOTIFY_KINDS }).notNull(),
    name: text("name").notNull(),
    when: text("when", { enum: NOTIFY_WHEN }).notNull(),
    wrappedKey: text("wrapped_key").notNull(),
    ciphertext: text("ciphertext").notNull(),
    last4: text("last4").notNull(),
    lastStatus: text("last_status", { enum: ["ok", "failed"] }),
    lastSentAt: integer("last_sent_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
    confirmTokenHash: text("confirm_token_hash"),
    confirmExpiresAt: integer("confirm_expires_at", { mode: "timestamp_ms" }),
    digest: integer("digest", { mode: "boolean" }).notNull().default(false),
    weekly: integer("weekly", { mode: "boolean" }).notNull().default(false),
    events: text("events", { mode: "json" }).$type<NotifyEvent[]>().notNull().default([]),
    // After how many hours a waiting pull request is a reminder; none when null.
    reminderHours: integer("reminder_hours"),
    // The hours, in the account's time zone, no reminder goes: from start up to end.
    quietStart: integer("quiet_start"),
    quietEnd: integer("quiet_end"),
  },
  (t) => [index("notify_channels_account").on(t.accountId)],
);

// A pull request event a channel was told of (src/notify/pull-events.ts),
// kept so that a webhook delivered twice tells it once: the event is
// claimed here before its message goes. Kept a month.
export const notifySends = sqliteTable(
  "notify_sends",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    channelId: text("channel_id").notNull(),
    eventKey: text("event_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notify_sends_channel_event").on(t.channelId, t.eventKey),
    index("notify_sends_account_created").on(t.accountId, t.createdAt),
  ],
);

// A notice for the console's notification centre (src/notify/feed.ts): one
// the account's own user is told of, kept whether or not a channel hears
// of it, once per event (the unique key), with when it was read. Its text
// is plain and short, a comment's only as a redacted excerpt. Kept FEED_DAYS.
export const notificationFeed = sqliteTable(
  "notification_feed",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    eventKey: text("event_key").notNull(),
    kind: text("kind", { enum: FEED_KINDS }).notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    link: text("link").notNull(),
    repo: text("repo"),
    number: integer("number"),
    readAt: integer("read_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notification_feed_account_event").on(t.accountId, t.eventKey),
    index("notification_feed_account_created").on(t.accountId, t.createdAt, t.id),
    index("notification_feed_account_unread").on(t.accountId, t.readAt, t.createdAt),
  ],
);

// A GitLab release's notes the account holds until it publishes them
// (src/release-notes.ts): GitLab keeps no draft releases, and a release
// there makes its tag at once. One per repository and tag (the unique
// key); `version` counts the saves, and a save or publish names the
// version it read (compare-and-set). Kept RETENTION_DAYS after its last save.
export const releaseDrafts = sqliteTable(
  "release_drafts",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    repo: text("repo").notNull(),
    tag: text("tag").notNull(),
    target: text("target").notNull(),
    name: text("name").notNull(),
    body: text("body").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    uniqueIndex("release_drafts_account_repo_tag").on(t.accountId, t.platform, t.repo, t.tag),
    index("release_drafts_account_updated").on(t.accountId, t.updatedAt),
  ],
);

// A pull request event that came in a channel's quiet hours
// (src/notify/held.ts), held to go in one message when they end: its line
// made plain when it was held, and the pull request it links to. A notice
// is held once per channel (the unique key); the hourly run claims a
// channel's notices (claimedAt, compare-and-set) before their message
// goes, then deletes them. Dropped after two days.
export const notifyHeld = sqliteTable(
  "notify_held",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    channelId: text("channel_id").notNull(),
    eventKey: text("event_key").notNull(),
    event: text("event").$type<NotifyEvent>().notNull(),
    platform: text("platform", { enum: CODE_PLATFORMS }).notNull(),
    repo: text("repo").notNull(),
    number: integer("number").notNull(),
    line: text("line").notNull(),
    claimedAt: integer("claimed_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("notify_held_channel_event").on(t.channelId, t.eventKey),
    index("notify_held_account_created").on(t.accountId, t.createdAt),
  ],
);

// A delivery to a channel of any kind (src/notify/deliveries.ts): how its
// last attempt went, never what the endpoint, chat or mail server answered.
// Its body (what is sent, without the channel's address) is kept only
// while a retry is due (retryAt; a runner claims an attempt by moving it
// past its lease, compare-and-set on attempts) and cleared once it is
// delivered or given up. A channel keeps its newest deliveries only.
// whens, for a message only some settings of `when` take (a review's
// announcement, a digest, a report), holds those settings, so that a retry
// after the channel's was narrowed is given up as unwanted; null for the rest.
export const notifyDeliveries = sqliteTable(
  "notify_deliveries",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    channelId: text("channel_id").notNull(),
    event: text("event").$type<NotifyDeliveryEvent>().notNull(),
    state: text("state", { enum: NOTIFY_DELIVERY_STATES }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    status: integer("status"),
    error: text("error", { enum: NOTIFY_DELIVERY_ERRORS }),
    latencyMs: integer("latency_ms"),
    payload: text("payload"),
    retryAt: integer("retry_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    whens: text("whens", { mode: "json" }).$type<NotifyWhen[]>(),
  },
  (t) => [
    index("notify_deliveries_channel_created").on(t.accountId, t.channelId, t.createdAt),
    index("notify_deliveries_account_created").on(t.accountId, t.createdAt),
    index("notify_deliveries_retry").on(t.retryAt),
  ],
);

// A report the account defined (src/notify/scheduled-reports.ts): when it
// goes, in the account's time zone, which repositories it counts (null:
// every one), its sections and the channels it goes to.
export const scheduledReports = sqliteTable(
  "scheduled_reports",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    name: text("name").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    cadence: text("cadence", { enum: REPORT_CADENCES }).notNull(),
    hour: integer("hour").notNull(),
    weekday: integer("weekday"),
    monthDay: integer("month_day"),
    repoIds: text("repo_ids", { mode: "json" }).$type<string[]>(),
    sections: text("sections", { mode: "json" }).$type<ReportSection[]>().notNull(),
    channelIds: text("channel_ids", { mode: "json" }).$type<string[]>().notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("scheduled_reports_account_created").on(t.accountId, t.createdAt),
    // The hourly run finds the accounts with an enabled report.
    index("scheduled_reports_enabled").on(t.enabled, t.accountId),
  ],
);

// One period of a report, claimed by the unique index before it is made, so
// two runs or two processes send it once. Kept after its report is
// deleted, until retention.
export const scheduledReportSends = sqliteTable(
  "scheduled_report_sends",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    reportId: text("report_id").notNull(),
    period: text("period").notNull(),
    periodFrom: integer("period_from", { mode: "timestamp_ms" }).notNull(),
    periodTo: integer("period_to", { mode: "timestamp_ms" }).notNull(),
    /** The channels it went to; 0 for an empty period, which sends nothing. */
    channels: integer("channels").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("scheduled_report_sends_period").on(t.reportId, t.period),
    index("scheduled_report_sends_account_created").on(t.accountId, t.createdAt),
  ],
);
