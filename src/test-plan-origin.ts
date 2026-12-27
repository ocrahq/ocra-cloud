import type { Context } from "hono";
import type { PlanOrigin } from "./db/review-test-plans.js";
import { platformsOf } from "./platforms/registry.js";
import { pullOnPlatform, repoOfIdentity } from "./review-pull.js";
import type { AppEnv } from "./types.js";

export function planOrigin(
  c: Context<AppEnv>,
  { repository, number, headSha: head }: { repository: string; number: number; headSha: string },
): PlanOrigin | undefined {
  const session = c.var.session;
  if (!session.account.shareFindings) return;
  const identity = repoOfIdentity(repository);
  if (!identity) return;
  const origin = { repository, number, head };
  if (!session.hostedJob) return origin;
  const match = pullOnPlatform(platformsOf(c.env, c.req.url), { ...identity, number, head });
  if (!match) return;
  const { platform, pull } = match;
  return {
    ...origin,
    hosted: {
      jobId: session.sessionId,
      platform: platform.kind,
      host: platform.host,
      fullName: pull.repo,
    },
  };
}
