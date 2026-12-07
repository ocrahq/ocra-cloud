import { beforeEach, describe, expect, it } from "vitest";
import { shipMerge } from "../src/auto-review/ship-merge.js";
import { recoverJobs } from "../src/db/job-recovery.js";
import { claimLearn } from "../src/db/learn-jobs.js";
import { claimMend } from "../src/db/mend-jobs.js";
import { scoped } from "../src/db/scoped.js";
import { advance } from "../src/merge-when-ready/advance.js";
import { saveToken } from "../src/platforms/links.js";
import { db, resetDb, signIn } from "./helpers.js";

// State-machine transitions across mend loops, learn jobs, ship auto-merge,
// and merge-when-ready head movement.

beforeEach(resetDb);

const DAY = 24 * 60 * 60_000;
const LEASE = 30 * 60_000;
const CALLS = 1000;
const HEAD_A = "a".repeat(40);
const HEAD_B = "b".repeat(40);

async function setupPull() {
  const me = await signIn(42, "mona");
  const data = scoped(db, me.account.id);
  const repoId = await data.insert("reviewRepos", {
    platform: "github",
    host: "github.com",
    platformRepoId: "11",
    fullName: "Octo/API",
    mend: "commit",
    shipLevel: "ship",
    shipMerge: true,
  });
  const reviewId = await data.insert("reviews", {
    runId: "run-1",
    repoHash: "r",
    prRepository: "github:Octo/API",
    prNumber: 7,
    prHeadSha: HEAD_A,
    source: "github",
  });
  const f1 = await data.insert("findings", {
    reviewId,
    fingerprint: "fp-1",
    reviewer: "ocra",
    severity: "critical",
    title: "First",
    body: "First finding",
    file: "a.ts",
    lineStart: 1,
    lineEnd: 1,
  });
  const f2 = await data.insert("findings", {
    reviewId,
    fingerprint: "fp-2",
    reviewer: "ocra",
    severity: "warning",
    title: "Second",
    body: "Second finding",
    file: "b.ts",
    lineStart: 2,
    lineEnd: 2,
  });
  return { me, data, repoId, reviewId, f1, f2 };
}

describe("mend loop stop and recovery transitions", () => {
  it("settles as stopped when a running round finishes after stop() with no remaining items", async () => {
    const { data, repoId, f1 } = await setupPull();
    const t0 = new Date(Date.UTC(2026, 10, 2, 10, 0));
    await data.mends.request(
      { reviewRepoId: repoId, number: 7 },
      [{ findingId: f1, fingerprint: "fp-1" }],
      10,
      t0,
      t0,
    );
    const claimed = await claimMend(db, t0, LEASE, CALLS);
    expect(claimed).toBeDefined();

    // User stops the running round; stop() marks stop=true and returns "stopping".
    expect(await data.mends.stop(repoId, 7, t0)).toBe("stopping");

    // Round finishes having committed the only waiting finding (nothing left to re-queue).
    const fixed = await data.mends.finish(
      claimed?.id ?? "",
      claimed?.attempts ?? 1,
      {
        outcome: "committed",
        commitSha: HEAD_B,
        loop: { rounds: 1, costUsd: 0, items: {} },
        items: [{ fingerprint: "fp-1", outcome: "fixed", reason: null, cause: null }],
      },
      new Date(t0.getTime() + 60_000),
    );
    expect(fixed).toEqual([f1]);

    // Loop must settle as done + error="stopped" + stop=false so UI shows Stopped and Ship won't auto-merge.
    const after = await data.mends.forPull(repoId, 7);
    expect(after?.job.state).toBe("done");
    expect(after?.job.stop).toBe(false);
    expect(after?.job.error).toBe("stopped");
    expect(await claimMend(db, new Date(t0.getTime() + 120_000), LEASE, CALLS)).toBeUndefined();
  });

  it("rolls back checksHead when askChecks hits the daily cap so a later day can queue it", async () => {
    const { data, repoId } = await setupPull();
    const day1 = new Date(Date.UTC(2026, 10, 2, 10, 0));
    // Cap 0 refuses the request immediately.
    expect(
      await data.mends.askChecks({ reviewRepoId: repoId, number: 7, head: HEAD_A }, 0, day1, day1),
    ).toBe(false);
    // Next day with cap 10 must succeed for the same head.
    const day2 = new Date(day1.getTime() + DAY);
    expect(
      await data.mends.askChecks({ reviewRepoId: repoId, number: 7, head: HEAD_A }, 10, day2, day2),
    ).toBe(true);
    const after = await data.mends.forPull(repoId, 7);
    expect(after?.job.state).toBe("queued");
    expect(after?.job.checks).toBe(true);
    expect(after?.job.checksHead).toBe(HEAD_A);
  });

  it("refreshes createdAt on re-queued mend and learn jobs so 7-day recovery does not kill them", async () => {
    const { data, repoId, f1, f2 } = await setupPull();
    const day0 = new Date(Date.UTC(2026, 10, 1, 10, 0));
    const day10 = new Date(day0.getTime() + 10 * DAY);

    // Mend job first ran on day0, finished, then re-queued on day10.
    await data.mends.request(
      { reviewRepoId: repoId, number: 7 },
      [{ findingId: f1, fingerprint: "fp-1" }],
      10,
      day0,
      day0,
    );
    const m1 = await claimMend(db, day0, LEASE, CALLS);
    await data.mends.finish(
      m1?.id ?? "",
      m1?.attempts ?? 1,
      {
        outcome: "committed",
        commitSha: HEAD_B,
        loop: { rounds: 1, costUsd: 0, items: {} },
        items: [{ fingerprint: "fp-1", outcome: "fixed", reason: null, cause: null }],
      },
      day0,
    );
    await data.mends.request(
      { reviewRepoId: repoId, number: 7 },
      [{ findingId: f2, fingerprint: "fp-2" }],
      10,
      day10,
      day10,
    );

    // Learn job first ran on day0, finished, then re-queued on day10.
    await data.learning.queue(repoId, 7, day0);
    const l1 = await claimLearn(db, day0, LEASE, CALLS);
    await data.learning.finish(l1?.id ?? "", l1?.attempts ?? 1, day0);
    await data.learning.queue(repoId, 7, day10);

    // Running recovery on day10 must NOT fail either freshly re-queued job as never_started.
    await recoverJobs(db, new Date(day10.getTime() + 60_000));
    expect((await data.mends.forPull(repoId, 7))?.job.state).toBe("queued");
    expect((await data.list("learnJobs"))[0]?.state).toBe("queued");
  });
});

