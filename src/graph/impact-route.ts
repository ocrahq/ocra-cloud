import { Hono } from "hono";
import { apiError } from "../http.js";
import { platformAccess } from "../platforms/links.js";
import { platformsOf } from "../platforms/registry.js";
import { perMinute } from "../rate.js";
import { requireSession } from "../session.js";
import type { ImpactView } from "../shared/index.js";
import type { AppEnv } from "../types.js";
import { gunzip } from "./gzip.js";
import { blobIdOf, CODE_LINES, impactOf, MAX_FILE_BYTES, pullView, withCode } from "./impact.js";
import { buildView, pullNumber } from "./impact-view.js";
import type { GraphParser } from "./service.js";

/**
 * GET /:id/impact?pull=N: what pull request N of the graph repository :id
 * reaches, read from its graph on request, or kept by a remote runner's review.
 */
export function impactRoute(parse: GraphParser) {
  const route = new Hono<AppEnv>();
  route.get("/:id/impact", requireSession(["web"]), perMinute("platform"), async (c) => {
    const pull = pullNumber.safeParse(c.req.query("pull"));
    if (!pull.success) return apiError(c, "not_found");
    const repo = await c.var.data.get("graphRepos", c.req.param("id"));
    if (!repo) return apiError(c, "not_found");
    const platform = platformsOf(c.env, c.req.url).find(
      (p) => p.kind === repo.platform && p.host === repo.host,
    );
    if (!platform) return apiError(c, "not_found");
    const [{ token, linked }, stored] = await Promise.all([
      platformAccess(c.var.data, c.env, platform),
      c.var.data.graphs.newestGraph(repo.id),
    ]);
    // A remote runner keeps what a review found when this host cannot work it out.
    if (!token || !stored) {
      const kept = await c.var.data.graphs.keptImpact(repo.id, pull.data);
      if (kept) return c.body(kept, 200, { "content-type": "application/json" });
      if (!token) return apiError(c, linked ? "upstream_unreachable" : "github_user");
    }
    const [changes, builds] = await Promise.all([
      platform.changes.changes(token, repo.fullName, pull.data),
      c.var.data.graphs.latestBuilds(),
    ]);
    if (!changes) return apiError(c, "not_found");
    const latest = builds.find((b) => b.graphRepoId === repo.id);
    const graph = stored ? parse(await gunzip(stored.content)) : undefined;
    const readLines = async (path: string) => {
      const blobId = graph && blobIdOf(graph, path);
      if (!blobId) return undefined;
      const bytes = await platform.contents.blob(token, repo, blobId, MAX_FILE_BYTES);
      return bytes && new TextDecoder().decode(bytes).split("\n");
    };
    const impact = graph ? impactOf(graph, changes.files) : { symbols: [], more: 0 };
    const view = {
      pull: pullView(changes),
      graph:
        stored && graph
          ? {
              commit: stored.commit,
              current: stored.commit === changes.base,
              truncated: stored.truncated,
              files: stored.files,
            }
          : null,
      build: buildView(latest, stored?.commit),
      symbols: await withCode(impact.symbols, CODE_LINES, readLines),
      more: impact.more,
    } satisfies ImpactView;
    return c.json(view);
  });
  return route;
}
