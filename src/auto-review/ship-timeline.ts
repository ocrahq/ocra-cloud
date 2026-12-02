import type { MergeIntent } from "../db/merge-intents.js";
import type { Row, Scoped } from "../db/scoped.js";
import type { ShipStepView } from "../shared/index.js";

// What ocra did on one pull request, as Ship mode's box on its page shows
// it: each review of a head, each round of its fix loop, a merge armed as
// a person and the merge, oldest first, read from what each of them keeps.

/** Reviews of the pull request the timeline shows at most, the newest. */
const MAX_REVIEWS = 20;

const iso = (d: Date) => d.toISOString();

function reviewSteps(reviews: readonly Row<"reviews">[]): ShipStepView[] {
  return reviews.map((r) => ({
    kind: "reviewed",
    at: iso(r.createdAt),
    head: r.prHeadSha ?? "",
    critical: r.critical,
    warning: r.warning,
  }));
}

/** A round's findings end together: one step per end, with the commit of what it fixed. */
function roundSteps(items: readonly Row<"mendItems">[]): ShipStepView[] {
  const rounds = new Map<
    number,
    { at: Date; commit: string | null; fixed: number; left: number }
  >();
  for (const item of items) {
    if (!item.finishedAt || !item.outcome || item.outcome === "deferred") continue;
    const key = item.finishedAt.getTime();
    const round = rounds.get(key) ?? { at: item.finishedAt, commit: null, fixed: 0, left: 0 };
    if (item.outcome === "fixed") {
      round.fixed++;
      round.commit ??= item.commitSha;
    } else round.left++;
    rounds.set(key, round);
  }
  return [...rounds.values()].map(({ at, ...round }) => ({ kind: "fixed", at: iso(at), ...round }));
}

function mergeSteps(
  intent: MergeIntent | undefined,
  closed: Row<"closedPulls"> | undefined,
): ShipStepView[] {
  const steps: ShipStepView[] = [];
  if (intent) steps.push({ kind: "merge_armed", at: iso(intent.createdAt), by: intent.armedBy });
  if (closed?.merged) {
    const by = intent?.state === "merged" ? intent.armedBy : null;
    steps.push({ kind: "merged", at: iso(closed.closedAt), by });
  }
  return steps;
}

/** The pull request's steps, oldest first; `identity` names its repository as reviews do. */
export async function shipTimeline(
  data: Scoped,
  repo: Row<"reviewRepos">,
  number: number,
  identity: string,
): Promise<ShipStepView[]> {
  const [reviews, loop, intent, closed] = await Promise.all([
    data.listNewest("reviews", MAX_REVIEWS, { prRepository: identity, prNumber: number }),
    data.mends.forPull(repo.id, number),
    data.mergeIntents.of(
      { platform: repo.platform, host: repo.host, fullName: repo.fullName },
      number,
    ),
    data.findOne("closedPulls", { reviewRepoId: repo.id, number }),
  ]);
  return [...reviewSteps(reviews), ...roundSteps(loop?.items ?? []), ...mergeSteps(intent, closed)]
    .map((step, i) => ({ step, i }))
    .sort((a, b) => a.step.at.localeCompare(b.step.at) || a.i - b.i)
    .map(({ step }) => step);
}
