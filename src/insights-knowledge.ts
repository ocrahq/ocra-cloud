import { Hono } from "hono";
import { queryDays } from "./http.js";
import { requireSession } from "./session.js";
import { type KnowledgeEntry, type KnowledgeView, knowledgeState } from "./shared/index.js";
import { askFocus, feedbackHistory, HISTORY_LIMIT, targets } from "./test-plan-history.js";
import { DAY } from "./time.js";
import type { AppEnv } from "./types.js";

export const knowledge = new Hono<AppEnv>();
const DISPLAY = 20;

// The selected period limits displayed reviews. Earlier context is still
// needed to reproduce each review's history without per-row database reads.
knowledge.get("/", requireSession(["web"]), async (c) => {
  const empty: KnowledgeView = {
    repositories: [],
    repository: null,
    plans: 0,
    more: false,
    entries: [],
  };
  if (!c.var.session.account.shareFindings) return c.json(empty);
  const now = Date.now();
  const since = new Date(now - queryDays(c, 30, 90) * DAY);
  const data = c.var.data.knowledge;
  const repositories = (await data.repositories(since, 100)).map((r) => r.repository);
  const asked = c.req.query("repo");
  const repository = asked === undefined ? repositories[0] : repositories.find((r) => r === asked);
  if (!repository) return c.json({ ...empty, repositories });
  const snapshots = await data.snapshots(repository, DISPLAY + HISTORY_LIMIT);
  const rows = snapshots.filter((r) => r.base === r.evidence.baseSha);
  const recent = rows.filter((r) => r.createdAt >= since);
  const shown = recent.slice(0, DISPLAY);
  const entries: KnowledgeEntry[] = shown.flatMap((plan) => {
    const prior = snapshots.filter((r) => r.createdAt < plan.createdAt).slice(0, HISTORY_LIMIT);
    const summaries = feedbackHistory(plan, prior);
    const { current: decisions } = askFocus(plan, snapshots, now, { explain: true });
    return plan.evidence.suggestions.map((suggestion, index) => {
      const response = plan.decisions.find((d) => d.index === index)?.response ?? null;
      const history = summaries[index] ?? { count: 0 };
      const state = knowledgeState(response, history);
      const current = decisions[index];
      return {
        ...(current && { current }),
        preview:
          current?.status === "preferred" || current?.status === "alternate"
            ? "eligible"
            : current?.status === "history" || current?.status === "insufficient"
              ? current.status
              : "blocked",
        ...(plan.evidence.firstPass?.index === index ? { firstPass: plan.evidence.firstPass } : {}),
        at: plan.createdAt.toISOString(),
        reviewId: plan.reviewId,
        suggestionIndex: index,
        number: plan.number,
        test: suggestion.path,
        sources: [...new Set(targets(suggestion))],
        response,
        history,
        state,
      } satisfies KnowledgeEntry;
    });
  });
  return c.json({
    repositories,
    repository,
    plans: shown.length,
    more: recent.length > DISPLAY,
    entries,
  } satisfies KnowledgeView);
});
