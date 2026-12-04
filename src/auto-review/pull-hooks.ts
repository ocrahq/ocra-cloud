import type { Context } from "hono";
import { z } from "zod";
import { automate } from "../automations/run.js";
import { reviewRepoFor } from "../db/review-jobs.js";
import { scoped } from "../db/scoped.js";
import { defer } from "../defer.js";
import { COMMIT_ID } from "../platforms/contents.js";
import { githubHostOf } from "../platforms/registry.js";
import type { AppEnv } from "../types.js";
import { renameRepository } from "./lifecycle.js";
import type { AutoReviewService } from "./service.js";
import { shipsDraft } from "./ship.js";
import { commentSkip, runnersOffline } from "./skip-note.js";

// A pull request of an enrolled repository is queued for review when it
// opens, reopens, leaves draft or gains commits (ADR-0046, 2). A draft is
// not, unless Ship mode takes drafts on it (./ship.ts). Its pre-merge
// checks are evaluated then, and again when its title or description is
// edited; its later events run the automation rules on it
// (src/automations/pull-events.ts). GitLab's note hook, on the same
// address, queues answers (./replies.ts); its merge request and pipeline
// hooks also move the intents armed to merge when ready
// (src/merge-when-ready/) and the stacks (a merge, or a move off a branch
// merged lately, src/stack-merge/hooks.ts), and a failed merge request
// pipeline tells its author (src/notify/ci-hooks.ts).
// A GitHub pull request event naming the repository by a new path renames
// it (./lifecycle.ts); a GitLab hook's path is not trusted for that (its
// secret proves the project's id only), the daily reconciliation reads it.
// A paused repository queues no review.

export type PullChange = {
  fullName: string;
  number: number;
  head: string;
  /** Opened, reopened or out of draft, rather than given commits. */
  opened: boolean;
  facts: { author?: string; baseBranch?: string; title?: string; labels?: string[] };
};

const GITHUB_ACTIONS = new Set(["opened", "reopened", "synchronize", "ready_for_review"]);

const githubPull = z.object({
  action: z.string(),
  number: z.number().int().min(1),
  pull_request: z.object({
    draft: z.boolean().optional(),
    head: z.object({ sha: z.string() }),
    title: z.string().optional(),
    user: z.object({ login: z.string(), id: z.number().optional() }).optional(),
    body: z.string().nullish(),
    base: z.object({ ref: z.string() }).optional(),
    labels: z.array(z.object({ name: z.string() })).optional(),
  }),
  repository: z.object({ id: z.number(), full_name: z.string() }),
});

/** A GitHub App webhook's pull request event (src/webhooks.ts verified it). */
export async function queueGithubPull(
  c: Context<AppEnv>,
  service: AutoReviewService,
  body: unknown,
): Promise<number> {
  const parsed = githubPull.safeParse(body);
  if (!parsed.success) return 0;
  const { action, number, pull_request: pull, repository } = parsed.data;
  const reviews = GITHUB_ACTIONS.has(action);
  if (!reviews && action !== "edited") return 0;
  const repo = await reviewRepoFor(
    c.var.db,
    "github",
    githubHostOf(c.env).host,
    String(repository.id),
  );
  if (!repo) return 0;
  if (pull.draft) {
    const author = pull.user
      ? { id: pull.user.id === undefined ? null : String(pull.user.id), login: pull.user.login }
      : null;
    const known = { author, description: pull.body };
    if (!(await shipsDraft(c.var.db, repo, number, known))) {
      if (action === "opened" && repo.automatic && !repo.paused) {
        commentSkip(c, repo, repository.full_name, number, "draft");
      }
      return 0;
    }
  }
  if (repo.fullName !== repository.full_name) {
    await renameRepository(c.var.db, githubSite(c), repo.platformRepoId, repository.full_name);
  }
  if (!reviews) {
    service.checkPull?.(repo.accountId, repo.id, number);
    return 0;
  }
  return queue(c, service, repo, {
    fullName: repository.full_name,
    number,
    head: pull.head.sha,
    opened: action !== "synchronize",
    facts: {
      ...(pull.user ? { author: pull.user.login } : {}),
      ...(pull.base ? { baseBranch: pull.base.ref } : {}),
      ...(pull.title !== undefined ? { title: pull.title } : {}),
      ...(pull.labels ? { labels: pull.labels.map((l) => l.name) } : {}),
    },
  });
}

export async function queue(
  c: Context<AppEnv>,
  service: AutoReviewService,
  repo: NonNullable<Awaited<ReturnType<typeof reviewRepoFor>>>,
  change: PullChange,
): Promise<number> {
  if (!COMMIT_ID.test(change.head)) return 0;
  const data = scoped(c.var.db, repo.accountId);
  const { skipped, run } = await automate(c, data, {
    trigger: "queued",
    eventKey: `${repo.id}#${change.number}@${change.head}`,
    repo: { ...repo, fullName: change.fullName },
    pull: { host: repo.host, fullName: change.fullName, number: change.number },
    facts: { repoId: repo.id, ...change.facts },
    acts: change.opened,
    consoleUrl: new URL("/settings", c.req.url).toString(),
  });
  defer(c, run);
  // A pull request a rule skips the review of still has its checks.
  service.checkPull?.(repo.accountId, repo.id, change.number);
  if (skipped && change.opened && repo.automatic && !repo.paused) {
    commentSkip(c, repo, change.fullName, change.number, "rule");
  }
  // Switched off, or paused on the pull request (./commands.ts), a review runs only when a person
  // asks for one; with the repository paused (./lifecycle.ts), none runs.
  if (
    skipped ||
    !repo.automatic ||
    repo.paused ||
    (await data.commands.paused(repo.id, change.number))
  ) {
    return 0;
  }
  const now = new Date();
  const queued = await data.autoReview.queue(repo.id, change.number, change.head, now);
  if (queued) service.kick();
  if (queued && change.opened && service.remote && (await runnersOffline(c.var.db, now))) {
    commentSkip(c, repo, change.fullName, change.number, "offline");
  }
  return queued ? 1 : 0;
}

const githubSite = (c: Context<AppEnv>) => {
  const { host, url } = githubHostOf(c.env);
  return { kind: "github" as const, host, url };
};
