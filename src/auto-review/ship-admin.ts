import type { AppBindings } from "../bindings.js";
import type { Row, Scoped } from "../db/scoped.js";
import { inBatches } from "../platforms/files.js";
import { accessToken } from "../platforms/links.js";
import type { CodePlatform } from "../platforms/platform.js";
import { platformsOf } from "../platforms/registry.js";

// Who may change a repository's Ship settings: an administrator of it on
// its platform (GitHub's admin, GitLab's Maintainer or above), as the
// platform answers the signed-in user's own token. Without a token, or
// when the platform cannot tell, the answer is no.

const AT_ONCE = 8;

type Where = { data: Scoped; env: AppBindings; url: string };

/** Each repository's id, and whether the signed-in user administers it. */
export async function administered(
  where: Where,
  repos: Row<"reviewRepos">[],
): Promise<Map<string, boolean>> {
  const platforms = platformsOf(where.env, where.url);
  const tokens = new Map<CodePlatform, Promise<string | null>>();
  const tokenOf = (p: CodePlatform) => {
    const known = tokens.get(p);
    if (known) return known;
    const token = accessToken(where.data, where.env, p);
    tokens.set(p, token);
    return token;
  };
  const answers = await inBatches(repos, AT_ONCE, async (repo) => {
    const platform = platforms.find((p) => p.kind === repo.platform && p.host === repo.host);
    const token = platform && (await tokenOf(platform));
    if (!platform || !token) return false;
    return (await platform.access.canAdmin(token, repo.fullName)) === true;
  });
  return new Map(repos.map((r, i) => [r.id, answers[i] === true]));
}

/** Whether the signed-in user administers the repository. */
export async function administers(where: Where, repo: Row<"reviewRepos">): Promise<boolean> {
  return (await administered(where, [repo])).get(repo.id) === true;
}
