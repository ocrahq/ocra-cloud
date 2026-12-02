import type { PullItem } from "./pulls.js";

// Where a pull request of the inbox stands, for the inbox grouped by what
// it waits for: ocra fixing it, the user, a merge, or someone else. Each
// pull request is in one group, the first whose rule holds in the order of
// pullStanding. Ready is read from what the listing says (checks, the
// platform's review decision, its review threads, ocra's verdict) and the
// fix loop's last round, not from the platform's own merge state, which the
// pull request's page reads.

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
  | "review_required";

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
  "state" | "draft" | "roles" | "checks" | "review" | "verdict" | "repliesWaiting" | "threads"
>;

const unresolved = (threads: Facts["threads"]) => !!threads && threads.resolved < threads.total;

const at = (stage: PullStage, reason: PullStageReason | null = null): PullStanding => ({
  stage,
  reason,
});

/** The group a listed pull request is in, and why; `loop` null when it has no fix loop. */
export function pullStanding(pull: Facts, loop: PullLoopFacts | null): PullStanding {
  if (pull.state === "merged") return at("merged");
  if (loop?.running) return at("fixing");
  if (!pull.roles.includes("author")) {
    if (!pull.roles.includes("reviewer")) return at("waiting");
    return pull.draft ? at("waiting", "draft") : at("needs_you", "review_asked");
  }
  const yours: [boolean, PullStageReason][] = [
    [pull.review === "changes_requested", "changes_requested"],
    [loop?.failed === true, "fix_failed"],
    [loop?.capped === true, "fix_capped"],
    [loop?.conflicts === true, "conflicts"],
    [pull.repliesWaiting > 0, "replies"],
    [pull.checks === "failing", "checks_failing"],
    [pull.verdict === "blocking", "blocking_review"],
    [unresolved(pull.threads), "threads"],
  ];
  const needs = yours.find(([holds]) => holds);
  if (needs) return at("needs_you", needs[1]);
  if (pull.draft) return at("waiting", "draft");
  if (pull.checks === "pending") return at("waiting", "checks_pending");
  if (pull.review === "required") return at("waiting", "review_required");
  return at("ready");
}
