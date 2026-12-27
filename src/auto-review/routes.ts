import { Hono } from "hono";
import { z } from "zod";
import { audit } from "../audit.js";
import { randomToken, sha256Hex } from "../crypto.js";
import type { ReviewJobSummary } from "../db/review-jobs.js";
import { recentRunners } from "../db/review-runners.js";
import type { Row } from "../db/scoped.js";
import { apiError, jsonBody } from "../http.js";
import { platformAccess } from "../platforms/links.js";
import { platformsOf } from "../platforms/registry.js";
import { perMinute } from "../rate.js";
import { requireSession } from "../session.js";
import {
  type AutoReviewEnrolledView,
  type AutoReviewLearnView,
  type AutoReviewRepoView,
  type AutoReviewSwitchView,
  CODE_PLATFORMS,
  LEARN_MODES,
  REVIEW_DEPTHS,
  type ReviewDepthView,
  type ReviewRunnersView,
} from "../shared/index.js";
import type { AppEnv } from "../types.js";
import { enrollRepo, MAX_REVIEW_REPOS } from "./enroll.js";
import { enrollRoute } from "./enroll-routes.js";
import { enrolledGitlabHook, hookScopeOf, removeEnrolledHook } from "./enrolled-hook.js";
import { fixRoute } from "./fix-routes.js";
import { generateRoute } from "./generate.js";
import { groupRoute } from "./group-routes.js";
import { gitlabHookRoute } from "./hook-routes.js";
import { mendRoute } from "./mend-routes.js";
import { pullCommandRoute } from "./pull-command-routes.js";
import { repoTokenRoute } from "./repo-token-routes.js";
import { restackRoute } from "./restack-routes.js";
import type { AutoReviewService } from "./service.js";
import { shipRepoView } from "./ship.js";
import { shipRoute } from "./ship-routes.js";
import { autoReviewWebhooks } from "./webhooks.js";

const enrollSchema = z.object({
  platform: z.enum(CODE_PLATFORMS),
  // owner/repo on GitHub, group/subgroup/project on GitLab.
  fullName: z
    .string()
    .max(400)
    .regex(/^[\w.-]+(?:\/[\w.-]+)+$/, "a repository path")
    .refine((p) => !p.split("/").some((s) => s === "." || s === ".."), "a repository path"),
  // Off unless asked for: every pull request reviewed is the account's spend.
  automatic: z.boolean().default(false),
});

const depthBody = z.object({ depth: z.enum(REVIEW_DEPTHS) });
const automaticBody = z.object({ automatic: z.boolean() });
const learnBody = z.object({ learn: z.enum(LEARN_MODES) });

const repoView = (r: Row<"reviewRepos">, latest: ReviewJobSummary | undefined) =>
  ({
    id: r.id,
    platform: r.platform,
    host: r.host,
    fullName: r.fullName,
    depth: r.reviewDepth,
    automatic: r.automatic,
    firstPass: r.firstPass,
    learn: r.learn,
    restack: r.restack,
    mend: r.mend,
    mendChecks: r.mendChecks,
    mendConflicts: r.mendConflicts,
    ship: shipRepoView(r),
    hasAccessToken: !!r.accessTokenCiphertext,
    accessTokenBot: r.accessTokenCiphertext ? r.accessTokenBot : null,
    webhookManaged: r.webhookId !== null,
    paused: r.paused,
    latest: latest
      ? {
          number: latest.number,
          head: latest.head,
          state: latest.state,
          error: latest.error,
          finishedAt: latest.finishedAt?.toISOString() ?? null,
        }
      : null,
  }) satisfies AutoReviewRepoView;

