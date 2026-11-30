import { Hono } from "hono";
import { z } from "zod";
import { apiError } from "./http.js";
import { fileView } from "./pull-file-view.js";
import { byKind, reach } from "./pull-reach.js";
import { pullRef, shaOf } from "./pull-ref.js";
import { numberVersions } from "./pull-versions/merge.js";
import { versionSources } from "./pull-versions/sources.js";
import { perMinute } from "./rate.js";
import { requireSession } from "./session.js";
import type { PullVersionCompareView, PullVersionsView } from "./shared/index.js";
import type { AppEnv } from "./types.js";

// A pull request's versions, each head it was pushed to: those its
// enrolled repository's webhooks kept (src/pull-versions/hooks.ts) with
// those the platform still lists, read live as the user; and the diff
// between any two heads, along the history when one is the other's
// ancestor, else tree to tree. Nothing read is stored.

export const pullVersions = new Hono<AppEnv>();

const listQuery = z.object(pullRef);
const compareQuery = z.object({ ...pullRef, from: shaOf, to: shaOf });

pullVersions.get("/versions", requireSession(["web"]), perMinute("platform"), async (c) => {
  const ref = listQuery.safeParse(c.req.query());
  if (!ref.success) return apiError(c, "not_found");
  const reached = await reach(c, byKind(ref.data));
  if ("refusal" in reached) return reached.refusal;
  const { platform, token } = reached;
  const { repo, number } = ref.data;
  const [pull, { kept, listed }] = await Promise.all([
    platform.changes.changes(token, repo, number, 0),
    versionSources(c, platform, token, repo, number),
  ]);
  if (!pull) return apiError(c, "not_found");
  const head = pull.head.toLowerCase();
  const { versions, complete } = numberVersions(kept, listed, head, new Date());
  return c.json({
    platform: platform.kind,
    repo,
    number,
    head,
    versions,
    complete,
  } satisfies PullVersionsView);
});

pullVersions.get("/versions/compare", requireSession(["web"]), perMinute("platform"), async (c) => {
  const ref = compareQuery.safeParse(c.req.query());
  if (!ref.success) return apiError(c, "not_found");
  const reached = await reach(c, byKind(ref.data));
  if ("refusal" in reached) return reached.refusal;
  const { platform, token } = reached;
  const { repo, number, from, to } = ref.data;
  const pull = await platform.changes.changes(token, repo, number, 0);
  if (!pull) return apiError(c, "not_found");
  const view = { platform: platform.kind, repo, number, from, to };
  if (from === to) {
    return c.json({
      ...view,
      state: "same",
      compare: null,
      lines: true,
      files: [],
      truncated: false,
    } satisfies PullVersionCompareView);
  }
  const along = await platform.since.diff(token, repo, from, to);
  const rewritten = along?.state === "rebased";
  const diff = rewritten ? await platform.versions.trees(token, repo, from, to) : along;
  const changed = diff?.state === "changes" ? diff : null;
  return c.json({
    ...view,
    state: changed ? "changes" : "unavailable",
    compare: changed ? (rewritten ? "trees" : "history") : null,
    // GitHub's trees name each file's blob, not its lines.
    lines: !(rewritten && platform.kind === "github"),
    files: (changed?.files ?? []).map((f) => fileView(f)),
    truncated: changed?.truncated ?? false,
  } satisfies PullVersionCompareView);
});
