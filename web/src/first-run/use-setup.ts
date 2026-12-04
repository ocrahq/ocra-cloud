import type { AutoReviewRepoView, CodePlatformKind } from "../../../src/shared/index.js";
import { loadKeys } from "../account-keys.js";
import type { Reviews, Session } from "../api.js";
import { useRead } from "../cache.js";
import { pullPath } from "../pull/path.js";
import { useLoad, useReloadOnReturn } from "../ui.js";
import { currentStep, type SetupFacts, type SetupStep, setupSteps } from "./steps.js";

type Listed = { platforms: SetupFacts["platforms"] };
type Enrolled = { repos: Pick<AutoReviewRepoView, "platform" | "fullName">[] };
type Pulls = {
  platforms: { platform: CodePlatformKind; pulls: { repo: string; number: number }[] }[];
};

export type Setup = {
  steps: SetupStep[];
  /** The step to do now; undefined once the account is set up. */
  now: SetupStep | undefined;
  /** Call as the user leaves for a step done on the platform: coming back reads the platforms again. */
  leaving: () => void;
};

/** A pull request the server may review now: an open one in a repository under review. */
function reviewable(enrolled: Enrolled | undefined, pulls: Pulls | undefined): string | null {
  for (const p of pulls?.platforms ?? []) {
    const pull = p.pulls.find((x) =>
      enrolled?.repos.some((r) => r.platform === p.platform && r.fullName === x.repo),
    );
    if (pull) return pullPath(p.platform, pull.repo, pull.number);
  }
  return null;
}

/** Where a new account's setup stands, from what the console already reads; undefined until it is read. */
export function useSetup(hosted: boolean): Setup | undefined {
  const platforms = useRead<Listed>("/platforms/repos");
  const leaving = useReloadOnReturn(platforms.reload);
  // A server that does not review answers not_found: nothing is enrolled there.
  const enrolled = useRead<Enrolled>("/auto-review/repos");
  const pulls = useRead<Pulls>("/platforms/pulls").data;
  const sessions = useRead<{ sessions: Session[] }>("/sessions").data;
  const reviews = useRead<Reviews>("/reviews?days=90").data;
  const { data: keys } = useLoad(loadKeys);
  if (
    !platforms.data ||
    (hosted && !enrolled.data && !enrolled.error) ||
    !sessions ||
    !reviews ||
    !keys
  )
    return undefined;
  const steps = setupSteps({
    hosted,
    platforms: platforms.data.platforms,
    keys: keys.keys.length,
    enrolled: enrolled.data?.repos.length ?? 0,
    pull: reviewable(enrolled.data, pulls),
    cliSignedIn: sessions.sessions.some((s) => s.kind === "cli"),
    reviews: reviews.summary.reviews,
  });
  return { steps, now: currentStep(steps), leaving };
}
