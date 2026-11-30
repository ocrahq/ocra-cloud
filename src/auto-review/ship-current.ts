import { z } from "zod";
import { audit } from "../audit.js";
import type { Row, Scoped } from "../db/scoped.js";
import { readinessItems, worstOf } from "../merge-readiness/items.js";
import { premergeOf } from "../merge-readiness/premerge.js";
import { githubSignal } from "../merge-when-ready/hooks.js";
import type { ReadinessFacts } from "../platforms/readiness.js";
import { shipOptedOut } from "../shared/index.js";
import { pullIsOpen } from "./mend-checks.js";
import { fixPolicy, type ShipReader } from "./ship.js";

// Ship mode keeps a pull request's branch current only where nothing else
// holds its merge back: when its base moved on and the platform waits for
// the branch to have the new commits, with its checks passed, its reviews
// given and no conflict, the bot merges the base in (GitHub's update
// branch: one merge commit, never a rebase or a force-push). A branch that
// is behind while anything else is still open is left alone, so a push to
// the base does not rerun every pull request's checks and review.

/** What a delivery says may have left pull requests waiting only on their base. */
export type CurrentSignal = { number: number } | { head: string } | { base: string };

/** Pull requests one push to a base branch looks at, at most. */
export const MAX_CURRENT_PER_PUSH = 20;

const githubPush = z.object({
  ref: z.string().startsWith("refs/heads/"),
  deleted: z.boolean().optional(),
  repository: z.object({ id: z.number() }),
});

const githubSuccess = z.object({ state: z.literal("success") });

/** Every part of a GitHub delivery that githubCurrent reads beyond githubSignal's. */
export const GITHUB_CURRENT_FIELDS = [githubPush];

/** A GitHub App delivery's signal and its repository; null for one that cannot leave a branch only behind. */
export function githubCurrent(
  event: string | undefined,
  body: unknown,
): { repoId: string; signal: CurrentSignal } | null {
  if (event === "push") {
    const p = githubPush.safeParse(body);
    if (!p.success || p.data.deleted) return null;
    const base = p.data.ref.slice("refs/heads/".length);
    return { repoId: String(p.data.repository.id), signal: { base } };
  }
  // A suite finishes once for all of its runs; a failed status holds the merge itself.
  if (event === "check_run") return null;
  if (event === "status" && !githubSuccess.safeParse(body).success) return null;
  const said = githubSignal(event, body);
  if (!said) return null;
  const s = said.signal;
  // A new head waits for its own checks; a closed pull request for nothing.
  if ("closed" in s && s.closed) return null;
  if ("newHead" in s && s.newHead) return null;
  return { repoId: said.repoId, signal: "head" in s ? { head: s.head } : { number: s.number } };
}

/** Whether the account runs Ship mode, the only mode that keeps branches current. */
export async function shipsCurrent(data: Scoped): Promise<boolean> {
  return (await data.findOne("shipSettings", {}))?.mode === "ship";
}

/** Whether the platform holds the merge back for nothing but the base's new commits. */
export function onlyBehind(facts: ReadinessFacts, ready: ReturnType<typeof worstOf>): boolean {
  return (
    facts.state === "open" && facts.behind === true && facts.conflicts === false && ready === "met"
  );
}

/**
 * Brings one pull request's branch up to date when that is all its merge
 * waits for, and the pull request's policy keeps branches current; whether
 * the platform took the update. Nothing for a paused pull request, a loop
 * a person stopped, or a description that opts out.
 */
export async function keepCurrent(
  reader: ShipReader,
  data: Scoped,
  repo: Row<"reviewRepos">,
  number: number,
): Promise<boolean> {
  if (repo.paused) return false;
  if (await data.findOne("pausedPulls", { reviewRepoId: repo.id, number })) return false;
  if (!(await pullIsOpen(data, repo.id, number))) return false;
  const policy = await fixPolicy(reader.db, data, repo, number);
  if (!policy.ship || !policy.conflicts) return false;
  const loop = (await data.mends.forPull(repo.id, number))?.job;
  if (loop && (loop.stop || loop.error === "stopped" || loop.outcome === "stopped")) return false;
  const platform = reader.platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
  const bot = platform && reader.bots ? await reader.bots.forRepo(repo).catch(() => null) : null;
  if (!platform || !bot) return false;
  const facts = await platform.readiness.read(bot.token, repo.fullName, number);
  if (facts?.behind !== true || facts.conflicts !== false) return false;
  const about = facts.facts ?? (await platform.mergeStatus.facts(bot.token, repo.fullName, number));
  if (!about || shipOptedOut(about.description)) return false;
  const premerge = await premergeOf(data, platform, bot.token, repo, number, facts.facts);
  const { items } = readinessItems(facts, platform.kind, premerge);
  if (!onlyBehind(facts, worstOf(items.map((i) => i.state)))) return false;
  const sent = await platform.edits.updateBranch(bot.token, repo.fullName, number, facts.head);
  if (sent !== "updating") return false;
  await audit(data, "pull.ship_branch_updated", {
    pull: `${repo.fullName}#${number}`,
    head: facts.head,
  });
  return true;
}

/** The open pull requests the signal is of: the one it names, those at its head, or those on its base. */
async function pullsOf(data: Scoped, repo: Row<"reviewRepos">, signal: CurrentSignal) {
  if ("number" in signal) return [signal.number];
  const where =
    "head" in signal
      ? { reviewRepoId: repo.id, state: "open" as const, head: signal.head }
      : { reviewRepoId: repo.id, state: "open" as const, baseBranch: signal.base };
  const open = await data.find("pullIndex", where, MAX_CURRENT_PER_PUSH);
  return open.map((p) => p.number);
}

/** Keeps current each pull request the signal may have left waiting only on its base; how many. */
export async function keepCurrentOn(
  reader: ShipReader,
  data: Scoped,
  repo: Row<"reviewRepos">,
  signal: CurrentSignal,
): Promise<number> {
  if (!(await shipsCurrent(data))) return 0;
  let updated = 0;
  for (const number of await pullsOf(data, repo, signal)) {
    if (await keepCurrent(reader, data, repo, number)) updated++;
  }
  return updated;
}
