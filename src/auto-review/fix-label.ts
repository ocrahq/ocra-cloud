import type { Context } from "hono";
import { z } from "zod";
import { type ReviewRepo, reviewRepoFor } from "../db/review-jobs.js";
import { type Scoped, scoped } from "../db/scoped.js";
import { errorName, logError } from "../log.js";
import { sameLabel } from "../platforms/edits.js";
import type { CodePlatform } from "../platforms/platform.js";
import { platformsOf } from "../platforms/registry.js";
import type { AppEnv } from "../types.js";
import type { WorkSource } from "./work.js";

// The label a pull request carries while its fix loop works for `@ocra-cloud fix`
// or Ship (./commands.ts, ./ship-work.ts): put on when a round is queued, and
// taken off once no round waits or runs, so whoever opens it sees that ocra
// is fixing. A pull request that closes still carrying it loses it then,
// whatever the loop recorded: nothing fixes a closed one.

export const FIXING_LABEL = "ocra: fixing";

type Pull = {
  platform: CodePlatform;
  token: string;
  fullName: string;
  reviewRepoId: string;
  number: number;
};

/** Takes the label off the pull request once its loop is idle, when the bot put it on. */
export async function unlabelIdle(data: Scoped, pull: Pull): Promise<void> {
  if (!(await data.mends.unlabel(pull.reviewRepoId, pull.number))) return;
  const removed = await pull.platform.edits.editLabels(pull.token, pull.fullName, pull.number, {
    add: [],
    remove: [FIXING_LABEL],
  });
  if (removed !== "done") logError("fix_label_left", { outcome: removed ?? "unreached" });
}

/** As unlabelIdle, for the loop of a job a run settled, as the bot of its repository. */
export async function unlabelJob(
  source: Pick<WorkSource, "db"> & Partial<Pick<WorkSource, "platforms" | "bots">>,
  accountId: string,
  jobId: string,
): Promise<void> {
  const { platforms, bots } = source;
  if (!platforms || !bots) return;
  try {
    const data = scoped(source.db, accountId);
    const job = await data.get("mendJobs", jobId);
    if (!job?.labeled) return;
    const repo = await data.get("reviewRepos", job.reviewRepoId);
    const platform =
      repo && platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
    const bot = platform && (await bots.forRepo(repo));
    if (!repo || !platform || !bot) return;
    await unlabelIdle(data, {
      platform,
      token: bot.token,
      fullName: repo.fullName,
      reviewRepoId: repo.id,
      number: job.number,
    });
  } catch (e) {
    logError("fix_label_failed", { job: jobId, error: errorName(e) });
  }
}

const githubClose = z.object({
  action: z.literal("closed"),
  number: z.number().int().min(1),
  pull_request: z.object({ labels: z.array(z.object({ name: z.string() })).optional() }),
  repository: z.object({ id: z.number() }),
});

const carries = (labels: readonly string[]) => labels.some((l) => sameLabel(l, FIXING_LABEL));

/** A GitHub pull request event (src/webhooks.ts verified it): a close takes the label off. */
export async function unlabelGithubClose(c: Context<AppEnv>, host: string, body: unknown) {
  const parsed = githubClose.safeParse(body);
  if (!parsed.success) return;
  const { number, pull_request: pull, repository } = parsed.data;
  if (!carries(pull.labels?.map((l) => l.name) ?? [])) return;
  const repo = await reviewRepoFor(c.var.db, "github", host, String(repository.id));
  if (repo) await unlabelClosed(c, repo, number);
}

/** A merge request its repository's hook says closed, with the labels it carries. */
export async function unlabelGitlabClose(
  c: Context<AppEnv>,
  repo: ReviewRepo,
  number: number,
  labels: readonly string[],
) {
  if (carries(labels)) await unlabelClosed(c, repo, number);
}

async function unlabelClosed(c: Context<AppEnv>, repo: ReviewRepo, number: number) {
  try {
    const platform = platformsOf(c.env, c.req.url).find(
      (p) => p.kind === repo.platform && p.host === repo.host,
    );
    const bot = platform && (await c.var.bots?.forRepo(repo).catch(() => null));
    if (!platform || !bot) return;
    await scoped(c.var.db, repo.accountId).mends.unlabel(repo.id, number);
    const removed = await platform.edits.editLabels(bot.token, repo.fullName, number, {
      add: [],
      remove: [FIXING_LABEL],
    });
    if (removed !== "done") logError("fix_label_left", { outcome: removed ?? "unreached" });
  } catch (e) {
    logError("fix_label_failed", { error: errorName(e) });
  }
}
