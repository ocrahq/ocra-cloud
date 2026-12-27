import { type FocusRequest, structuralSource } from "@open-cr-agent/cloud-contract";
import type { PlanOrigin } from "./db/review-test-plans.js";
import type { Row, Scoped } from "./db/scoped.js";
import { agentContext, assessHistory, type TestPlanView } from "./shared/index.js";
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

type Snapshot = Pick<
  Plan,
  "createdAt" | "accountId" | "repository" | "number" | "head" | "evidence"
>;
export function feedbackHistory(plan: Snapshot, recent: Plan[], asOf = plan.createdAt.getTime()) {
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
        const ageDays = (asOf - other.createdAt.getTime()) / DAY;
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

export async function bound(data: Scoped, plan: Plan | undefined) {
  if (!plan) return;
  const review = await data.get("reviews", plan.reviewId);
  if (
    review?.prRepository === plan.repository &&
    review.prNumber === plan.number &&
    review.prHeadSha === plan.head &&
    plan.base === plan.evidence.baseSha
  )
    return plan;
}

// Never import a path from the client or choose a co-edit as the source of
// structural support. Ambiguous multi-target suggestions cannot steer chat.
export async function trustedPath(data: Scoped, reviewId: string) {
  const plan = await bound(data, await data.findOne("reviewTestPlans", { reviewId }));
  if (!plan) return;
  const prior = await data.knowledge.snapshots(plan.repository, HISTORY_LIMIT + 1);
  // Do not apply stale context to a review which has fallen out of view.
  if (!prior.some((p) => p.id === plan.id)) return;
  const choice = choose(plan, prior);
  if (choice)
    return { source: choice.source, count: choice.count, head: plan.head, base: plan.base };
}

export async function initialFocus(data: Scoped, request: FocusRequest, origin: PlanOrigin) {
  const { repository, number, headSha: head, testEvidence: evidence } = request;
  const prior = await data.knowledge.snapshots(repository, HISTORY_LIMIT, origin);
  // Never replay or transfer a decision to a rerun or a sibling PR of this revision.
  if (prior.some((p) => p.head === head || p.number === number)) return null;
  const selected = choose(
    { createdAt: new Date(), accountId: data.accountId, repository, number, head, evidence },
    prior,
  );
  return selected ? { index: selected.index, confirmations: selected.count } : null;
}

function choose(plan: Snapshot & Partial<Pick<Plan, "decisions" | "id">>, prior: Plan[]) {
  const now = Date.now();
  const history = feedbackHistory(
    plan,
    prior.filter((p) => p.base === p.evidence.baseSha),
    now,
  );
  const candidates = plan.evidence.suggestions.flatMap((s, index) => {
    const summary = history[index];
    const source = structuralSource(s);
    const vote = plan.decisions?.find((d) => d.index === index)?.response ?? null;
    if (!source || !summary || agentContext(summary, true, vote) !== "eligible") return [];
    // Later evidence can veto a path but cannot supply support retroactively.
    for (const other of prior) {
      if (other.id === plan.id) continue;
      const j = other.evidence.suggestions.findIndex(
        (item) => item.path === s.path && targets(item).includes(source),
      );
      const item = other.evidence.suggestions[j];
      if (!item) continue;
      if (other.createdAt >= plan.createdAt && identity(item) !== identity(s)) return [];
      if (
        other.decisions.some(
          (d) => d.index === j && d.at >= plan.createdAt.getTime() && d.response !== "relevant",
        )
      )
        return [];
    }
    return [{ index, source, count: summary.count }];
  });
  return candidates.sort((a, b) => b.count - a.count)[0];
}
