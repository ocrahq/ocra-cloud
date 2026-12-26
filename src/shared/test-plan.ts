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
};
