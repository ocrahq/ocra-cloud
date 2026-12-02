import type { Db } from "../db/client.js";
import type { Row, Scoped } from "../db/scoped.js";
import { errorName, logError } from "../log.js";
import { findingStarting } from "../platforms/threads.js";
import { fixPolicy } from "./ship.js";
import type { WorkSource } from "./work.js";

// What follows a round of the fix loop that committed: the threads of the
// findings it fixed are resolved, as a person would once they saw the fix,
// and in Ship mode the new head is reviewed again even where reviews are not
// automatic, since otherwise the loop would wait on nobody.

/** Threads one round resolves at most; more is a person's to tidy. */
const MAX_RESOLVED = 20;

type Platforms = Partial<Pick<WorkSource, "platforms" | "bots">>;

/** Resolves ocra's open threads of these findings on the pull request; how many it resolved. */
export async function resolveFixedThreads(
  source: Platforms,
  repo: Row<"reviewRepos">,
  number: number,
  fingerprints: readonly string[],
): Promise<number> {
  const { platforms, bots } = source;
  if (fingerprints.length === 0 || !platforms || !bots) return 0;
  const platform = platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
  // Resolving a thread takes write access to the repository, as it does for a person.
  const bot = platform && (await bots.forRepo(repo, "commit").catch(() => null));
  if (!platform || !bot) return 0;
  const listing = await platform.threads.list(bot.token, repo.fullName, number);
  if (!listing) return 0;
  const fixed = new Set(fingerprints);
  const open = listing.threads.filter((t) => {
    const finding = findingStarting(t.comments[0]?.body ?? "");
    return !t.resolved && t.canResolve && finding !== undefined && fixed.has(finding);
  });
  let resolved = 0;
  for (const thread of open.slice(0, MAX_RESOLVED)) {
    const done = await platform.threads.resolve(bot.token, repo.fullName, number, thread.id, true);
    if (done?.outcome === "done") resolved++;
  }
  return resolved;
}

/**
 * Queues a review of the commit a round made, where the pull request's
 * policy fixes findings unasked and nothing else will: a repository whose
 * reviews are automatic reviews the push from its webhook.
 */
async function reviewShipRound(
  db: Db,
  data: Scoped,
  repo: Row<"reviewRepos">,
  number: number,
  commit: string,
  now: Date,
): Promise<boolean> {
  if (repo.automatic || repo.paused) return false;
  if (await data.commands.paused(repo.id, number)) return false;
  if (!(await fixPolicy(db, data, repo, number)).findings) return false;
  return data.autoReview.queue(repo.id, number, commit, now);
}

/** Both, each on its own: one failing leaves the other done. */
export async function followCommittedRound(
  source: Pick<WorkSource, "db"> & Platforms,
  data: Scoped,
  repo: Row<"reviewRepos">,
  round: { jobId: string; number: number; commit: string; fixed: readonly string[] },
  now: Date,
): Promise<void> {
  const steps = [
    () => reviewShipRound(source.db, data, repo, round.number, round.commit, now),
    () => resolveFixedThreads(source, repo, round.number, round.fixed),
  ];
  for (const step of steps) {
    await step().catch((e) =>
      logError("mend_follow_up_failed", { job: round.jobId, error: errorName(e) }),
    );
  }
}
