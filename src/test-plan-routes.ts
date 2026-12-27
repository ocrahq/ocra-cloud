import { focusRequestSchema } from "@open-cr-agent/cloud-contract";
import { Hono } from "hono";
import { z } from "zod";
import type { Row, Scoped } from "./db/scoped.js";
import { apiError, jsonBody } from "./http.js";
import { perMinute } from "./rate.js";
import { requireSession } from "./session.js";
import { TEST_RESPONSES, type TestPlanView } from "./shared/index.js";
import { bound, feedbackHistory, HISTORY_LIMIT, initialFocus } from "./test-plan-history.js";
import { planOrigin } from "./test-plan-origin.js";
import type { AppEnv } from "./types.js";

export const testPlans = new Hono<AppEnv>();
type Plan = Row<"reviewTestPlans">;

async function view(data: Scoped, plan: Plan) {
  const { reviewId, repository, number, head, evidence, revision, decisions } = plan;
  const prior = await data.listNewest(
    "reviewTestPlans",
    HISTORY_LIMIT,
    { repository },
    plan.createdAt,
  );
  const history = feedbackHistory(plan, prior);
  return {
    reviewId,
    repository,
    number,
    head,
    evidence,
    revision,
    decisions,
    priorRelevant: history.map((item) => item.count),
    feedbackHistory: history,
  } satisfies TestPlanView;
}

testPlans.post(
  "/tests/focus",
  requireSession(["cli"]),
  perMinute("settings"),
  jsonBody(focusRequestSchema),
  async (c) => {
    const request = c.req.valid("json");
    const origin = planOrigin(c, request);
    return c.json({ choice: origin ? await initialFocus(c.var.data, request, origin) : null });
  },
);

testPlans.get("/:id/tests", requireSession(), async (c) => {
  if (!c.var.session.account.shareFindings) return c.json({ plan: null });
  const data = c.var.data;
  const plan = await bound(
    data,
    await data.findOne("reviewTestPlans", { reviewId: c.req.param("id") }),
  );
  return c.json({ plan: plan ? await view(data, plan) : null });
});

const pull = z.object({
  repository: z.string().min(1).max(600),
  number: z.coerce.number().int().positive(),
  head: z.string().max(64),
  base: z.string().max(64),
});
testPlans.get("/tests/pull/current", requireSession(), async (c) => {
  const ref = pull.safeParse(c.req.query());
  if (!ref.success) return apiError(c, "invalid_body");
  if (!c.var.session.account.shareFindings) return c.json({ plan: null });
  const data = c.var.data;
  const [latest] = await data.listNewest("reviewTestPlans", 1, ref.data);
  const plan = await bound(data, latest);
  return c.json({ plan: plan ? await view(data, plan) : null });
});

const feedback = z.strictObject({
  revision: z.number().int().nonnegative(),
  index: z.number().int().nonnegative(),
  head: z.string().max(64),
  base: z.string().max(64),
  response: z.enum([...TEST_RESPONSES, "undo"]),
});
testPlans.post(
  "/:id/tests",
  requireSession(),
  perMinute("settings"),
  jsonBody(feedback),
  async (c) => {
    if (!c.var.session.account.shareFindings) return apiError(c, "not_found");
    const data = c.var.data;
    const plan = await bound(
      data,
      await data.findOne("reviewTestPlans", { reviewId: c.req.param("id") }),
    );
    if (!plan) return apiError(c, "not_found");
    const { index, response, revision, head, base } = c.req.valid("json");
    if (plan.revision !== revision || plan.head !== head || plan.base !== base)
      return apiError(c, "stale");
    if (!plan.evidence.suggestions[index]) return apiError(c, "invalid_body");
    const undo = response === "undo";
    if (
      undo ? plan.decisions.at(-1)?.index !== index : plan.decisions.some((d) => d.index === index)
    )
      return apiError(c, "stale");
    const decisions = undo
      ? plan.decisions.slice(0, -1)
      : [...plan.decisions, { index, response, at: Date.now() }];
    const changes = { revision: revision + 1, decisions };
    if (!(await data.update("reviewTestPlans", plan.id, changes, { revision, head, base })))
      return apiError(c, "stale");
    return c.json({ plan: await view(data, { ...plan, ...changes }) });
  },
);
