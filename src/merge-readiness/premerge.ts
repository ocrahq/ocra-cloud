import type { Row, Scoped } from "../db/scoped.js";
import { evaluatePull, heldBySpend, statusOf } from "../merge-checks/run.js";
import type { PullFacts } from "../platforms/merge-status.js";
import type { CodePlatform } from "../platforms/platform.js";
import type { PremergeOutcome } from "./items.js";

/**
 * The pre-merge checks' outcome on the pull request's head, from the
 * enrolled repository's own checks and stored review; `none` where the
 * repository is not enrolled or has none.
 */
export async function premergeOf(
  data: Scoped,
  platform: CodePlatform,
  token: string,
  repo: Row<"reviewRepos"> | undefined,
  number: number,
  known: PullFacts | null,
): Promise<PremergeOutcome> {
  if (!repo) return "none";
  const evaluated = await evaluatePull(data, platform, token, repo, number, known);
  if (!evaluated.report) return evaluated.reason === "unreachable" ? "unreachable" : "none";
  const held = await heldBySpend(data, evaluated.report);
  return { report: evaluated.report, title: statusOf(evaluated.report, "", held).title };
}
