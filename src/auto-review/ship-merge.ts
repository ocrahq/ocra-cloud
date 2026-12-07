import { audit } from "../audit.js";
import type { Row, Scoped } from "../db/scoped.js";
import { advance, type MergeRunner } from "../merge-when-ready/advance.js";
import { ownUser } from "../notify/pull-events.js";
import { accessToken } from "../platforms/links.js";
import { repoIdentity } from "../platforms/platform.js";
import { loopFacts } from "../pull/loops.js";
import { mergeMethodsOf } from "../pull/merge.js";
import { openAtHead } from "../pull/open-findings.js";
import { fixPolicy } from "./ship.js";
import { type CurrentSignal, pullsOf, shipsCurrent } from "./ship-current.js";
import { severe } from "./ship-work.js";

// Ship mode merges a pull request it is done with only where its repository
// says so and its author let it, and never as the bot: it arms merge when
// ready as the author, as they would from the pull request's page, so the
// platform's protections, ocra's own gate (src/merge-when-ready/advance.ts)
// and a push that disarms it all hold. Done means the user's own open pull
// request, its head reviewed with no critical finding or warning open, and
// its fix loop idle: not stopped, failed or left with conflicts. A head is
// armed once: one a person cancelled stays cancelled.

const idleLoop = (job: Row<"mendJobs"> | undefined) => {
  if (!job) return true;
  const facts = loopFacts(job);
  return (
    !job.stop &&
    job.error !== "stopped" &&
    !facts.running &&
    !facts.failed &&
    !facts.capped &&
    !facts.conflicts
  );
};

/** Arms merge when ready on one pull request Ship is done with, where it may; whether it did. */
export async function shipMerge(
  runner: MergeRunner,
  data: Scoped,
  repo: Row<"reviewRepos">,
  number: number,
  now = new Date(),
): Promise<boolean> {
  if (repo.paused || !repo.shipMerge) return false;
  const settings = await data.findOne("shipSettings", {});
  if (settings?.mode !== "ship" || !settings.mergeMine) return false;
  if (await data.findOne("pausedPulls", { reviewRepoId: repo.id, number })) return false;
  const pull = await data.findOne("pullIndex", { reviewRepoId: repo.id, number });
  if (pull?.state !== "open" || pull.draft || !pull.head) return false;
  const platform = runner.platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
  const own = platform && (await ownUser(runner.db, data, repo));
  if (!platform || !own || pull.authorId !== own.id) return false;
  const author = { id: pull.authorId, login: pull.author };
  const policy = await fixPolicy(runner.db, data, repo, number, { author });
  if (!policy.ship || policy.mend !== "commit") return false;
  if (!idleLoop((await data.mends.forPull(repo.id, number))?.job)) return false;
  const { review, open } = await openAtHead(data, {
    prRepository: repoIdentity(platform, repo.fullName),
    prNumber: number,
    prHeadSha: pull.head,
  });
  if (!review || open.some(severe)) return false;
  const token = await accessToken(data, runner.env, platform);
  const method = token && (await mergeMethodsOf(platform, token, repo.fullName))[0];
  if (!method) return false;
  const intent = await data.mergeIntents.armOnce(
    {
      platform: platform.kind,
      host: platform.host,
      fullName: repo.fullName,
      number,
      method,
      mode: "server",
      head: pull.head,
      keepOnPush: false,
      armedBy: own.login ?? pull.author ?? "",
    },
    now,
  );
  if (!intent) return false;
  await audit(data, "pull.ship_merge_armed", {
    pull: `${repo.fullName}#${number}`,
    head: pull.head,
    method,
  });
  await advance({ runner, data, platform, repo }, intent, now);
  return true;
}

/** Arms each pull request a delivery may have left done, as shipMerge does; how many. */
export async function shipMergeOn(
  runner: MergeRunner,
  data: Scoped,
  repo: Row<"reviewRepos">,
  signal: CurrentSignal,
): Promise<number> {
  if (!repo.shipMerge || !(await shipsCurrent(data))) return 0;
  let armed = 0;
  for (const number of await pullsOf(data, repo, signal)) {
    if (await shipMerge(runner, data, repo, number)) armed++;
  }
  return armed;
}
