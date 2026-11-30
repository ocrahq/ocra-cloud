import { DEFAULT_SCOPE, type OpenPull } from "./db/review-targets.js";
import type { Row, Scoped } from "./db/scoped.js";
import { NEAR_TARGET, type ReviewTargetKind, type ReviewTargets } from "./shared/index.js";
import { DAY, HOUR } from "./time.js";

/** Enrolled repositories, and so target rows, an account has at most (and the default). */
export const MAX_TARGET_ROWS = 101;

/** Open pull requests one reading takes. */
const CAP = 2_000;

export const NO_TARGETS: ReviewTargets = { firstReviewHours: null, mergeDays: null };

export const targetsOf = (row: Row<"reviewTargets">): ReviewTargets => ({
  firstReviewHours: row.firstReviewHours,
  mergeDays: row.mergeDays,
});

/** A pull request near or past one of its targets, before its waiting reviewers are read. */
export type AtRisk = {
  pull: OpenPull;
  target: ReviewTargetKind;
  state: "past" | "near";
  since: number;
  due: number;
  /** When it came near its target. */
  nearAt: number;
};

/** Each repository's targets: its own, or the default. */
async function targetsByRepo(data: Scoped) {
  const rows = await data.find("reviewTargets", {}, MAX_TARGET_ROWS);
  const fallback = rows.find((r) => r.scope === DEFAULT_SCOPE);
  const own = new Map(
    rows.filter((r) => r.reviewRepoId !== null).map((r) => [r.reviewRepoId, targetsOf(r)]),
  );
  const set = rows.some((r) => r.firstReviewHours !== null || r.mergeDays !== null);
  return {
    set,
    of: (reviewRepoId: string) =>
      own.get(reviewRepoId) ?? (fallback ? targetsOf(fallback) : NO_TARGETS),
  };
}

function atRisk(
  pull: OpenPull,
  target: ReviewTargetKind,
  since: number,
  span: number,
  now: number,
): AtRisk | null {
  const due = since + span;
  const nearAt = since + span * NEAR_TARGET;
  if (now < nearAt) return null;
  return { pull, target, state: now >= due ? "past" : "near", since, due, nearAt };
}

/** The pulls near or past a target: past first, then the earliest due. */
function pullsAtRisk(
  pulls: readonly OpenPull[],
  of: (reviewRepoId: string) => ReviewTargets,
  now: number,
): AtRisk[] {
  const found: AtRisk[] = [];
  for (const p of pulls) {
    const t = of(p.reviewRepoId);
    if (t.firstReviewHours !== null && p.firstReviewAt === null) {
      const since = p.reopenedAt ?? p.readyAt;
      const hit = atRisk(p, "first_review", since, t.firstReviewHours * HOUR, now);
      if (hit) found.push(hit);
    }
    if (t.mergeDays !== null) {
      const hit = atRisk(p, "merge", p.readyAt, t.mergeDays * DAY, now);
      if (hit) found.push(hit);
    }
  }
  return found.sort(
    (a, b) => (a.state === b.state ? 0 : a.state === "past" ? -1 : 1) || a.due - b.due,
  );
}

/** What the account's targets put at risk now, of repoIds or every enrolled repository. */
export async function readAtRisk(
  data: Scoped,
  repoIds: readonly string[] | null,
  now: number,
  retentionDays: number,
) {
  const targets = await targetsByRepo(data);
  if (!targets.set) return { set: false, found: [] as AtRisk[], capped: false };
  const since = new Date(now - retentionDays * DAY);
  const pulls = await data.reviewTargets.openPulls(since, repoIds, CAP);
  return { set: true, found: pullsAtRisk(pulls, targets.of, now), capped: pulls.length >= CAP };
}