export function autoReviewRoute(service: AutoReviewService) {
  const route = new Hono<AppEnv>();

  route.route("/webhooks", autoReviewWebhooks(service));
  route.route("/generate", generateRoute(service));
  route.route("/fixes", fixRoute(service));
  route.route("/", repoTokenRoute());
  route.route("/", pullCommandRoute());
  route.route("/", gitlabHookRoute());
  route.route("/", enrollRoute(repoView));
  route.route("/", groupRoute());
  route.route("/", restackRoute());
  route.route("/", mendRoute(service));
  route.route("/", shipRoute());

  route.get("/repos", requireSession(), async (c) => {
    const [repos, latest] = await Promise.all([
      c.var.data.find("reviewRepos", {}, MAX_REVIEW_REPOS),
      c.var.data.autoReview.latestJobs(),
    ]);
    const byRepo = new Map(latest.map((j) => [j.reviewRepoId, j]));
    return c.json({ repos: repos.map((r) => repoView(r, byRepo.get(r.id))) });
  });

  route.get("/runners", requireSession(), async (c) => {
    const runners = service.remote ? await recentRunners(c.var.db, new Date()) : [];
    return c.json({
      remote: service.remote === true,
      runners: runners.map((r) => ({
        name: r.name,
        version: r.version,
        lastSeenAt: r.lastSeenAt.toISOString(),
      })),
    } satisfies ReviewRunnersView);
  });

  route.post(
    "/repos",
    requireSession(["web"]),
    perMinute("settings"),
    jsonBody(enrollSchema),
    async (c) => {
      const body = c.req.valid("json");
      const platform = platformsOf(c.env, c.req.url).find((p) => p.kind === body.platform);
      if (!platform) return apiError(c, "not_found");
      const { token, linked } = await platformAccess(c.var.data, c.env, platform);
      if (!token) return apiError(c, linked ? "upstream_unreachable" : "github_user");
      // GitLab's project hook proves itself with a secret of its own;
      // GitHub's with the App's signature.
      const secret = platform.kind === "gitlab" ? randomToken("ocra_hook_") : undefined;
      const enrolled = await enrollRepo(c.var.data, platform, token, body.fullName, {
        automatic: body.automatic,
        webhookSecretHash: secret ? await sha256Hex(secret) : null,
      });
      if (enrolled.outcome === "refused") {
        if (enrolled.reason === "unavailable") return apiError(c, "upstream_unreachable");
        if (enrolled.reason === "not_found") return apiError(c, "not_found");
        return apiError(c, "invalid_body", {
          issues: [
            {
              path: ["fullName"],
              message: `another account reviews this repository, or this one has ${MAX_REVIEW_REPOS}`,
            },
          ],
        });
      }
      const repo = enrolled.repo;
      const webhook = secret
        ? await enrolledGitlabHook(hookScopeOf(c), repo, platform, secret)
        : { url: new URL("/api/webhooks/github", c.req.url).toString() };
      const kept = (await c.var.data.get("reviewRepos", repo.id)) ?? repo;
      return c.json({
        repo: repoView(kept, undefined),
        webhook,
      } satisfies AutoReviewEnrolledView);
    },
  );

  route.get("/repos/:id/depth", requireSession(), async (c) => {
    const repo = await c.var.data.get("reviewRepos", c.req.param("id"));
    if (!repo) return apiError(c, "not_found");
    return c.json({ depth: repo.reviewDepth } satisfies ReviewDepthView);
  });

  route.put(
    "/repos/:id/depth",
    requireSession(["web"]),
    perMinute("settings"),
    jsonBody(depthBody),
    async (c) => {
      const { depth } = c.req.valid("json");
      const repo = await c.var.data.get("reviewRepos", c.req.param("id"));
      const changed =
        repo && (await c.var.data.update("reviewRepos", repo.id, { reviewDepth: depth }));
      if (!repo || !changed) return apiError(c, "not_found");
      await audit(c.var.data, "auto_review.depth_changed", { repo: repo.fullName, depth });
      return c.json({ depth } satisfies ReviewDepthView);
    },
  );

  route.put(
    "/repos/:id/first-pass",
    requireSession(["web"]),
    perMinute("settings"),
    jsonBody(z.strictObject({ firstPass: z.boolean() })),
    async (c) => {
      const { firstPass } = c.req.valid("json");
      const repo = await c.var.data.get("reviewRepos", c.req.param("id"));
      if (!repo) return apiError(c, "not_found");
      if (firstPass && !c.var.session.account.shareFindings)
        return apiError(c, "forbidden_for_session");
      const changed = await c.var.data.autoReview.setFirstPass(repo.id, firstPass);
      if (!changed) return apiError(c, firstPass ? "forbidden_for_session" : "not_found");
      await audit(c.var.data, "auto_review.first_pass_changed", { repo: repo.fullName, firstPass });
      return c.json({ firstPass } satisfies Required<Pick<AutoReviewRepoView, "firstPass">>);
    },
  );

  route.put(
    "/repos/:id/automatic",
    requireSession(["web"]),
    perMinute("settings"),
    jsonBody(automaticBody),
    async (c) => {
      const { automatic } = c.req.valid("json");
      const repo = await c.var.data.get("reviewRepos", c.req.param("id"));
      const changed = repo && (await c.var.data.update("reviewRepos", repo.id, { automatic }));
      if (!repo || !changed) return apiError(c, "not_found");
      await audit(c.var.data, "auto_review.automatic_changed", { repo: repo.fullName, automatic });
      return c.json({ automatic } satisfies AutoReviewSwitchView);
    },
  );

  route.put(
    "/repos/:id/learn",
    requireSession(["web"]),
    perMinute("settings"),
    jsonBody(learnBody),
    async (c) => {
      const { learn } = c.req.valid("json");
      const repo = await c.var.data.get("reviewRepos", c.req.param("id"));
      const changed = repo && (await c.var.data.update("reviewRepos", repo.id, { learn }));
      if (!repo || !changed) return apiError(c, "not_found");
      await audit(c.var.data, "auto_review.learn_changed", { repo: repo.fullName, learn });
      return c.json({ learn } satisfies AutoReviewLearnView);
    },
  );

  route.delete("/repos/:id", requireSession(["web"]), async (c) => {
    const repo = await c.var.data.get("reviewRepos", c.req.param("id"));
    const removed = repo !== undefined && (await c.var.data.remove("reviewRepos", repo.id));
    if (repo && removed) {
      await audit(c.var.data, "auto_review.unenrolled", { repo: repo.fullName });
      await removeEnrolledHook(c, repo);
    }
    return c.json({ removed });
  });

  return route;
}
