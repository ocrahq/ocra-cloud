import type { Context } from "hono";
import type { ReviewRepo } from "../db/review-jobs.js";
import { defer } from "../defer.js";
import { errorName, logError } from "../log.js";
import { platformsOf } from "../platforms/registry.js";
import type { AppEnv } from "../types.js";

// A pull request that opens without a review says why, once, on the pull
// request: a draft waits until it is ready, and a rule of the account can
// skip it. A push to it later stays quiet.

export type ReviewSkip = "draft" | "rule";

const AGAIN = "Comment `@ocra-cloud review` on a line of its own to review it now.";

export function skipText(skip: ReviewSkip, console: string): string {
  switch (skip) {
    case "draft":
      return `ocra reviews this pull request when it is marked ready for review. ${AGAIN}`;
    case "rule":
      return `ocra skipped the review of this pull request: an automation rule of this account says to. The rules are under [Automations](${console}/automations). ${AGAIN}`;
  }
}

/** Comments on the pull request after the answer; never throws. */
export function commentSkip(
  c: Context<AppEnv>,
  repo: ReviewRepo,
  fullName: string,
  number: number,
  skip: ReviewSkip,
): void {
  const note = async () => {
    try {
      const platform = platformsOf(c.env, c.req.url).find(
        (p) => p.kind === repo.platform && p.host === repo.host,
      );
      const bot = platform && (await c.var.bots?.forRepo(repo).catch(() => null));
      if (!platform || !bot) return;
      const console = new URL(c.req.url).origin;
      await platform.actions.comment(bot.token, fullName, number, skipText(skip, console));
    } catch (e) {
      logError("review_skip_comment_failed", { skip, error: errorName(e) });
    }
  };
  defer(c, note());
}
