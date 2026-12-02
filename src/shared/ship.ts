// Ship mode (beta): ocra takes a pull request to ready to merge, fixing its
// critical and warning findings, its failed checks and its conflicts as it
// goes, and stops there. It never approves and merges only where a person
// armed Merge when ready. Classic stays the account's mode until it switches;
// switching back keeps the setup and pauses what Ship does on its own.

/** What the console shows and the fix loop follows: Classic's settings, or Ship's. */
export const SHIP_MODES = ["classic", "ship"] as const;
export type ShipMode = (typeof SHIP_MODES)[number];

/**
 * How far ocra goes on a repository's pull requests in Ship mode: `review`
 * reviews only; `asked` fixes when a person asks (`@ocra-cloud fix`, the console);
 * `ship` also fixes, unasked, what a review finds and, as the repository
 * says, failed checks, conflicts and drafts.
 */
export const SHIP_LEVELS = ["review", "asked", "ship"] as const;
export type ShipLevel = (typeof SHIP_LEVELS)[number];

/** A repository's level until the account picks one. */
export const DEFAULT_SHIP_LEVEL: ShipLevel = "asked";

/**
 * What ocra does on the account's own pull requests in Ship mode: what
 * their repository says, one of its levels, the account's own choice of
 * what is fixed unasked, or nothing at all.
 */
export const SHIP_MINE = ["repository", "asked", "ship", "custom", "off"] as const;
export type ShipMine = (typeof SHIP_MINE)[number];

/** Severities a Ship round fixes without being asked. */
export const SHIP_SEVERITIES = ["critical", "warning"] as const;

/** A pull request whose description holds this is fixed only when a person asks. */
export const SHIP_OPT_OUT = "<!-- ocra-ship: off -->";

/** Fix rounds Ship starts unasked on one pull request at most, as the engine's loop runs at most. */
export const MAX_SHIP_ROUNDS = 6;

/** Logins a repository's people lists hold at most. */
export const MAX_SHIP_PEOPLE = 50;

/** What a Custom choice fixes unasked on the account's own pull requests. */
export type ShipCustom = {
  /** Critical and warning findings of a review. */
  findings: boolean;
  /** Failed checks and conflicts with the base branch. */
  checks: boolean;
  /** Drafts too. */
  drafts: boolean;
};

export type ShipSettingsView = {
  mode: ShipMode;
  /** Whether the account finished Ship's setup once; the ocra eyes switch straight away after. */
  setUp: boolean;
  /** The level a repository enrolled from now on starts at. */
  newRepos: ShipLevel;
  mine: ShipMine;
  custom: ShipCustom;
  /** The user lets Ship merge their own pull requests as them, where a repository's Ship merges. */
  mergeMine: boolean;
};

/** A repository's Ship settings, as the console shows and changes them. */
export type ShipRepoView = {
  level: ShipLevel;
  /** At the Ship level: whether failed checks are fixed unasked. */
  checks: boolean;
  /**
   * At the Ship level: whether conflicts with the base branch are resolved
   * unasked, and a branch brought up to date when that is all its merge waits for.
   */
  conflicts: boolean;
  /** At the Ship level: whether drafts are reviewed and fixed too. */
  drafts: boolean;
  /** Logins whose pull requests Ship acts on unasked; null for everyone's. */
  runsFor: string[] | null;
  /** Logins whose pull requests Ship fixes only when asked. */
  excluded: string[];
  /** Fix rounds Ship starts unasked on one pull request, 1 to MAX_SHIP_ROUNDS. */
  rounds: number;
  /**
   * At the Ship level: whether a pull request Ship is done with is set to
   * merge when ready, as its author and only where they let it (`mergeMine`).
   */
  merge: boolean;
  /** What the maintainers tell every fix ocra makes here; null for none. */
  instructions: string | null;
};

/**
 * The longest fix instructions, as the web counts them: the contract's
 * MAX_FIX_INSTRUCTIONS, whose value the web may not import
 * (test-node/ship-instructions.test.ts keeps them equal).
 */
export const MAX_SHIP_INSTRUCTIONS = 4_000;

/** The enrolled repositories whose Ship settings the signed-in user may change: those they administer. */
export type ShipAdminView = { repos: Record<string, boolean> };

/**
 * How Ship stands on one pull request in Ship mode: the level it acts at,
 * whether that is the repository's or the account's own choice on its own
 * pull requests, and why it fixes only when asked where a list holds it back.
 */
export type ShipPullView = {
  level: ShipLevel;
  from: "repository" | "yours";
  /** `excluded`: its author is on the repository's Excluded list; `not_listed`: not on its Runs for list. */
  held: "excluded" | "not_listed" | null;
  /** Fix rounds Ship starts here unasked, as its repository says. */
  rounds: number;
  /** What ocra did on it, oldest first. */
  timeline: ShipStepView[];
};

/**
 * One step of ocra's work on a pull request: a review of a head and the
 * critical findings and warnings it found, a fix round and how many of
 * the findings it was given it fixed, a merge armed as a person, the merge.
 */
export type ShipStepView =
  | { kind: "reviewed"; at: string; head: string; critical: number; warning: number }
  | { kind: "fixed"; at: string; commit: string | null; fixed: number; left: number }
  | { kind: "merge_armed"; at: string; by: string }
  /** `by`: whom ocra merged it as; null when someone merged it on the platform. */
  | { kind: "merged"; at: string; by: string | null };

/** Whether a description asks Ship to leave the pull request to people. */
export const shipOptedOut = (description: string | null | undefined) =>
  !!description?.includes(SHIP_OPT_OUT);
