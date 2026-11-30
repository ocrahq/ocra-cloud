import type { Context } from "hono";
import { apiError } from "../http.js";
import type { CodePlatform } from "../platforms/platform.js";
import type { MergeMethod, PullActionOutcome } from "../shared/index.js";
import type { AppEnv } from "../types.js";

/** What the repository allows, its default first; the platform's own list where its settings are unreadable. */
export async function mergeMethodsOf(
  platform: CodePlatform,
  token: string,
  repo: string,
): Promise<readonly MergeMethod[]> {
  return (await platform.actions.allowedMergeMethods(token, repo)) ?? platform.actions.mergeMethods;
}

/** The refusal of a method the repository does not allow, before anything is sent. */
export const methodNotAllowed = (c: Context<AppEnv>) =>
  apiError(c, "invalid_body", {
    issues: [{ path: ["method"], message: "not a merge method this repository allows" }],
  });

/** One merge as the user, of the head they saw; a method not in `allowed` is refused unsent. */
export async function mergeOne(
  platform: CodePlatform,
  token: string,
  pull: { repo: string; number: number; method: MergeMethod; head: string },
  allowed: readonly MergeMethod[],
): Promise<PullActionOutcome | null> {
  if (!allowed.includes(pull.method)) return "refused";
  const { method, head } = pull;
  return platform.actions.merge(token, pull.repo, pull.number, { method, head });
}
