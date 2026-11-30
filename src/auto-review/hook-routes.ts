import { type Context, Hono } from "hono";
import { audit } from "../audit.js";
import { randomToken, sha256Hex } from "../crypto.js";
import { apiError } from "../http.js";
import { platformsOf } from "../platforms/registry.js";
import { perMinute } from "../rate.js";
import { requireSession } from "../session.js";
import type { AutoReviewWebhookSecretView, AutoReviewWebhookView } from "../shared/index.js";
import type { AppEnv } from "../types.js";
import {
  byHand,
  type EnrolledRepo,
  gitlabHookUrl,
  HAND_EVENTS,
  hookScopeOf,
  setUpGitlabHook,
  targetFor,
} from "./enrolled-hook.js";
import { removeGitlabHook } from "./gitlab-hook.js";

const secretRoute = (id: string) => `/api/auto-review/repos/${id}/webhook/secret`;

/** Removes the hook ocra added for a project no longer enrolled; recorded, never refused. */
export async function removeEnrolledHook(c: Context<AppEnv>, repo: EnrolledRepo): Promise<void> {
  if (repo.platform !== "gitlab" || !repo.webhookId) return;
  const platform = platformsOf(c.env, c.req.url).find(
    (p) => p.kind === "gitlab" && p.host === repo.host,
  );
  const target = platform && (await targetFor(c.var.bots, repo, platform));
  const removed = !!target && (await removeGitlabHook(target, repo.webhookId).catch(() => false));
  await audit(c.var.data, "auto_review.webhook_removed", { repo: repo.fullName, removed });
}

const refuse = (c: Context<AppEnv>, message: string) =>
  apiError(c, "invalid_body", { issues: [{ path: ["webhook"], message }] });

export function gitlabHookRoute() {
  const route = new Hono<AppEnv>();

  /** The account's enrolled GitLab project and its instance, or the refusal. */
  async function gitlabRepo(c: Context<AppEnv>, only: string) {
    const repo = await c.var.data.get("reviewRepos", c.req.param("id") ?? "");
    if (!repo) return { refused: apiError(c, "not_found") };
    if (repo.platform !== "gitlab") return { refused: refuse(c, only) };
    const platform = platformsOf(c.env, c.req.url).find(
      (p) => p.kind === "gitlab" && p.host === repo.host,
    );
    if (!platform) return { refused: apiError(c, "not_found") };
    return { repo, platform };
  }

  // A new secret each time: the one shown at enrolment is not kept.
  route.post("/repos/:id/webhook", requireSession(["web"]), perMinute("settings"), async (c) => {
    const found = await gitlabRepo(c, "only a GitLab project's webhook is added by ocra");
    if ("refused" in found) return found.refused;
    const { repo, platform } = found;
    const url = gitlabHookUrl(c.req.url);
    const secret = randomToken("ocra_hook_");
    const set = await setUpGitlabHook(hookScopeOf(c), repo, platform, secret);
    if (!set.ok) {
      return set.problem === "unreachable"
        ? apiError(c, "upstream_unreachable")
        : refuse(
            c,
            `${byHand(set.problem, url)}, and a new secret from POST ${secretRoute(repo.id)}`,
          );
    }
    return c.json({ url, secret, managed: true } satisfies AutoReviewWebhookView);
  });

  // For the hook added by hand: the secret replaces the one any existing hook
  // proves itself with, so that hook is refused until it is given this one.
  // A hook ocra added is the user's from then on: it is no longer updated or
  // removed by ocra, since only the user can give it the new secret.
  route.post(
    "/repos/:id/webhook/secret",
    requireSession(["web"]),
    perMinute("settings"),
    async (c) => {
      const found = await gitlabRepo(c, "only a GitLab project's webhook has a secret set here");
      if ("refused" in found) return found.refused;
      const { repo } = found;
      const secret = randomToken("ocra_hook_");
      const replaced = await c.var.data.update(
        "reviewRepos",
        repo.id,
        { webhookSecretHash: await sha256Hex(secret), webhookId: null },
        { webhookSecretHash: repo.webhookSecretHash },
      );
      if (!replaced) return apiError(c, "stale");
      await audit(c.var.data, "auto_review.webhook_secret_rotated", { repo: repo.fullName });
      return c.json({
        url: gitlabHookUrl(c.req.url),
        secret,
        events: HAND_EVENTS,
      } satisfies AutoReviewWebhookSecretView);
    },
  );

  return route;
}
