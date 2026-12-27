import { type FocusRequest, structuralSource } from "@open-cr-agent/cloud-contract";
import type { PlanOrigin } from "./db/review-test-plans.js";
import type { Row, Scoped } from "./db/scoped.js";
import {
  agentContext,
  assessHistory,
  type FeedbackHistory,
  type KnowledgeEntry,
  type PriorCheck,
  TEST_HISTORY_DAYS,
  type TestPlanView,
} from "./shared/index.js";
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
function sameEvidence(a: Suggestion, b: Suggestion) {
  return (
    a.via?.length === b.via?.length &&
    (!a.via || a.via.every((path, i) => path === b.via?.[i])) &&
    a.history?.source === b.history?.source &&
    a.rule?.kind === b.rule?.kind &&
    a.rule?.source === b.rule?.source &&
    a.rule?.limit === b.rule?.limit
  );
}

// The history panel can compare thousands of pairs. Test membership
// directly instead of serializing paths and allocating an array per pair.
function targetsSource(item: Suggestion, source: string) {
  return (
    item.via?.at(-1) === source || item.history?.source === source || item.rule?.source === source
  );
}

type Snapshot = Pick<
  Plan,
  "createdAt" | "accountId" | "repository" | "number" | "head" | "evidence"
>;
export function feedbackHistory(
  plan: Snapshot,
  recent: Plan[],
  asOf = plan.createdAt.getTime(),
  support?: NonNullable<Current["support"]>[],
) {
  const prior = recent.filter(
    (other) =>
      other.accountId === plan.accountId &&
      other.repository === plan.repository &&
      other.base === other.evidence.baseSha &&
      other.createdAt < plan.createdAt,
  );
  return plan.evidence.suggestions.map((s, position) => {
    const endpoints = targets(s);
    const checks: (PriorCheck & { reviewId: string; suggestionIndex: number })[] = [];
    for (const other of prior) {
      const index = other.evidence.suggestions.findIndex((p) => p.path === s.path);
      const match = other.evidence.suggestions[index];
      if (!match || !endpoints.some((path) => targetsSource(match, path))) continue;
      const decision = other.decisions.find((d) => d.index === index);
      // Reruns cannot supply confirmations. They can still break continuity
      // through an explicit veto or a changed route to the same source.
      const independent = other.number !== plan.number && other.head !== plan.head;
      const created = other.createdAt.getTime();
      checks.push({
        reviewId: other.reviewId,
        suggestionIndex: index,
        number: other.number,
        head: other.head,
        created,
        ageDays: (asOf - created) / DAY,
        changed: !sameEvidence(s, match),
        decision:
          decision &&
          (independent || decision.response !== "relevant") &&
          decision.at <= plan.createdAt.getTime() &&
          decision.at >= created
            ? decision
            : undefined,
      });
    }
    // Record only votes counted after deduplication, newest decision first.
    // The exact 90-day boundary is inclusive. A late vote never extends it.
    const sample = support?.[position];
    return assessHistory(
      checks,
      sample
        ? ({ number, created, reviewId, suggestionIndex }) => {
            if (sample.length < 2)
              sample.push({
                number,
                target: { reviewId, suggestionIndex },
                expiresAt: new Date(created + TEST_HISTORY_DAYS * DAY + 1).toISOString(),
              });
          }
        : undefined,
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
  // The snapshots query joins the account, PR and head to the live
  // review. One lookup to locate its plan, one bound read to decide.
  const plan = await data.findOne("reviewTestPlans", { reviewId });
  if (!plan) return;
  const rows = await data.knowledge.snapshots(plan.repository, ASK_WINDOW);
  const choice = askFocus(plan, rows, Date.now()).choice;
  if (choice)
    return { source: choice.source, count: choice.count, head: plan.head, base: plan.base };
}

export async function initialFocus(data: Scoped, request: FocusRequest, origin: PlanOrigin) {
  const { repository, number, headSha: head, testEvidence: evidence } = request;
  const prior = await data.knowledge.snapshots(repository, HISTORY_LIMIT, { origin });
  // Never replay or transfer a decision to a rerun or a sibling PR of this revision.
  if (prior.some((p) => p.head === head || p.number === number)) return null;
  const now = Date.now();
  const { choice: selected } = evaluate(
    { createdAt: new Date(now), accountId: data.accountId, repository, number, head, evidence },
    prior,
    now,
  );
  return selected ? { index: selected.index, confirmations: selected.count } : null;
}

type Current = NonNullable<KnowledgeEntry["current"]>;
type Review = Snapshot & Partial<Pick<Plan, "id" | "decisions">>;
type Choice = { index: number; source: string; count: number };
type Decisions = { current: Current[]; choice: Choice | undefined };
const ASK_WINDOW = HISTORY_LIMIT + 1;

// Use the same window for the Insights page and a question sent now. A
// newer plan occupies a slot and may veto, but cannot add support to the past.
export function askFocus(
  plan: Plan,
  rows: Plan[],
  now: number,
  options?: { explain: true },
): Decisions {
  const recent = rows.slice(0, ASK_WINDOW);
  const live = recent.find(
    (p) =>
      p.id === plan.id &&
      p.reviewId === plan.reviewId &&
      p.base === plan.base &&
      p.head === plan.head &&
      p.accountId === plan.accountId &&
      p.repository === plan.repository &&
      p.number === plan.number,
  );
  if (!live || live.base !== live.evidence.baseSha)
    return {
      current: plan.evidence.suggestions.map(() => ({ status: "insufficient", confirmations: 0 })),
      choice: undefined,
    };
  return evaluate(live, recent, now, options);
}

function evaluate(
  plan: Review,
  prior: Plan[],
  now: number,
  options?: { explain: true },
): Decisions {
  // A later veto still stops reuse when a mismatched base prevents
  // that snapshot from supplying positive support.
  const evidence = options?.explain ? plan.evidence.suggestions.map(() => []) : undefined;
  const history = feedbackHistory(plan, prior, now, evidence);
  let choice: Choice | undefined;
  const current: Current[] = [];
  for (const [index, s] of plan.evidence.suggestions.entries()) {
    const source = structuralSource(s);
    const vote = plan.decisions?.find((d) => d.index === index)?.response;
    const state = assess(plan, s, source, history[index] ?? { count: 0 }, vote, prior);
    if (state.status === "alternate" && evidence?.[index]?.length) state.support = evidence[index];
    current.push(state);
    if (source && state.status === "alternate" && (!choice || state.confirmations > choice.count)) {
      choice = { index, source, count: state.confirmations };
    }
  }
  const preferred = choice && current[choice.index];
  if (preferred) preferred.status = "preferred";
  return { current, choice };
}

function assess(
  plan: Review,
  s: Suggestion,
  source: string | undefined,
  summary: FeedbackHistory,
  vote: KnowledgeEntry["response"] | undefined,
  prior: Plan[],
): Current {
  if (vote && vote !== "relevant")
    return { status: "rejected", number: plan.number, confirmations: 0 };
  if (!source) return { status: s.via || s.rule ? "ambiguous" : "history", confirmations: 0 };
  for (const other of prior) {
    if (
      other.id === plan.id ||
      other.repository !== plan.repository ||
      other.accountId !== plan.accountId
    )
      continue;
    const index = other.evidence.suggestions.findIndex(
      (item) => item.path === s.path && targetsSource(item, source),
    );
    const item = other.evidence.suggestions[index];
    if (!item) continue;
    if (other.createdAt >= plan.createdAt && !sameEvidence(item, s))
      return { status: "changed", number: other.number, confirmations: 0 };
    if (
      other.decisions.some(
        (d) => d.index === index && d.at >= plan.createdAt.getTime() && d.response !== "relevant",
      )
    )
      return { status: "rejected", number: other.number, confirmations: 0 };
  }
  const confirmations = summary.count;
  if (agentContext(summary, true, vote ?? null) === "eligible")
    return { status: "alternate", confirmations };
  if (summary.stopped) return { status: "rejected", number: summary.stopped.number, confirmations };
  if (summary.reset)
    return { status: summary.reset.reason, number: summary.reset.number, confirmations };
  return { status: "insufficient", confirmations };
}
