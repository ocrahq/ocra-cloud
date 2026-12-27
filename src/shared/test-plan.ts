import type { SharedTestEvidence } from "@open-cr-agent/cloud-contract";

export const TEST_RESPONSES = ["relevant", "unrelated", "outdated"] as const;
export type TestDecision = { at: number; index: number; response: (typeof TEST_RESPONSES)[number] };
export type TestPlanView = {
  reviewId: string;
  repository: string;
  number: number;
  head: string;
  evidence: SharedTestEvidence;
  revision: number;
  decisions: TestDecision[];
  // Observations in other PRs, never a vote for a finding or proof of a failure.
  priorRelevant: number[];
  feedbackHistory?: FeedbackHistory[];
};

type Observation = Pick<TestDecision, "response" | "at"> & { number: number; head: string };
export type FeedbackHistory = {
  reset?: { number: number; reason: "changed" | "expired" };
  count: number;
  latest?: number;
  stopped?: { number: number; response: Exclude<TestDecision["response"], "relevant"> };
};

// The caller has matched the repository, source, test, window and revision.
// Only the summary reaches the browser, never a list of historic heads.
export function summarizeTestFeedback<T extends Observation>(
  observations: T[],
  counted?: (vote: T) => void,
): FeedbackHistory {
  const heads = new Set<string>();
  const pulls = new Set<number>();
  const summary: FeedbackHistory = { count: 0 };
  for (const vote of [...observations].sort(
    (a, b) =>
      b.at - a.at ||
      Number(a.response === "relevant") - Number(b.response === "relevant") ||
      a.number - b.number,
  )) {
    if (vote.response !== "relevant") {
      summary.stopped = { number: vote.number, response: vote.response };
      break;
    }
    if (pulls.has(vote.number) || heads.has(vote.head)) continue;
    pulls.add(vote.number);
    heads.add(vote.head);
    summary.latest ??= vote.number;
    summary.count++;
    counted?.(vote);
  }
  return summary;
}

export type PriorCheck = Pick<Observation, "number" | "head"> & {
  created: number;
  ageDays: number;
  changed: boolean;
  decision?: Pick<Observation, "response" | "at"> | undefined;
};

// Snapshot order establishes continuity. A late vote on an older snapshot
// cannot cross a break, even if the original route has since returned.
export const TEST_HISTORY_DAYS = 90;
export function assessHistory<T extends PriorCheck>(
  prior: T[],
  counted?: (check: T) => void,
): FeedbackHistory {
  const boundary = prior
    .filter((p) => p.changed || p.ageDays > TEST_HISTORY_DAYS)
    .sort((a, b) => b.created - a.created || a.number - b.number)[0];
  const votes = prior.flatMap((p) =>
    p.decision && (!boundary || p.created > boundary.created)
      ? [
          {
            number: p.number,
            head: p.head,
            check: p,
            at: p.decision.at,
            response: p.decision.response,
          },
        ]
      : [],
  );
  // Forward the exact observation that survived deduplication. PR numbers
  // and even heads may repeat across different reviews.
  const result = summarizeTestFeedback(votes, counted && ((vote) => counted(vote.check)));
  if (
    boundary &&
    !result.stopped &&
    prior.some((p) => p.created <= boundary.created && p.decision)
  ) {
    result.reset = {
      number: boundary.number,
      reason: boundary.ageDays > TEST_HISTORY_DAYS ? "expired" : "changed",
    };
  }
  return result;
}

// A manual inspection decision, never a change to the engine's test budget.
const inspectionOrder = ["recheck", "history", "fresh", "once", "repeated"] as const;
export function inspection(
  summary: FeedbackHistory,
  structural: boolean,
): (typeof inspectionOrder)[number] {
  if (!summary.count && (summary.stopped || summary.reset)) return "recheck";
  if (!structural) return "history";
  if (summary.count >= 2 && summary.latest !== undefined) return "repeated";
  if (summary.count && summary.latest !== undefined) return "once";
  return "fresh";
}

export function nextInspection(
  checks: { reviewed: boolean; summary: FeedbackHistory; structural: boolean }[],
  weakFirst = false,
) {
  const remaining = checks.flatMap(({ reviewed, summary, structural }, index) =>
    reviewed ? [] : [{ index, mode: inspection(summary, structural) }],
  );
  // Broken continuity gets attention. Other uncertainty is opt-in.
  if (!weakFirst) return remaining.find((r) => r.mode === "recheck") ?? remaining[0];
  for (const mode of inspectionOrder) {
    const next = remaining.find((r) => r.mode === mode);
    if (next) return next;
  }
}
