import { Hono } from "hono";
import { z } from "zod";
import { sameText, sha256Hex } from "../crypto.js";
import { reposForPush } from "../db/graphs.js";
import { apiError, jsonBody } from "../http.js";
import { gitlabClientOf } from "../platforms/registry.js";
import type { AppEnv } from "../types.js";
import { MAX_HOOK_BODY, queue } from "./push-hooks.js";
import type { GraphService } from "./service.js";

const gitlabPush = z.object({
  ref: z.string(),
  checkout_sha: z.string().nullable(),
  project: z.object({
    id: z.number(),
    path_with_namespace: z.string(),
    default_branch: z.string(),
  }),
});

/** GitLab's project hooks, each proven by the secret of the repository it names. */
export function graphWebhooks(service: GraphService) {
  const hooks = new Hono<AppEnv>();

  hooks.post(
    "/gitlab",
    jsonBody(z.union([gitlabPush, z.looseObject({})]), { max: MAX_HOOK_BODY }),
    async (c) => {
      const client = gitlabClientOf(c.env);
      if (!client) return apiError(c, "not_found");
      const token = c.req.header("x-gitlab-token");
      if (!token) return apiError(c, "unauthenticated");
      const body = c.req.valid("json");
      if (c.req.header("x-gitlab-event") !== "Push Hook" || !("project" in body)) {
        return c.json({ queued: 0 }, 202);
      }
      const push = gitlabPush.parse(body);
      const hash = await sha256Hex(token);
      const repos = (
        await reposForPush(c.var.db, "gitlab", new URL(client.url).host, String(push.project.id))
      ).filter((r) => r.webhookSecretHash && sameText(r.webhookSecretHash, hash));
      if (repos.length === 0) return apiError(c, "unauthenticated");
      const queued = await queue(c.var.db, repos, service, {
        platformRepoId: String(push.project.id),
        fullName: push.project.path_with_namespace,
        ref: push.ref,
        defaultBranch: push.project.default_branch,
        commit: push.checkout_sha ?? "",
      });
      return c.json({ queued }, 202);
    },
  );

  return hooks;
}
