import type { PullFilesView } from "../../../src/shared/index.js";
import { pullRepository } from "../pull/repository.js";
import { TestPlan } from "./test-plan.js";
import { useImpact } from "./use-impact.js";

export function PullTests({
  pull,
}: {
  pull: Pick<PullFilesView, "platform" | "repo" | "url" | "number" | "head" | "base" | "truncated">;
}) {
  const { url, platform, number, head, base, repo } = pull;
  const ref = pullRepository(url);
  const impact = useImpact(
    ref?.platform === platform && ref.number === number ? ref : null,
    !pull.truncated,
    `${base}/${head}`,
  );
  if (
    impact.state !== "ready" ||
    !impact.fresh ||
    impact.repo.platform !== platform ||
    impact.repo.fullName.toLowerCase() !== repo.toLowerCase()
  )
    return null;
  return <TestPlan key={number} view={impact.view} repo={impact.repo} head={head} base={base} />;
}
