import type { PullFilesView } from "../../../src/shared/index.js";
import { pullRepository } from "../pull/repository.js";
import { SavedTests } from "./saved-tests.js";
import { TestPlan } from "./test-plan.js";
import { useImpact } from "./use-impact.js";

export function PullTests({
  pull,
  graphs = true,
}: {
  graphs?: boolean;
  pull: Pick<PullFilesView, "platform" | "repo" | "url" | "number" | "head" | "base" | "truncated">;
}) {
  const { url, platform, number, head, base, repo } = pull;
  const ref = pullRepository(url);
  const impact = useImpact(
    ref?.platform === platform && ref.number === number ? ref : null,
    graphs && !pull.truncated,
    `${base}/${head}`,
  );
  if (
    !ref ||
    ref.platform !== platform ||
    ref.number !== number ||
    !ref.repository.toLowerCase().endsWith(`/${repo.toLowerCase()}`) ||
    pull.truncated ||
    !head ||
    !base
  )
    return null;
  const q = new URLSearchParams({
    repository: ref.repository.toLowerCase(),
    number: String(number),
    head,
    base,
  });
  return (
    <SavedTests
      pullUrl={url}
      key={q.toString()}
      path={`/reviews/tests/pull/current?${q}`}
      head={head}
      base={base}
    >
      {impact.state === "ready" &&
        impact.fresh &&
        impact.repo.platform === platform &&
        impact.repo.fullName.toLowerCase() === repo.toLowerCase() && (
          <TestPlan key={number} view={impact.view} repo={impact.repo} head={head} base={base} />
        )}
    </SavedTests>
  );
}
