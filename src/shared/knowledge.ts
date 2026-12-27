import {
  type FeedbackHistory,
  inspection,
  type TestDecision,
  type TestPlanView,
} from "./test-plan.js";

export type KnowledgeEntry = {
  preview: ReturnType<typeof agentContext>;
  current?: {
    status:
      | "preferred"
      | "alternate"
      | "changed"
      | "expired"
      | "rejected"
      | "ambiguous"
      | "history"
      | "insufficient";
    confirmations: number;
    support?: {
      number: number;
      expiresAt: string;
      target?: { reviewId: string; suggestionIndex: number };
    }[];
    number?: number;
  };
  at?: string;
  /** Position in the review's immutable suggestions, independent of list order. */
  suggestionIndex?: number;
  firstPass?: NonNullable<TestPlanView["evidence"]["firstPass"]>;
  reviewId: string;
  number: number;
  test: string;
  sources: string[];
  response: TestDecision["response"] | null;
  history: FeedbackHistory;
  state: "confirmed" | "reused" | "stopped" | "unrated";
};

export type KnowledgeView = {
  repositories: string[];
  repository: string | null;
  plans: number;
  more: boolean;
  entries: KnowledgeEntry[];
};

export function knowledgeState(
  response: KnowledgeEntry["response"],
  history: FeedbackHistory,
): KnowledgeEntry["state"] {
  if (response) return response === "relevant" ? "confirmed" : "stopped";
  if (history.count) return "reused";
  return history.stopped || history.reset ? "stopped" : "unrated";
}

// Never send the suggestion or its historical feedback to a model.
// Current votes can veto reuse, but cannot make a past review eligible.
export function agentContext(
  history: FeedbackHistory,
  structural: boolean,
  response: KnowledgeEntry["response"],
) {
  if (knowledgeState(response, history) === "stopped") return "blocked";
  const mode = inspection(history, structural);
  if (mode === "recheck") return "blocked";
  if (mode === "history") return "history";
  return mode === "repeated" ? "eligible" : "insufficient";
}
