import type { Row } from "../db/scoped.js";
import type { CodePlatform } from "../platforms/platform.js";
import type { PlatformPull } from "../platforms/pulls.js";
import type { PullLoopFacts } from "../shared/index.js";
import type { AppEnv } from "../types.js";

// What the fix loops of the account's enrolled repositories say of each
// pull request the inbox lists, for the group it is in (src/shared/pull-stages.ts).

const UNRESOLVED = new Set(["proposed", "rejected", "deferred", "needs_human"]);

export function loopFacts(job: Row<"mendJobs">, fixed = 0): PullLoopFacts {
  return {
    rounds: job.loop?.rounds ?? 0,
    fixed,
    running: job.state === "running" || (job.state === "queued" && !job.stop),
    failed: job.state === "failed" || job.state === "superseded",
    capped: job.outcome === "stopped",
    conflicts: (job.conflictItems ?? []).some((c) => UNRESOLVED.has(c.outcome)),
  };
}

/** Reads the loops in one query per platform; answers each listed pull's, null without one. */
export async function pullLoops(
  data: AppEnv["Variables"]["data"],
  listed: readonly { platform: CodePlatform; pulls: readonly PlatformPull[] }[],
): Promise<(platform: CodePlatform, pull: PlatformPull) => PullLoopFacts | null> {
  const key = (host: string, repo: string, number: number) =>
    `${host}:${repo.toLowerCase()}#${number}`;
  const found = new Map<string, PullLoopFacts>();
  for (const { platform, pulls } of listed) {
    const open = pulls.filter((p) => p.state === "open");
    if (open.length === 0) continue;
    const repos = await data.pullIndex.repos(platform.kind, platform.host);
    const byName = new Map(repos.map((r) => [r.fullName.toLowerCase(), r]));
    const nameOf = new Map(repos.map((r) => [r.id, r.fullName]));
    const wanted = open.flatMap((p) => {
      const repo = byName.get(p.repo.toLowerCase());
      return repo ? [{ reviewRepoId: repo.id, number: p.number }] : [];
    });
    if (wanted.length === 0) continue;
    const jobs = await data.mends.ofPulls(wanted);
    const fixed = await data.mends.fixedOf(jobs.map((j) => j.id));
    for (const job of jobs) {
      const name = nameOf.get(job.reviewRepoId);
      if (name) {
        found.set(key(platform.host, name, job.number), loopFacts(job, fixed.get(job.id) ?? 0));
      }
    }
  }
  return (platform, pull) => found.get(key(platform.host, pull.repo, pull.number)) ?? null;
}
