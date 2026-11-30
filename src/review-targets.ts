import { Hono } from "hono";
import { z } from "zod";
import { MAX_TARGET_ROWS, NO_TARGETS, readAtRisk, targetsOf } from "./at-risk.js";
import { config } from "./config.js";
import { DEFAULT_SCOPE } from "./db/review-targets.js";
import { apiError, jsonBody } from "./http.js";
import { repoName } from "./pull/ref.js";
import { perMinute } from "./rate.js";
import { requireSession } from "./session.js";
import {
  type AtRiskPullView,
  type AtRiskView,
  MAX_FIRST_REVIEW_HOURS,
  MAX_MERGE_DAYS,
  type ReviewTargets,
  type ReviewTargetsView,
} from "./shared/index.js";
import type { AppEnv } from "./types.js";

// Review targets of the account's enrolled repositories (first review within
// hours, merge within days of being ready for review; an account default and
// a repository's own in its place) and the open pull requests out of draft
// that are near or past one, read only from what the webhooks stored: no
// platform call. The hourly run tells pull_at_risk of the same list
// (src/notify/at-risk.ts).

const LISTED = 200;

const targetsBody = z.object({
  firstReviewHours: z.number().int().min(1).max(MAX_FIRST_REVIEW_HOURS).nullable(),
  mergeDays: z.number().int().min(1).max(MAX_MERGE_DAYS).nullable(),
});

const viewOf = (t: ReviewTargets) =>
  ({ firstReviewHours: t.firstReviewHours, mergeDays: t.mergeDays }) satisfies ReviewTargets;

export const atRiskRoute = new Hono<AppEnv>();

atRiskRoute.get("/", requireSession(["web"]), async (c) => {
  const repoQuery = c.req.query("repo");
  const repo = repoQuery === undefined ? null : repoName.safeParse(repoQuery);
  if (repo && !repo.success) return apiError(c, "not_found");
  const data = c.var.data;
  let repoIds: string[] | null = null;
  if (repo?.success) {
    repoIds = (await data.find("reviewRepos", { fullName: repo.data }, 10)).map((r) => r.id);
    if (repoIds.length === 0) return apiError(c, "not_found");
  }
  const { set, found, capped } = await readAtRisk(
    data,
    repoIds,
    Date.now(),
    config(c.env).retentionDays,
  );
  const listed = found.slice(0, LISTED);
  const asks = await data.reviewTargets.waitingOn(listed.map((a) => a.pull));
  const waiting = new Map<string, string[]>();
  for (const a of asks) {
    const key = `${a.reviewRepoId}#${a.number}`;
    const list = waiting.get(key) ?? [];
    if (!list.includes(a.login)) list.push(a.login);
    waiting.set(key, list);
  }
  return c.json({
    repo: repo?.success ? repo.data : null,
    pulls: listed.map(
      (a): AtRiskPullView => ({
        platform: a.pull.platform,
        repo: a.pull.repo,
        number: a.pull.number,
        title: a.pull.title,
        author: a.pull.author,
        target: a.target,
        state: a.state,
        since: new Date(a.since).toISOString(),
        due: new Date(a.due).toISOString(),
        waitingOn: waiting.get(`${a.pull.reviewRepoId}#${a.pull.number}`) ?? [],
      }),
    ),
    targetsSet: set,
    capped,
  } satisfies AtRiskView);
});

export const reviewTargetsRoute = new Hono<AppEnv>();

reviewTargetsRoute.get("/", requireSession(), async (c) => {
  const data = c.var.data;
  const [rows, repos] = await Promise.all([
    data.find("reviewTargets", {}, MAX_TARGET_ROWS),
    data.find("reviewRepos", {}, MAX_TARGET_ROWS),
  ]);
  const fallback = rows.find((r) => r.scope === DEFAULT_SCOPE);
  const own = new Map(rows.map((r) => [r.reviewRepoId, r]));
  return c.json({
    default: fallback ? targetsOf(fallback) : NO_TARGETS,
    repos: repos
      .map((r) => {
        const row = own.get(r.id);
        return {
          reviewRepoId: r.id,
          platform: r.platform,
          fullName: r.fullName,
          targets: row ? targetsOf(row) : null,
        };
      })
      .sort((a, b) => (a.fullName < b.fullName ? -1 : a.fullName > b.fullName ? 1 : 0)),
  } satisfies ReviewTargetsView);
});

reviewTargetsRoute.put(
  "/default",
  requireSession(["web"]),
  perMinute("settings"),
  jsonBody(targetsBody),
  async (c) => {
    const targets = c.req.valid("json");
    await c.var.data.reviewTargets.setDefault(targets, new Date());
    return c.json(viewOf(targets));
  },
);

reviewTargetsRoute.put(
  "/repos/:id",
  requireSession(["web"]),
  perMinute("settings"),
  jsonBody(targetsBody),
  async (c) => {
    const targets = c.req.valid("json");
    const set = await c.var.data.reviewTargets.setRepo(c.req.param("id"), targets, new Date());
    if (!set) return apiError(c, "not_found");
    return c.json(viewOf(targets));
  },
);

reviewTargetsRoute.delete("/repos/:id", requireSession(["web"]), async (c) => {
  return c.json({ removed: await c.var.data.reviewTargets.clearRepo(c.req.param("id")) });
});
