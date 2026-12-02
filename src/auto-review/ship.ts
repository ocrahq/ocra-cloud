import type { MendLevel } from "@open-cr-agent/cloud-contract";
import type { Db } from "../db/client.js";
import { type Row, type Scoped, scoped } from "../db/scoped.js";
import { ownUser } from "../notify/pull-events.js";
import type { BotTokens } from "../platforms/bot.js";
import type { CodePlatform } from "../platforms/platform.js";
import {
  type ShipLevel,
  type ShipPullView,
  type ShipRepoView,
  shipOptedOut,
} from "../shared/index.js";
import { shipTimeline } from "./ship-timeline.js";

// What the fix loop may do on one pull request: Classic reads the
// repository's own Fixes settings; Ship mode reads its Ship level, the
// account's choice for its own pull requests, the repository's people
// lists and the pull request's opt-out. Every gate of the loop (a person's
// ask, a failed check, a review, a round) asks this, so switching modes
// changes what the loop does without touching either mode's settings.

export type FixPolicy = {
  /** Whether it is Ship mode's, rather than Classic's. */
  ship: boolean;
  /** Whether the bot commits fixes, or only proposes them. */
  mend: MendLevel;
  /** Whether a failed check starts a round unasked. */
  checks: boolean;
  /** Whether a round merges the base branch to resolve conflicts. */
  conflicts: boolean;
  /** Whether a review's critical and warning findings start a round unasked. */
  findings: boolean;
  /** Whether drafts are reviewed and fixed like the rest. */
  drafts: boolean;
};

const OFF = { checks: false, conflicts: false, findings: false, drafts: false };

const REVIEW: FixPolicy = { ship: true, mend: "propose", ...OFF };
const ASKED: FixPolicy = { ship: true, mend: "commit", ...OFF };

type PolicyRepo = Pick<
  Row<"reviewRepos">,
  | "mend"
  | "mendChecks"
  | "mendConflicts"
  | "shipLevel"
  | "shipChecks"
  | "shipConflicts"
  | "shipDrafts"
  | "shipRunsFor"
  | "shipExcluded"
>;

function repoPolicy(repo: PolicyRepo): FixPolicy {
  if (repo.shipLevel === "review") return REVIEW;
  if (repo.shipLevel === "asked") return ASKED;
  return {
    ship: true,
    mend: "commit",
    findings: true,
    checks: repo.shipChecks,
    conflicts: repo.shipConflicts,
    drafts: repo.shipDrafts,
  };
}

/** Who opened the pull request: the platform's id where it said, and the login. */
export type PullAuthor = { id: string | null; login: string | null };

const classicPolicy = (repo: PolicyRepo): FixPolicy => {
  const commits = repo.mend === "commit";
  return {
    ship: false,
    mend: repo.mend,
    checks: commits && repo.mendChecks,
    conflicts: commits && repo.mendConflicts,
    findings: false,
    drafts: false,
  };
};

const sameLogin = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function isOwn(author: PullAuthor | null, own: PullAuthor | null): boolean {
  if (!author || !own) return false;
  if (author.id && own.id) return author.id === own.id;
  return !!author.login && !!own.login && sameLogin(author.login, own.login);
}

/** Whether the repository's lists leave the author's pull requests to Ship. */
function runsFor(repo: PolicyRepo, author: PullAuthor | null): boolean {
  const login = author?.login;
  if (login && repo.shipExcluded?.some((l) => sameLogin(l, login))) return false;
  if (!repo.shipRunsFor) return true;
  return !!login && repo.shipRunsFor.some((l) => sameLogin(l, login));
}

/** The account's choice on its own pull requests; a repository at Review only stays there. */
function ownPolicy(settings: Row<"shipSettings">, repo: PolicyRepo): FixPolicy {
  if (repo.shipLevel === "review" || settings.mine === "off") return REVIEW;
  switch (settings.mine) {
    case "repository":
      return repoPolicy(repo);
    case "asked":
      return ASKED;
    case "ship":
      return {
        ship: true,
        mend: "commit",
        findings: true,
        checks: true,
        conflicts: true,
        drafts: false,
      };
    case "custom":
      return {
        ship: true,
        mend: "commit",
        findings: settings.fixFindings,
        checks: settings.fixChecks,
        conflicts: settings.fixChecks,
        drafts: settings.fixDrafts,
      };
  }
}

/** How the account and the repository's lists stand to one pull request. */
function standing(repo: PolicyRepo, pull: { author: PullAuthor | null; own: PullAuthor | null }) {
  const own = isOwn(pull.author, pull.own);
  const login = pull.author?.login;
  const excluded = !own && !!login && !!repo.shipExcluded?.some((l) => sameLogin(l, login));
  return { own, excluded, people: own || runsFor(repo, pull.author) };
}

/**
 * The loop's policy on one pull request. Outside Ship mode, Classic's.
 * In it, the account's own choice on its own pull requests, else the
 * repository's level; a pull request its lists leave out, or whose
 * description opts out, is fixed only when a person asks.
 */
