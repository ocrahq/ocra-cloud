import type { Row } from "./db/scoped.js";
import type { TestPlanView } from "./shared/index.js";
import { DAY } from "./time.js";

type Plan = Row<"reviewTestPlans">;
type Suggestion = TestPlanView["evidence"]["suggestions"][number];

function sources(s: Suggestion) {
  return [
    s.history?.source,
    s.via?.at(-1),
    s.rule && JSON.stringify([s.rule.source, s.rule.limit]),
  ].filter((p) => p !== undefined);
}

// Observation only. Require the relationship to be independently retrieved
// in the new snapshot. A negative or expired decision ends the streak.
export function priorRelevant(plan: Plan, recent: Plan[]) {
  return plan.evidence.suggestions.map((s) => {
    const supported = new Set<string>();
    const pulls = new Set<number>();
    const current = sources(s);
    const observations = [];
    for (const other of recent) {
      if (
        other.accountId !== plan.accountId ||
        other.repository !== plan.repository ||
        other.number === plan.number ||
        other.head === plan.head ||
        other.createdAt >= plan.createdAt ||
        plan.createdAt.getTime() - other.createdAt.getTime() > 90 * DAY
      )
        continue;
      const index = other.evidence.suggestions.findIndex(
        (p) => p.path === s.path && sources(p).some((source) => current.includes(source)),
      );
      if (index < 0) continue;
      const decision = other.decisions.find((d) => d.index === index);
      if (!decision || decision.at > plan.createdAt.getTime()) continue;
      observations.push({ decision, other });
    }
    observations.sort((a, b) => b.decision.at - a.decision.at);
    for (const { decision, other } of observations) {
      if (decision.response !== "relevant") break;
      if (!pulls.has(other.number) && !supported.has(other.head)) {
        pulls.add(other.number);
        supported.add(other.head);
      }
    }
    return supported.size;
  });
}
