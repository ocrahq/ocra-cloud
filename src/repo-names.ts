import type { Scoped } from "./db/scoped.js";
import { repoOfIdentity } from "./review-pull.js";

/** How many repositories an account may name. */
export const MAX_NAMED = 500;

/** Where pull request reviews say each repository is, by hash. */
export async function pulledAt(data: Scoped): Promise<Map<string, { host: string; repo: string }>> {
  const pulled = await data.pulledRepos();
  return new Map(
    pulled.flatMap((p) => {
      const at = p.prRepository ? repoOfIdentity(p.prRepository) : null;
      return at ? [[p.repoHash, at] as const] : [];
    }),
  );
}

/** Each repository's name by hash: the one the account gave, else the path its pull request reviews named. */
export async function repoNames(data: Scoped): Promise<Map<string, string>> {
  const [named, pulled] = await Promise.all([
    data.find("repositories", {}, MAX_NAMED),
    pulledAt(data),
  ]);
  const names = new Map([...pulled].map(([hash, at]) => [hash, at.repo]));
  for (const r of named) names.set(r.repoHash, r.name);
  return names;
}
