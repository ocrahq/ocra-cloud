import { JOB_ATTEMPTS } from "../db/job-recovery.js";
import { type Scoped, scoped } from "../db/scoped.js";
import { errorName, logError } from "../log.js";
import { noteFailedJob } from "../notify/feed.js";
import type { WorkRef, WorkSource } from "./work.js";

// A hosted review that ends without posting is never silent: the console's
// feed has a notice (../notify/feed.ts), and the pull request has a comment
// from the bot that says what happened and what to do, where the bot can
// still write there. A review that waits for the account's daily limit says
// so once, on its first wait.

export type NoteSource = Pick<WorkSource, "db" | "companyModels"> &
  Partial<Pick<WorkSource, "platforms" | "bots" | "publicUrl">>;

/** Why a review ended without posting, as far as the pull request is told. */
export type ReviewStop = "clone_failed" | "review_failed" | "daily_limit";

const TRIES = `${JOB_ATTEMPTS} times`;
const short = (head: string) => `\`${head.slice(0, 7)}\``;
const AGAIN = "Comment `@ocra-cloud review` on a line of its own to run it again.";

/** What the comment says: what happened, then what to do. */
export function stopText(
  stop: ReviewStop,
  facts: { head: string; console: string | null; keys: number; refusedKey: string | null },
): string {
  const at = (path: string, name: string) =>
    facts.console ? `[${name}](${facts.console}${path})` : name;
  const what = `ocra could not review ${short(facts.head)}`;
  switch (stop) {
    case "daily_limit":
      return `ocra's review of ${short(facts.head)} waits for this account's daily limit on model calls and runs again after 00:00 UTC. The limit is under ${at("/budget", "Budget")}.`;
    case "clone_failed":
      return `${what}: it could not clone the repository, ${TRIES}. Check that the ocra app can still read this repository. ${AGAIN}`;
    case "review_failed":
      if (facts.keys === 0)
        return `${what}: the account has no model key. Add one under ${at("/keys", "Keys")}, then comment \`@ocra-cloud review\` on a line of its own.`;
      if (facts.refusedKey)
        return `${what}: ${facts.refusedKey} refused the account's key. Replace it under ${at("/keys", "Keys")}, then comment \`@ocra-cloud review\` on a line of its own.`;
      return `${what}: the review stopped before it posted, ${TRIES}. What the run reported is under ${at("/live", "Live")}. ${AGAIN}`;
  }
}

async function keyFacts(data: Scoped): Promise<{ keys: number; refusedKey: string | null }> {
  const keys = await data.find("providerKeys", {});
  return {
    keys: keys.length,
    refusedKey: keys.find((k) => k.checkStatus === "invalid")?.provider ?? null,
  };
}

/** Comments on the pull request of the review job; never throws. */
export async function commentStop(
  source: NoteSource,
  data: Scoped,
  jobId: string,
  stop: ReviewStop,
): Promise<void> {
  const { platforms, bots } = source;
  if (!platforms || !bots) return;
  try {
    const job = await data.get("reviewJobs", jobId);
    const repo = job && (await data.get("reviewRepos", job.reviewRepoId));
    const platform =
      repo && platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
    const bot = platform && (await bots.forRepo(repo));
    if (!job || !repo || !platform || !bot) return;
    const keys = source.companyModels ? { keys: 1, refusedKey: null } : await keyFacts(data);
    const text = stopText(stop, { head: job.head, console: source.publicUrl ?? null, ...keys });
    await platform.actions.comment(bot.token, repo.fullName, job.number, text);
  } catch (e) {
    logError("review_stop_comment_failed", { job: jobId, error: errorName(e) });
  }
}

/**
 * After a job gave up: the console's notice, and for a review that the run
 * could not finish, the pull request's comment.
 */
export async function noteGaveUp(
  source: NoteSource,
  ref: WorkRef,
  failure: string,
  now: Date,
): Promise<void> {
  const data = scoped(source.db, ref.accountId);
  await noteFailedJob(data, ref.kind, ref.id, now);
  if (ref.kind !== "review" || (failure !== "clone_failed" && failure !== "review_failed")) return;
  await commentStop(source, data, ref.id, failure);
}
