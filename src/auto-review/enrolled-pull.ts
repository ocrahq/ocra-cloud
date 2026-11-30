import type { Context } from "hono";
import type { Row } from "../db/scoped.js";
import { platformsOf } from "../platforms/registry.js";
import { pullOfReview, pullOnPlatform } from "../review-pull.js";
import type { AppEnv } from "../types.js";

/** The finding's review's pull request, and the enrolled repository it is in; undefined for any other. */
export async function enrolledPull(c: Context<AppEnv>, finding: Row<"findings">) {
  const review = await c.var.data.get("reviews", finding.reviewId);
  const reviewed = review && pullOfReview(review);
  const on = reviewed && pullOnPlatform(platformsOf(c.env, c.req.url), reviewed);
  if (!on) return undefined;
  const repo = await c.var.data.findOne("reviewRepos", {
    platform: on.platform.kind,
    host: on.platform.host,
    fullName: on.pull.repo,
  });
  return repo && { repo, number: on.pull.number, head: on.pull.head };
}
