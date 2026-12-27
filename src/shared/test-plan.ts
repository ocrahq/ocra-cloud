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
  count: number;
  latest?: number;
  stopped?: { number: number; response: Exclude<TestDecision["response"], "relevant"> };
};

// The caller has matched the repository, source, test, window and revision.
// Only the summary reaches the browser, never a list of historic heads.
export function summarizeTestFeedback(observations: Observation[]): FeedbackHistory {
  const heads = new Set<string>();
  const pulls = new Set<number>();
  const summary: FeedbackHistory = { count: 0 };
  for (const vote of [...observations].sort(
    (a, b) => b.at - a.at || Number(a.response === "relevant") - Number(b.response === "relevant"),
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
  }
  return summary;
}
