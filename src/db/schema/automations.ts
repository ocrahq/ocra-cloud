import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import {
  AUTOMATION_RUN_OUTCOMES,
  AUTOMATION_SKIP_REASONS,
  AUTOMATION_TRIGGERS,
  type AutomationAction,
  type AutomationConditions,
  type AutomationRetry,
  type AutomationRunView,
} from "../../shared/index.js";
import { accountId, createdAt } from "./accounts.js";
import { reviewRepos } from "./auto-review.js";

// A rule the account set for its pull requests (src/automations/).
export const automationRules = sqliteTable(
  "automation_rules",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    name: text("name").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    trigger: text("trigger", { enum: AUTOMATION_TRIGGERS }).notNull(),
    conditions: text("conditions", { mode: "json" }).$type<AutomationConditions>().notNull(),
    actions: text("actions", { mode: "json" }).$type<AutomationAction[]>().notNull(),
    // Where an assign_reviewers action on round_robin takes its next login,
    // moved by compare-and-set (./automations.ts); read modulo the list.
    assignCursor: integer("assign_cursor").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("automation_rules_account_trigger").on(t.accountId, t.trigger),
    // The hourly run finds the accounts with a stale rule (src/automations/stale.ts).
    index("automation_rules_trigger").on(t.trigger, t.accountId),
  ],
);

// A rule's assign_reviewers action on one pull request, claimed by the
// unique index before reviewers are chosen, so a pull request that opens
// again or leaves draft later is not assigned twice; logins are those asked.
// Kept after its rule is deleted, as its runs are, until retention.
export const automationAssignments = sqliteTable(
  "automation_assignments",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    ruleId: text("rule_id").notNull(),
    reviewRepoId: text("review_repo_id")
      .notNull()
      .references(() => reviewRepos.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    logins: text("logins", { mode: "json" }).$type<string[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("automation_assignments_rule_pull").on(t.ruleId, t.reviewRepoId, t.number),
    index("automation_assignments_account_created").on(t.accountId, t.createdAt),
    index("automation_assignments_repo").on(t.reviewRepoId),
  ],
);

// One run of a rule on one event: a webhook delivered twice, or an upload
// retried, finds its event key taken and runs nothing. Kept after its rule
// is deleted, until retention.
export const automationRuns = sqliteTable(
  "automation_runs",
  {
    id: text("id").primaryKey(),
    accountId: accountId(),
    ruleId: text("rule_id").notNull(),
    ruleName: text("rule_name").notNull(),
    trigger: text("trigger", { enum: AUTOMATION_TRIGGERS }).notNull(),
    pull: text("pull").notNull(),
    eventKey: text("event_key").notNull(),
    outcome: text("outcome", { enum: AUTOMATION_RUN_OUTCOMES }).notNull().default("running"),
    reason: text("reason", { enum: AUTOMATION_SKIP_REASONS }),
    actions: text("actions", { mode: "json" }).$type<AutomationRunView["actions"]>().notNull(),
    attempts: integer("attempts").notNull().default(1),
    // The actions the platform did not answer, tried again at retryAt; a
    // runner claims the attempt by moving retryAt past its lease.
    retry: text("retry", { mode: "json" }).$type<AutomationRetry>(),
    retryAt: integer("retry_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("automation_runs_rule_event").on(t.ruleId, t.eventKey),
    index("automation_runs_account_created").on(t.accountId, t.createdAt),
    index("automation_runs_retry").on(t.retryAt),
  ],
);