describe("shipMerge respects stopped mend loops", () => {
  it("does not arm merge-when-ready after a queued mend loop was stopped", async () => {
    const { data, repoId, f1 } = await setupPull();
    const now = new Date(Date.UTC(2026, 10, 2, 10, 0));
    await data.insert("shipSettings", { mode: "ship", setUpAt: now, mergeMine: true });
    await data.insert("pullIndex", {
      reviewRepoId: repoId,
      number: 7,
      title: "Fix",
      url: "https://github.com/Octo/API/pull/7",
      state: "open",
      draft: false,
      head: HEAD_A,
      author: "mona",
      authorId: "42",
      openedAt: now,
      changedAt: now,
      labels: [],
      reviewerIds: [],
      assigneeIds: [],
    });
    // Mark findings fixed so open findings don't block; only the stopped loop should block.
    await data.update("findings", f1, { status: "fixed" });
    await data.mends.request(
      { reviewRepoId: repoId, number: 7 },
      [{ findingId: f1, fingerprint: "fp-1" }],
      10,
      now,
      now,
    );
    expect(await data.mends.stop(repoId, 7, now)).toBe("stopped");

    const repo = await data.findOne("reviewRepos", { id: repoId });
    if (!repo) throw new Error("missing repo");
    const fakePlatform = { kind: "github", host: "github.com" } as never;
    const runner = { db, env: {} as never, platforms: [fakePlatform], out: console as never };
    expect(await shipMerge(runner, data, repo, 7, now)).toBe(false);
    expect(await data.count("mergeIntents")).toBe(0);
  });
});

describe("merge-when-ready advance with keepOnPush head move during ocraGate", () => {
  it("updates intent.head to the new head reported by evaluatePull", async () => {
    const { data, repoId } = await setupPull();
    const now = new Date(Date.UTC(2026, 10, 2, 10, 0));
    const repo = await data.findOne("reviewRepos", { id: repoId });
    const intent = await data.mergeIntents.arm(
      {
        platform: "github",
        host: "github.com",
        fullName: "Octo/API",
        number: 7,
        method: "squash",
        mode: "server",
        head: HEAD_A,
        keepOnPush: true,
        armedBy: "mona",
      },
      now,
    );
    const testEnv = { MASTER_KEY: btoa("0".repeat(32)) };
    const fakePlatform = {
      kind: "github",
      host: "github.com",
      url: "https://github.com",
      autoMerge: {
        readiness: async () => ({
          state: "open" as const,
          head: HEAD_A,
          mergeable: true,
          unresolvedThreads: 0,
        }),
      },
      mergeStatus: {
        facts: async () => ({
          head: HEAD_B,
          title: "Fix",
          description: "Enough description",
          labels: [],
          files: [],
          commits: [],
          draft: false,
        }),
      },
    } as never;
    await saveToken(data, testEnv, fakePlatform, { access_token: "tok" }, now.getTime(), {
      id: "42",
      login: "mona",
    });
    const runner = { db, env: testEnv as never, platforms: [fakePlatform], out: console as never };
    // Add a merge check so evaluatePull fetches the pull and returns HEAD_B.
    await data.insert("mergeChecks", {
      reviewRepoId: repoId,
      kind: "description",
      mode: "block",
      settings: {},
    });
    if (!repo || !intent) throw new Error("missing repo or intent");
    const result = await advance({ runner, data, platform: fakePlatform, repo }, intent, now);
    expect(result?.state).toBe("armed");
    expect(result?.head).toBe(HEAD_B);
    expect(result?.reason).toBe("waiting_platform");
  });
});
