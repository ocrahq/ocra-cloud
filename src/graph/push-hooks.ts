import { z } from "zod";
import { reposForPush } from "../db/graphs.js";
import { scoped } from "../db/scoped.js";
import { COMMIT_ID } from "../platforms/contents.js";
import type { AppEnv } from "../types.js";
import type { GraphService } from "./service.js";

// Pushes to a repository's default branch queue a graph build of the new
// commit for every account that added the repository. Only trusted
// revisions are built (ADR-0041, 5): never a pull request's head.

/** A push hook's body: GitHub caps a push's listed commits at 20. */
export const MAX_HOOK_BODY = 2 * 1024 * 1024;

export type Push = {
  platformRepoId: string;
  fullName: string;
  ref: string;
  defaultBranch: string;
  commit: string;
};

const githubPush = z.object({
  ref: z.string(),
  after: z.string(),
  repository: z.object({ id: z.number(), full_name: z.string(), default_branch: z.string() }),
});

/** A GitHub App webhook's push (src/webhooks.ts verified it): queues the graph builds it calls for. */
export async function queueGithubPush(
  db: AppEnv["Variables"]["db"],
  host: string,
  service: GraphService,
  body: unknown,
): Promise<number> {
  const parsed = githubPush.safeParse(body);
  if (!parsed.success) return 0;
  const push = parsed.data;
  const repos = await reposForPush(db, "github", host, String(push.repository.id));
  return queue(db, repos, service, {
    platformRepoId: String(push.repository.id),
    fullName: push.repository.full_name,
    ref: push.ref,
    defaultBranch: push.repository.default_branch,
    commit: push.after,
  });
}

export async function queue(
  db: AppEnv["Variables"]["db"],
  repos: Awaited<ReturnType<typeof reposForPush>>,
  service: GraphService,
  push: Push,
): Promise<number> {
  // A deleted branch pushes the zero commit; a tag or another branch is not the graph's.
  if (push.ref !== `refs/heads/${push.defaultBranch}`) return 0;
  if (!COMMIT_ID.test(push.commit) || /^0+$/.test(push.commit)) return 0;
  let queued = 0;
  for (const repo of repos) {
    const data = scoped(db, repo.accountId);
    if (repo.fullName !== push.fullName || repo.branch !== push.defaultBranch) {
      await data.update("graphRepos", repo.id, {
        fullName: push.fullName,
        branch: push.defaultBranch,
      });
    }
    if (await data.graphs.queueBuild(repo.id, push.commit)) queued++;
  }
  if (queued > 0) service.kick();
  return queued;
}
