import type { PullReadinessView, ReadinessKind } from "./merge-readiness.js";
import type { PullItem } from "./pulls.js";

// Where a pull request of the inbox stands, for the inbox grouped by what
// it waits for: ocra fixing it, the user, a merge, or someone else. Each
// pull request is in one group, the first whose rule holds in the order of
// pullStanding. A live readiness read takes precedence over what the
// platform's listing can say about merge requirements.

export type PullStage = "fixing" | "needs_you" | "ready" | "waiting" | "merged";

/** Why a pull request is in its group; null where the group says it all. */
export type PullStageReason =
  | "review_asked"
  | "changes_requested"
  | "fix_failed"
  | "fix_capped"
  | "conflicts"
  | "replies"
  | "checks_failing"
  | "blocking_review"
  | "threads"
  | "draft"
  | "checks_pending"
  | "review_required"
  | "merge_blocked"
  | "merge_pending"
  | "merge_unknown";

export type PullStanding = { stage: PullStage; reason: PullStageReason | null };

/** What the pull request's fix loop says, as its stage reads it. */
export type PullLoopFacts = {
  /** A round waits or runs. */
  running: boolean;
  /** Its last round failed. */
  failed: boolean;
  /** A cap of rounds or spend stopped it. */
  capped: boolean;
  /** Its last round left conflicts with the base branch it did not resolve. */
  conflicts: boolean;
  /** Rounds it ran. */
  rounds: number;
  /** Findings its rounds fixed. */
  fixed: number;
};

type Facts = Pick<
  PullItem,
  | "state"
  | "draft"
  | "roles"
  | "checks"
  | "mergeGate"
  | "review"
  | "verdict"
  | "repliesWaiting"
  | "threads"
>;

const unresolved = (threads: Facts["threads"]) => !!threads && threads.resolved < threads.total;

const at = (stage: PullStage, reason: PullStageReason | null = null): PullStanding => ({
  stage,
  reason,
});

const UNMET: Partial<Record<ReadinessKind, PullStageReason>> = {
  draft: "draft",
  conflicts: "conflicts",
  required_checks: "checks_failing",
  threads: "threads",
  critical_findings: "blocking_review",
};

/** The group a listed pull request is in, and why; `loop` null when it has no fix loop. */
export function pullStanding(
  pull: Facts,
  loop: PullLoopFacts | null,
  readiness?: PullReadinessView,
): PullStanding {
  if (pull.state === "merged") return at("merged");
  if (loop?.running) return at("fixing");
  if (!pull.roles.includes("author")) {
    if (!pull.roles.includes("reviewer")) return at("waiting");
    return pull.draft ? at("waiting", "draft") : at("needs_you", "review_asked");
  }
  const required = readiness?.items;
  const isUnmet = (kind: ReadinessKind) =>
    required?.some((item) => item.kind === kind && item.state === "unmet") === true;
  const useCheckRollup = pull.mergeGate === undefined;
  const yours: [boolean, PullStageReason][] = [
    [
      pull.review === "changes_requested" && (!required || isUnmet("approvals")),
      "changes_requested",
    ],
    [loop?.failed === true, "fix_failed"],
    [loop?.capped === true, "fix_capped"],
    [
      required ? isUnmet("conflicts") : pull.mergeGate === "conflicts" || loop?.conflicts === true,
      "conflicts",
    ],
    [pull.repliesWaiting > 0, "replies"],
    [
      required ? isUnmet("required_checks") : useCheckRollup && pull.checks === "failing",
      "checks_failing",
    ],
    [required ? isUnmet("critical_findings") : pull.verdict === "blocking", "blocking_review"],
    [required ? isUnmet("threads") : unresolved(pull.threads), "threads"],
  ];
  const needs = yours.find(([holds]) => holds);
  if (needs) return at("needs_you", needs[1]);
  if (required ? isUnmet("draft") : pull.draft) return at("waiting", "draft");
  if (readiness?.ready === "met") return at("ready");
  if (readiness?.ready === "unmet") {
    const unmet = required?.find((i) => i.state === "unmet");
    if (unmet?.kind === "approvals" || unmet?.kind === "code_owners")
      return at("waiting", "review_required");
    return at("needs_you", (unmet && UNMET[unmet.kind]) ?? "merge_blocked");
  }
  if (readiness?.ready === "pending")
    return at(
      "waiting",
      required?.some((i) => i.kind === "required_checks" && i.state === "pending")
        ? "checks_pending"
        : "merge_pending",
    );
  if (readiness?.ready === "unknown") return at("waiting", "merge_unknown");
  if (useCheckRollup && pull.checks === "pending") return at("waiting", "checks_pending");
  if (pull.review === "required") return at("waiting", "review_required");
  if (pull.mergeGate === "behind" || pull.mergeGate === "blocked")
    return at("needs_you", "merge_blocked");
  if (pull.mergeGate === "unknown") return at("waiting", "merge_unknown");
  return at("ready");
}