export function shipPolicy(
  settings: Row<"shipSettings"> | undefined,
  repo: PolicyRepo,
  pull: { author: PullAuthor | null; own: PullAuthor | null; optedOut: boolean },
): FixPolicy {
  if (settings?.mode !== "ship") return classicPolicy(repo);
  const { own, people } = standing(repo, pull);
  const policy = own ? ownPolicy(settings, repo) : repoPolicy(repo);
  return pull.optedOut || !people ? { ...policy, ...OFF } : policy;
}

const levelOf = (policy: FixPolicy): ShipLevel =>
  policy.mend !== "commit" ? "review" : policy.findings ? "ship" : "asked";

/** The author as its webhooks recorded it. */
const authorOf = (data: Scoped, repo: Row<"reviewRepos">, number: number) =>
  data
    .findOne("pullFlows", { reviewRepoId: repo.id, number })
    .then((f) => (f ? { id: f.authorId, login: f.author } : null));

/**
 * Reads what shipPolicy needs of the pull request: the account's settings,
 * the author as its webhooks recorded it unless given, and the account's
 * own user only when its own pull requests are told apart.
 */
export async function fixPolicy(
  db: Db,
  data: Scoped,
  repo: Row<"reviewRepos">,
  number: number,
  known: { author?: PullAuthor | null; optedOut?: boolean } = {},
): Promise<FixPolicy> {
  const settings = await data.findOne("shipSettings", {});
  if (settings?.mode !== "ship") return classicPolicy(repo);
  const author = known.author !== undefined ? known.author : await authorOf(data, repo, number);
  const own = settings.mine === "repository" || !author ? null : await ownUser(db, data, repo);
  return shipPolicy(settings, repo, { author, own, optedOut: known.optedOut ?? false });
}

/**
 * How Ship stands on one pull request, as its page shows it: null in
 * Classic. A description that opts out is the page's to read. `identity`
 * names its repository as its reviews do.
 */
export async function shipPull(
  db: Db,
  data: Scoped,
  repo: Row<"reviewRepos">,
  number: number,
  identity: string,
): Promise<ShipPullView | null> {
  const settings = await data.findOne("shipSettings", {});
  if (settings?.mode !== "ship") return null;
  const author = await authorOf(data, repo, number);
  const own = settings.mine === "repository" || !author ? null : await ownUser(db, data, repo);
  const pull = { author, own };
  const { own: mine, excluded, people } = standing(repo, pull);
  return {
    level: levelOf(shipPolicy(settings, repo, { ...pull, optedOut: false })),
    from: mine ? "yours" : "repository",
    held: people ? null : excluded ? "excluded" : "not_listed",
    rounds: repo.shipRounds,
    timeline: await shipTimeline(data, repo, number, identity),
  };
}

/** The repository as a gate of the loop reads it, under the policy. */
export const underPolicy = <R extends Row<"reviewRepos">>(repo: R, policy: FixPolicy): R => ({
  ...repo,
  mend: policy.mend,
  mendChecks: policy.checks,
  mendConflicts: policy.conflicts,
});

/** What reading a pull request on its platform takes. */
export type ShipReader = {
  db: Db;
  bots: BotTokens | undefined;
  platforms: readonly CodePlatform[];
};

/** Whether the pull request's description opts out of Ship; false when it cannot be read. */
export async function optsOut(
  reader: ShipReader,
  repo: Row<"reviewRepos">,
  number: number,
): Promise<boolean> {
  const platform = reader.platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
  const bot = platform && reader.bots ? await reader.bots.forRepo(repo).catch(() => null) : null;
  if (!platform || !bot) return false;
  const facts = await platform.mergeStatus.facts(bot.token, repo.fullName, number);
  return shipOptedOut(facts?.description);
}

/**
 * Whether a draft is reviewed and fixed like any pull request: Ship mode's
 * policy on it takes drafts too, and its description does not opt out.
 */
export async function shipsDraft(
  db: Db,
  repo: Row<"reviewRepos">,
  number: number,
  known: { author?: PullAuthor | null | undefined; description?: string | null | undefined },
): Promise<boolean> {
  if (shipOptedOut(known.description)) return false;
  const data = scoped(db, repo.accountId);
  const author = known.author === undefined ? {} : { author: known.author };
  return (await fixPolicy(db, data, repo, number, author)).drafts;
}

/** A repository's Ship settings, as the console shows them. */
export const shipRepoView = (r: Row<"reviewRepos">): ShipRepoView => ({
  level: r.shipLevel,
  checks: r.shipChecks,
  conflicts: r.shipConflicts,
  drafts: r.shipDrafts,
  runsFor: r.shipRunsFor,
  excluded: r.shipExcluded ?? [],
  rounds: r.shipRounds,
  merge: r.shipMerge,
  instructions: r.shipInstructions ?? null,
});

/**
 * Whether the pull request's loop has run the rounds Ship may start there
 * unasked: what a review finds and a failed check then wait for a person.
 */
export const roundsSpent = (
  repo: Pick<Row<"reviewRepos">, "shipRounds">,
  loop: { rounds: number } | null | undefined,
) => (loop?.rounds ?? 0) >= repo.shipRounds;
