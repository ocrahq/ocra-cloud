import { describe, expect, it } from "vitest";
import { shipMerge, shipMergeOn } from "../src/auto-review/ship-merge.js";
import { masterKeys } from "../src/keyring.js";
import { fixLoop } from "./fix-loop-fakes.js";
import { C1, C2 } from "./graph-fakes.js";
import { bindings } from "./graph-server.js";

// Ship mode sets a pull request it is done with to merge when ready, as
// its author, only where its repository and its author let it
// (src/auto-review/ship-merge.ts).

const t = fixLoop();
const { data } = t;

const putShip = (json: Record<string, unknown>) =>
  t.s.call("/api/auto-review/ship", { method: "PUT", headers: t.auth, json });
const putRepo = (json: Record<string, unknown>) =>
  t.s.call(`/api/auto-review/repos/${t.repoId}/ship`, { method: "PUT", headers: t.auth, json });
const repo = async () => {
  const r = await data().get("reviewRepos", t.repoId);
  if (!r) throw new Error("no repository");
  return r;
};

const runner = () => {
  const { db, platforms } = t.reader();
  const out = {
    keys: masterKeys(bindings),
    mailer: undefined,
    linkSecret: bindings.SESSION_SECRET,
    origin: "https://console.test",
  };
  return { db, platforms, env: bindings, out };
};

/** Octo/API#7 at `head`, opened by `authorId` (the signed-in user is 1). */
const indexed = (head: string, authorId = "1") =>
  data().insert("pullIndex", {
    reviewRepoId: t.repoId,
    number: 7,
    title: "Cap refunds",
    url: "https://github.com/Octo/API/pull/7",
    author: `user-${authorId}`,
    authorId,
    state: "open",
    openedAt: new Date(),
    changedAt: new Date(),
    labels: [],
    reviewerIds: [],
    assigneeIds: [],
    head,
    baseBranch: "main",
  });

/** Ship on the repository's Ship level, merging where both switches say so. */
async function shipping(merge = true, mergeMine = true) {
  await putShip({ mode: "ship", setUp: true, mergeMine });
  await putRepo({ level: "ship", merge });
}

/** A review of `head` that found nothing, under the name uploads give the repository. */
async function reviewedClean(head: string) {
  await t.seedReview([], `run-${head.slice(0, 4)}`);
  const review = (await data().list("reviews")).find((r) => r.runId === `run-${head.slice(0, 4)}`);
  await data().update("reviews", review?.id ?? "", {
    prRepository: "https://github.com/octo/api",
    prHeadSha: head,
  });
}

const merge = async () => shipMerge(runner(), data(), await repo(), 7);
const intent = async () => (await data().list("mergeIntents"))[0];

describe("Ship merging a pull request it is done with", () => {
  it("arms merge when ready as the author once the head's review leaves nothing to fix", async () => {
    await shipping();
    await indexed(C1);
    const first = (await data().list("reviews"))[0];
    await data().update("reviews", first?.id ?? "", {
      prRepository: "https://github.com/octo/api",
    });
    // The review of C1 left a warning and a critical finding open.
    expect(await merge()).toBe(false);
    await data().update("pullIndex", (await data().list("pullIndex"))[0]?.id ?? "", { head: C2 });
    // No review of C2 yet.
    expect(await merge()).toBe(false);
    await reviewedClean(C2);
    expect(await merge()).toBe(true);
    expect(await intent()).toMatchObject({ head: C2, mode: "server", armedBy: "user-1" });
    const kinds = (await data().list("auditEvents")).map((e) => e.kind);
    expect(kinds).toContain("pull.ship_merge_armed");
    // A head is armed once.
    expect(await merge()).toBe(false);
  });

  it("leaves a head a person cancelled alone", async () => {
    await shipping();
    await indexed(C2);
    await reviewedClean(C2);
    expect(await merge()).toBe(true);
    const armed = await intent();
    await data().update("mergeIntents", armed?.id ?? "", { state: "cancelled" });
    expect(await merge()).toBe(false);
    expect((await intent())?.state).toBe("cancelled");
  });

  it("merges nothing without both switches, of someone else, or while the loop works", async () => {
    await indexed(C2, "2");
    await reviewedClean(C2);
    await shipping();
    expect(await merge()).toBe(false);
    await data().update("pullIndex", (await data().list("pullIndex"))[0]?.id ?? "", {
      authorId: "1",
    });
    await shipping(false, true);
    expect(await merge()).toBe(false);
    await shipping(true, false);
    expect(await merge()).toBe(false);
    await shipping();
    await data().insert("mendJobs", { reviewRepoId: t.repoId, number: 7, state: "running" });
    expect(await merge()).toBe(false);
    expect(await shipMergeOn(runner(), data(), await repo(), { head: C2 })).toBe(0);
    expect(await data().list("mergeIntents")).toEqual([]);
  });

  it("is told of a delivery at the head, and only in Ship mode", async () => {
    await shipping();
    await indexed(C2);
    await reviewedClean(C2);
    await putShip({ mode: "classic" });
    expect(await shipMergeOn(runner(), data(), await repo(), { head: C2 })).toBe(0);
    await putShip({ mode: "ship" });
    expect(await shipMergeOn(runner(), data(), await repo(), { head: C2 })).toBe(1);
  });
});
