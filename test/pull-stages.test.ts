import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "../src/db/schema.js";
import { scoped } from "../src/db/scoped.js";
import { type PullItem, type PullLoopFacts, pullStanding } from "../src/shared/index.js";
import { db, resetDb } from "./helpers.js";
import { githubFake, signInWithGithub } from "./platform-fakes.js";

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

const pull = (over: Partial<PullItem> = {}): PullItem =>
  ({
    state: "open",
    draft: false,
    roles: ["author"],
    checks: "passing",
    review: "approved",
    verdict: "not_blocking",
    repliesWaiting: 0,
    ...over,
  }) as PullItem;

const loop = (over: Partial<PullLoopFacts> = {}): PullLoopFacts => ({
  running: false,
  failed: false,
  capped: false,
  conflicts: false,
  rounds: 0,
  fixed: 0,
  ...over,
});

describe("where a pull request of the inbox stands", () => {
  it("puts one ocra is fixing there first, whatever else holds", () => {
    expect(pullStanding(pull({ checks: "failing" }), loop({ running: true }))).toEqual({
      stage: "fixing",
      reason: null,
    });
  });

  it("asks me of a review asked of me, unless it is a draft", () => {
    const asked = pull({ roles: ["reviewer"], checks: "pending", review: "required" });
    expect(pullStanding(asked, null)).toEqual({ stage: "needs_you", reason: "review_asked" });
    expect(pullStanding({ ...asked, draft: true }, null)).toEqual({
      stage: "waiting",
      reason: "draft",
    });
  });

  it("says why my own pull request waits on me, the first reason that holds", () => {
    const cases: [Partial<PullItem>, PullLoopFacts | null, string][] = [
      [{ review: "changes_requested", checks: "failing" }, null, "changes_requested"],
      [{ checks: "failing" }, loop({ failed: true }), "fix_failed"],
      [{}, loop({ capped: true }), "fix_capped"],
      [{}, loop({ conflicts: true }), "conflicts"],
      [{ repliesWaiting: 2 }, null, "replies"],
      [{ checks: "failing" }, null, "checks_failing"],
      [{ verdict: "blocking" }, null, "blocking_review"],
      [{ threads: { resolved: 1, total: 2 } }, null, "threads"],
    ];
    for (const [over, facts, reason] of cases) {
      expect(pullStanding(pull(over), facts)).toEqual({ stage: "needs_you", reason });
    }
  });

  it("is ready when nothing holds it back, with or without checks and a required review", () => {
    expect(pullStanding(pull(), null)).toEqual({ stage: "ready", reason: null });
    expect(pullStanding(pull({ threads: { resolved: 2, total: 2 } }), null).stage).toBe("ready");
    expect(pullStanding(pull({ checks: null, review: null, verdict: null }), loop())).toEqual({
      stage: "ready",
      reason: null,
    });
  });

  it("waits on others while checks run, a review is due or it is a draft", () => {
    expect(pullStanding(pull({ checks: "pending" }), null).reason).toBe("checks_pending");
    expect(pullStanding(pull({ review: "required" }), null).reason).toBe("review_required");
    expect(pullStanding(pull({ draft: true }), null).reason).toBe("draft");
    expect(pullStanding(pull({ roles: ["assignee"], checks: "failing" }), null)).toEqual({
      stage: "waiting",
      reason: null,
    });
  });

  it("keeps merged pull requests apart", () => {
    expect(pullStanding(pull({ state: "merged" }), loop({ running: true })).stage).toBe("merged");
  });
});

const node = (n: number, over: Record<string, unknown> = {}) => ({
  id: `PR_${n}`,
  number: n,
  title: `Change ${n}`,
  url: `https://github.com/octo/api/pull/${n}`,
  isDraft: false,
  state: "OPEN",
  mergedAt: null,
  createdAt: "2026-11-20T10:00:00Z",
  updatedAt: `2026-11-2${n}T10:00:00Z`,
  additions: 1,
  deletions: 1,
  reviewDecision: "APPROVED",
  author: { login: "octo" },
  repository: { nameWithOwner: "octo/api" },
  commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS" } } }] },
  ...over,
});

describe("the inbox listing", () => {
  it("says of each pull request where it stands, from its fix loop and the listing", async () => {
    githubFake({
      extra: async (req) => {
        if (req.url !== "https://api.github.com/graphql") return undefined;
        return Response.json({
          data: {
            review: { issueCount: 1, nodes: [node(1, { author: { login: "ada" } })] },
            authored: { issueCount: 2, nodes: [node(2), node(3)] },
            assigned: { issueCount: 0, nodes: [] },
            merged: { issueCount: 0, nodes: [] },
          },
        });
      },
    });
    const a = await signInWithGithub();
    const [account] = await db.select().from(schema.accounts);
    const data = scoped(db, account?.id ?? "");
    const repo = await data.insert("reviewRepos", {
      platform: "github",
      host: "github.com",
      platformRepoId: "1",
      fullName: "octo/api",
    });
    await data.insert("mendJobs", { reviewRepoId: repo, number: 3, state: "running" });
    const listed = (await (await a.send("/api/platforms/pulls")).json()) as {
      platforms: { pulls: PullItem[] }[];
    };
    const stands = Object.fromEntries(
      (listed.platforms[0]?.pulls ?? []).map((p) => [p.number, p.standing]),
    );
    expect(stands).toEqual({
      1: { stage: "needs_you", reason: "review_asked" },
      2: { stage: "ready", reason: null },
      3: { stage: "fixing", reason: null },
    });
  });
});
