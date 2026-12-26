import type { TestDecision } from "../../../src/shared/index.js";
export const label: Record<TestDecision["response"], string> = {
  relevant: "Relevant",
  unrelated: "Not relevant",
  outdated: "Outdated",
};
