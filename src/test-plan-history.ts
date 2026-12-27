import type { Row } from "./db/scoped.js";
import { assessHistory, type TestPlanView } from "./shared/index.js";
import { DAY } from "./time.js";

export const HISTORY_LIMIT = 50;
type Plan = Row<"reviewTestPlans">;
type Suggestion = TestPlanView["evidence"]["suggestions"][number];

// One test can independently cover many unrelated changes.
export function targets(s: Suggestion) {
  return [s.via?.at(-1), s.history?.source, s.rule?.source].filter((p) => p !== undefined);
}

// Feedback is for the whole suggestion. One surviving edge cannot vouch for
// a different route or rule. Measurements can change between snapshots.
function identity(s: Suggestion) {
  return JSON.stringify([s.via, s.history?.source, s.rule?.kind, s.rule?.source, s.rule?.limit]);
}

export function feedbackHistory(plan: Plan, recent: Plan[]) {
  const prior = recent.filter(
    (other) =>
      other.accountId === plan.accountId &&
      other.repository === plan.repository &&
      other.number !== plan.number &&
      other.head !== plan.head &&
      other.createdAt < plan.createdAt,
  );
  return plan.evidence.suggestions.map((s) => {
    const current = identity(s);
    const endpoints = targets(s);
    return assessHistory(
      prior.flatMap((other) => {
        const index = other.evidence.suggestions.findIndex((p) => p.path === s.path);
        const match = other.evidence.suggestions[index];
        if (!match || !targets(match).some((path) => endpoints.includes(path))) return [];
        const decision = other.decisions.find((d) => d.index === index);
        const ageDays = (plan.createdAt.getTime() - other.createdAt.getTime()) / DAY;
        const changed = current !== identity(match);
        return [
          {
            number: other.number,
            head: other.head,
            created: other.createdAt.getTime(),
            ageDays,
            changed,
            decision:
              decision &&
              decision.at <= plan.createdAt.getTime() &&
              decision.at >= other.createdAt.getTime()
                ? decision
                : undefined,
          },
        ];
      }),
    );
  });
}
