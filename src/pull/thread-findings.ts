import type { CodePlatform } from "../platforms/platform.js";
import { identityOf } from "../platforms/platform.js";
import type { ThreadAction } from "../platforms/threads.js";

/** The account's findings on the pull request that the action's comments were ocra's comments of. */
export const findingsOn = (
  platform: CodePlatform,
  ref: { repo: string; number: number },
  action: Pick<ThreadAction, "findings">,
) => {
  const identity = identityOf(platform, ref.repo);
  return {
    identity: identity ?? "",
    number: ref.number,
    fingerprints: identity ? action.findings : [],
  };
};
