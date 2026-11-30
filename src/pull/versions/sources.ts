import type { Context } from "hono";
import type { CodePlatform } from "../../platforms/platform.js";
import type { AppEnv } from "../../types.js";

/** The heads the account's enrolled repository kept for the pull request; none when it is not enrolled. */
async function keptOf(c: Context<AppEnv>, platform: CodePlatform, repo: string, number: number) {
  const enrolled = await c.var.data.findOne("reviewRepos", {
    platform: platform.kind,
    host: platform.host,
    fullName: repo,
  });
  return enrolled ? c.var.data.pullVersions.of(enrolled.id, number) : [];
}

/** The heads ocra kept and the platform lists for the pull request, to number at its head. */
export async function versionSources(
  c: Context<AppEnv>,
  platform: CodePlatform,
  token: string,
  repo: string,
  number: number,
) {
  const [listed, kept] = await Promise.all([
    platform.versions.list(token, repo, number),
    keptOf(c, platform, repo, number),
  ]);
  return { kept, listed };
}
