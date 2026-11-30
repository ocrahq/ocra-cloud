import type { Context } from "hono";
import { audit } from "../audit.js";
import { sha256Hex } from "../crypto.js";
import type { Row, Scoped } from "../db/scoped.js";
import type { BotTokens } from "../platforms/bot.js";
import type { CodePlatform } from "../platforms/platform.js";
import { platformsOf } from "../platforms/registry.js";
import type { AutoReviewWebhookView } from "../shared/index.js";
import type { AppEnv } from "../types.js";
import { type HookTarget, provisionGitlabHook, removeGitlabHook } from "./gitlab-hook.js";

// A GitLab project's hook added for the account (docs/gitlab.md), with the
// project's own access token or GITLAB_BOT_TOKEN, which GitLab lets manage
// hooks from the Maintainer role. Without one, or below it, the hook is
// added by hand and reviews still arrive.

export type EnrolledRepo = Row<"reviewRepos">;

const GITLAB_HOOK = "/api/auto-review/webhooks/gitlab";

export const gitlabHookUrl = (requestUrl: string) => new URL(GITLAB_HOOK, requestUrl).toString();

const PROBLEMS = {
  token: "no token may add the webhook: give the project an access token with the Maintainer role",
  role: "the token needs the Maintainer role to add the webhook",
  rejected: "GitLab refused the token: it is revoked or expired",
  unreachable: "GitLab did not answer",
} as const;

type Problem = keyof typeof PROBLEMS;

/** The events of GitLab's Settings → Webhooks that ./webhooks.ts reads, as GitLab names them. */
export const HAND_EVENTS = ["Merge request events", "Comments", "Pipeline events"];

export const byHand = (problem: Problem, url: string) =>
  `${PROBLEMS[problem]}; add it by hand: ${url}, with ${HAND_EVENTS.slice(0, -1).join(", ")} and ${HAND_EVENTS.at(-1)}`;

/** What adding a hook needs: the account's data, the bots, and the address it points to. */
export type HookScope = { data: Scoped; bots: BotTokens | undefined; hookUrl: string };

export const hookScopeOf = (c: Context<AppEnv>): HookScope => ({
  data: c.var.data,
  bots: c.var.bots,
  hookUrl: gitlabHookUrl(c.req.url),
});

async function targetFor(bots: BotTokens | undefined, repo: EnrolledRepo, platform: CodePlatform) {
  const bot = await bots?.forRepo(repo).catch(() => null);
  if (!bot) return null;
  return {
    instance: platform.url,
    projectId: repo.platformRepoId,
    token: bot.token,
  } satisfies HookTarget;
}

/**
 * Adds or updates the project's hook with `secret` and keeps its id, and
 * the secret's hash once GitLab took it; a problem when it could not.
 */
export async function setUpGitlabHook(
  scope: HookScope,
  repo: EnrolledRepo,
  platform: CodePlatform,
  secret: string,
): Promise<{ ok: true } | { ok: false; problem: Problem }> {
  const target = await targetFor(scope.bots, repo, platform);
  if (!target) return { ok: false, problem: "token" };
  const hook = await provisionGitlabHook(target, scope.hookUrl, secret, repo.webhookId);
  if (!hook.ok) return { ok: false, problem: hook.reason };
  const kept = await scope.data.update("reviewRepos", repo.id, {
    webhookId: hook.id,
    webhookSecretHash: await sha256Hex(secret),
  });
  if (kept) await audit(scope.data, "auto_review.webhook_added", { repo: repo.fullName });
  return { ok: true };
}

/**
 * What enrolling a GitLab project answers of its hook, after ocra tried to
 * add it.
 */
export async function enrolledGitlabHook(
  scope: HookScope,
  repo: EnrolledRepo,
  platform: CodePlatform,
  secret: string,
): Promise<AutoReviewWebhookView> {
  const url = scope.hookUrl;
  const set = await setUpGitlabHook(scope, repo, platform, secret);
  return set.ok
    ? { url, secret, managed: true }
    : { url, secret, managed: false, problem: byHand(set.problem, url) };
}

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
