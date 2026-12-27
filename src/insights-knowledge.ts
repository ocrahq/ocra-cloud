import { Hono } from "hono";
import { queryDays } from "./http.js";
import { requireSession } from "./session.js";
import {
  agentContext,
  type KnowledgeEntry,
  type KnowledgeView,
  knowledgeState,
} from "./shared/index.js";
import { feedbackHistory, HISTORY_LIMIT, targets } from "./test-plan-history.js";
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
  const since = new Date(Date.now() - queryDays(c, 30, 90) * DAY);
  const data = c.var.data.knowledge;
  const repositories = (await data.repositories(since, 100)).map((r) => r.repository);
  const asked = c.req.query("repo");
  const repository = asked === undefined ? repositories[0] : repositories.find((r) => r === asked);
  if (!repository) return c.json({ ...empty, repositories });
  const rows = (await data.snapshots(repository, DISPLAY + HISTORY_LIMIT)).filter(
    (r) => r.base === r.evidence.baseSha,
  );
  const recent = rows.filter((r) => r.createdAt >= since);
  const shown = recent.slice(0, DISPLAY);
  const entries: KnowledgeEntry[] = shown.flatMap((plan) => {
    const prior = rows.filter((r) => r.createdAt < plan.createdAt).slice(0, HISTORY_LIMIT);
    const summaries = feedbackHistory(plan, prior);
    return plan.evidence.suggestions.map((suggestion, index) => {
      const response = plan.decisions.find((d) => d.index === index)?.response ?? null;
      const history = summaries[index] ?? { count: 0 };
      const state = knowledgeState(response, history);
      return {
        preview: agentContext(history, Boolean(suggestion.via || suggestion.rule), response),
        ...(plan.evidence.firstPass?.index === index ? { firstPass: plan.evidence.firstPass } : {}),
        at: plan.createdAt.toISOString(),
        reviewId: plan.reviewId,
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
