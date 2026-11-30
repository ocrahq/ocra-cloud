import type { Db } from "../db/client.js";
import { claimBuild } from "../db/graphs.js";
import { type Row, type Scoped, scoped } from "../db/scoped.js";
import type { BotCredential, BotTokens } from "../platforms/bot.js";
import type { CodePlatform } from "../platforms/platform.js";
import type { CodePlatformKind } from "../shared/index.js";
import { BUILD_LEASE_MS, type BuildFailure, failBuild } from "./runner.js";

/** Builds refused in a row (a repository or bot gone) before a claim answers none. */
const MAX_REFUSED = 3;

/** A queued build as a runner takes it: the commit, and a bot credential to clone it with. */
export type GraphAssignment = {
  id: string;
  accountId: string;
  attempts: number;
  leaseUntil: Date;
  graphRepoId: string;
  commit: string;
  repo: { platform: CodePlatformKind; url: string; fullName: string };
  bot: BotCredential;
};

export type BuildSource = {
  db: Db;
  platforms: readonly CodePlatform[];
  bots: BotTokens;
  recover?: boolean;
  now?: Date;
};

/**
 * What the bot's token is chosen for: on GitLab the account's enrolled
 * repository of the graph's project where there is one, so that the
 * project's own access token clones it as it reviews it; else the graph's.
 */
async function enrolledOrKept(data: Scoped, repo: Row<"graphRepos">) {
  const { platform, host, platformRepoId } = repo;
  if (platform !== "gitlab") return repo;
  return (await data.findOne("reviewRepos", { platform, host, platformRepoId })) ?? repo;
}

/** Claims the next due build a runner can clone; undefined when none is. */
export async function assignBuild(source: BuildSource): Promise<GraphAssignment | undefined> {
  for (let refused = 0; refused < MAX_REFUSED; refused++) {
    const now = source.now ?? new Date();
    const build = await claimBuild(
      source.db,
      now,
      BUILD_LEASE_MS,
      refused === 0 ? source.recover : false,
    );
    if (!build) return undefined;
    const data = scoped(source.db, build.accountId);
    const repo = await data.get("graphRepos", build.graphRepoId);
    const platform =
      repo && source.platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
    const bot = platform && (await source.bots.forRepo(await enrolledOrKept(data, repo)));
    if (repo && platform && bot) {
      return {
        id: build.id,
        accountId: build.accountId,
        attempts: build.attempts,
        leaseUntil: build.leaseUntil,
        graphRepoId: repo.id,
        commit: build.commit,
        repo: { platform: platform.kind, url: platform.url, fullName: repo.fullName },
        bot,
      };
    }
    const reason: BuildFailure = !repo ? "repo_gone" : !platform ? "platform_gone" : "no_bot";
    await failBuild(source.db, build, reason, now);
  }
  return undefined;
}
