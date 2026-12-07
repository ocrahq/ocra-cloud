import { MEND_LEVELS } from "@open-cr-agent/cloud-contract";
import { type Context, Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit.js";
import type { Row } from "../db/scoped.js";
import { apiError, jsonBody } from "../http.js";
import { identityOf } from "../platforms/platform.js";
import { platformsOf } from "../platforms/registry.js";
import { perMinute } from "../rate.js";
import { requireSession } from "../session.js";
import {
  type AutoReviewMendView,
  CODE_PLATFORMS,
  MAX_DAILY_FIX_REQUESTS,
  MAX_MEND_REQUEST,
  type MendItemView,
  type MendRequestView,
  type MendStopView,
  type PullMendView,
} from "../shared/index.js";
import type { AppEnv } from "../types.js";
import { enrolledPull } from "./enrolled-pull.js";
import { unlabelIdle } from "./fix-label.js";
import { pullIsOpen } from "./mend-checks.js";
import { MEND_DEBOUNCE_MS } from "./mend-round.js";
import type { AutoReviewService } from "./service.js";
import { fixPolicy, shipPull, underPolicy } from "./ship.js";

// The fix loop of a pull request (./mend-work.ts): the repository's level,
// off the bot's commits until the account sets it to `commit`; the findings
// a person asks ocra to fix there, which queue the loop's next round; and
// what the rounds did. Enrolling proved the account reaches the repository.

const levelBody = z.object({
  mend: z.enum(MEND_LEVELS),
  checks: z.boolean().optional(),
  conflicts: z.boolean().optional(),
});
const requestBody = z.object({
  findings: z
    .array(z.string().min(1).max(100))
    .min(1)
    .max(MAX_MEND_REQUEST)
    .refine((ids) => new Set(ids).size === ids.length, "a finding twice"),
});
const pullQuery = z.object({
  platform: z.enum(CODE_PLATFORMS),
  repo: z.string().min(1).max(400),
  number: z.coerce
    .number()
    .int()
    .min(1)
    .max(2 ** 31 - 1),
});

const itemView = (i: Row<"mendItems">) =>
  ({
    finding: i.findingId,
    outcome: i.outcome,
    reason: i.reason,
    cause: i.cause,
    commit: i.commitSha,
    requestedAt: i.createdAt.toISOString(),
    finishedAt: i.finishedAt?.toISOString() ?? null,
  }) satisfies MendItemView;

async function pullView(c: Context<AppEnv>, repo: Row<"reviewRepos">, number: number) {
  const data = c.var.data;
  const found = await data.mends.forPull(repo.id, number);
  const resolves = repo.mend === "commit" && repo.mendConflicts;
  return {
    level: repo.mend,
    loop: found
      ? {
          // A loop is never superseded: a row in that state is one that failed.
          state: found.job.state === "superseded" ? "failed" : found.job.state,
          outcome: found.job.outcome,
          error: found.job.error,
          finishedAt: found.job.finishedAt?.toISOString() ?? null,
          rounds: found.job.loop?.rounds ?? 0,
          stopping: found.job.stop,
        }
      : null,
    items: (found?.items ?? []).map(itemView),
    checks: found?.job.checkItems ?? [],
    conflicts: (found?.job.conflictItems ?? []).map((i) => ({ ...i, regions: i.regions ?? [] })),
    resolves,
    suggests: !resolves,
    ship: await shipPull(c.var.db, data, repo, number, reviewsName(c, repo)),
  } satisfies PullMendView;
}

/** The repository as its reviews name it. */
function reviewsName(c: Context<AppEnv>, repo: Row<"reviewRepos">): string {
  const platform = platformsOf(c.env, c.req.url).find(
    (p) => p.kind === repo.platform && p.host === repo.host,
  );
  return (platform && identityOf(platform, repo.fullName)) ?? "";
}

export function mendRoute(service: AutoReviewService) {
  const route = new Hono<AppEnv>();

  route.put(
    "/repos/:id/mend",
    requireSession(["web"]),
    perMinute("settings"),
    jsonBody(levelBody),
    async (c) => {
      const body = c.req.valid("json");
      const repo = await c.var.data.get("reviewRepos", c.req.param("id"));
      if (!repo) return apiError(c, "not_found");
      // Checks are fixed and conflicts merged only where the bot commits: a lower level turns them off.
      const mend = body.mend;
      const checks = mend === "commit" && (body.checks ?? repo.mendChecks);
      const conflicts = mend === "commit" && (body.conflicts ?? repo.mendConflicts);
      const changed = await c.var.data.update("reviewRepos", repo.id, {
        mend,
        mendChecks: checks,
        mendConflicts: conflicts,
      });
      if (!changed) return apiError(c, "not_found");
      await audit(c.var.data, "auto_review.mend_changed", {
        repo: repo.fullName,
        mend,
        checks,
        conflicts,
      });
      return c.json({ mend, checks, conflicts } satisfies AutoReviewMendView);
    },
  );

  route.post(
    "/mends",
    requireSession(["web"]),
    perMinute("platform"),
    jsonBody(requestBody),
    async (c) => {
      const data = c.var.data;
      const found = await Promise.all(
        c.req.valid("json").findings.map((id) => data.get("findings", id)),
      );
      const asked = found.filter((f) => f !== undefined);
      const [first] = asked;
      if (!first || asked.length < found.length) return apiError(c, "not_found");
      // One pull request a request: the findings of one review of it.
      if (asked.some((f) => f.reviewId !== first.reviewId)) return apiError(c, "not_found");
      const enrolled = await enrolledPull(c, first);
      if (!enrolled) return apiError(c, "not_found");
      const policy = await fixPolicy(c.var.db, data, enrolled.repo, enrolled.number);
      const pull = { ...enrolled, repo: underPolicy(enrolled.repo, policy) };
      const answer = async (outcome: MendRequestView["outcome"]) =>
        c.json({
          outcome,
          mend: await pullView(c, pull.repo, pull.number),
        } satisfies MendRequestView);
      if (policy.mend !== "commit") return answer("not_enabled");
      // A fix is asked for what is still open and the judge kept, as `ocra fix` asks.
      const wanted = asked
        .filter((f) => f.status === "open" && !f.lowConfidence)
        .map((f) => ({ findingId: f.id, fingerprint: f.fingerprint }));
      const now = new Date();
      const { queued, limited } = await data.mends.request(
        { reviewRepoId: pull.repo.id, number: pull.number },
        wanted,
        MAX_DAILY_FIX_REQUESTS,
        new Date(now.getTime() + MEND_DEBOUNCE_MS),
        now,
      );
      if (queued === 0 && limited) {
        return apiError(c, "daily_limit", { limit: MAX_DAILY_FIX_REQUESTS });
      }
      if (queued > 0) {
        await audit(data, "pull.mend_requested", {
          pull: `${pull.repo.fullName}#${pull.number}`,
          findings: queued,
        });
        service.kick();
      }
      return answer(queued > 0 ? "queued" : "requested");
    },
  );

  /** The account's enrolled repository a pull request is named in. */
  const repoOf = async (c: Context<AppEnv>, ref: { platform: string; repo: string }) => {
    const platform = platformsOf(c.env, c.req.url).find((p) => p.kind === ref.platform);
    return (
      platform &&
      (await c.var.data.findOne("reviewRepos", {
        platform: platform.kind,
        host: platform.host,
        fullName: ref.repo,
      }))
    );
  };

  route.post(
    "/mends/conflicts",
    requireSession(["web"]),
    perMinute("platform"),
    jsonBody(pullQuery),
    async (c) => {
      const data = c.var.data;
      const ref = c.req.valid("json");
      const enrolled = await repoOf(c, ref);
      if (!enrolled || !(await pullIsOpen(data, enrolled.id, ref.number))) {
        return apiError(c, "not_found");
      }
      const repo = underPolicy(enrolled, await fixPolicy(c.var.db, data, enrolled, ref.number));
      const answer = async (outcome: MendRequestView["outcome"]) =>
        c.json({
          outcome,
          mend: await pullView(c, repo, ref.number),
        } satisfies MendRequestView);
      const now = new Date();
      const suggest = repo.mend !== "commit" || !repo.mendConflicts;
      const asked = await data.mends.askConflicts(
        { reviewRepoId: repo.id, number: ref.number },
        suggest,
        MAX_DAILY_FIX_REQUESTS,
        new Date(now.getTime() + MEND_DEBOUNCE_MS),
        now,
      );
      if (asked === "limited") {
        return apiError(c, "daily_limit", { limit: MAX_DAILY_FIX_REQUESTS });
      }
      if (asked === "queued") {
        await audit(data, "pull.mend_conflicts_requested", {
          pull: `${repo.fullName}#${ref.number}`,
          suggest,
        });
        service.kick();
      }
      return answer(asked);
    },
  );

  route.post(
    "/mends/stop",
    requireSession(["web"]),
    perMinute("platform"),
    jsonBody(pullQuery),
    async (c) => {
      const data = c.var.data;
      const ref = c.req.valid("json");
      const repo = await repoOf(c, ref);
      if (!repo) return apiError(c, "not_found");
      const outcome = await data.mends.stop(repo.id, ref.number, new Date());
      const platform = platformsOf(c.env, c.req.url).find(
        (p) => p.kind === repo.platform && p.host === repo.host,
      );
      const bot = platform && (await c.var.bots?.forRepo(repo).catch(() => null));
      if (outcome === "stopped" && platform && bot) {
        await unlabelIdle(data, {
          platform,
          token: bot.token,
          fullName: repo.fullName,
          reviewRepoId: repo.id,
          number: ref.number,
        });
      }
      if (outcome !== "idle") {
        await audit(data, "pull.mend_stopped", { pull: `${repo.fullName}#${ref.number}`, outcome });
      }
      const policy = await fixPolicy(c.var.db, data, repo, ref.number);
      return c.json({
        outcome,
        mend: await pullView(c, underPolicy(repo, policy), ref.number),
      } satisfies MendStopView);
    },
  );

  route.get("/mends", requireSession(["web"]), async (c) => {
    const ref = pullQuery.safeParse(c.req.query());
    if (!ref.success) return apiError(c, "not_found");
    const repo = await repoOf(c, ref.data);
    if (!repo)
      return c.json({
        level: null,
        loop: null,
        items: [],
        checks: [],
        conflicts: [],
        resolves: false,
        suggests: false,
        ship: null,
      } satisfies PullMendView);
    const policy = await fixPolicy(c.var.db, c.var.data, repo, ref.data.number);
    return c.json(await pullView(c, underPolicy(repo, policy), ref.data.number));
  });

  return route;
}
