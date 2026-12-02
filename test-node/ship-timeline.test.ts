import { describe, expect, it } from "vitest";
import type { PlatformPull } from "../src/platforms/pulls.js";
import { pullLoops } from "../src/pull/loops.js";
import type { PullMendView } from "../src/shared/index.js";
import { fakeExec, fixLoop, round } from "./fix-loop-fakes.js";
import { C1, C2 } from "./graph-fakes.js";

// Ship's box on a pull request's page shows what ocra did there, oldest
// first: the reviews, the fix rounds, the merge it armed and the merge.

const t = fixLoop();
const { ask, data, runRound, setLevel } = t;

const timeline = async () => ((await t.view()) as PullMendView).ship?.timeline;

describe("a pull request's timeline in Ship mode", () => {
  it("lists its reviews, fix rounds, armed merge and merge, oldest first", async () => {
    await setLevel("commit");
    await t.s.call("/api/auto-review/ship", {
      method: "PUT",
      headers: t.auth,
      json: { mode: "ship", setUp: true },
    });
    await ask([t.first, t.second]);
    expect(await runRound(fakeExec(`${JSON.stringify(round())}\n`).exec)).toBe(true);
    const later = new Date(Date.now() + 120_000);
    await data().mergeIntents.armOnce(
      {
        platform: "github",
        host: "github.com",
        fullName: "Octo/API",
        number: 7,
        method: "squash",
        mode: "server",
        head: C2,
        keepOnPush: false,
        armedBy: "octocat",
      },
      later,
    );
    await data().insert("closedPulls", {
      reviewRepoId: t.repoId,
      number: 7,
      title: "t",
      merged: true,
      closedAt: new Date(later.getTime() + 1_000),
    });
    // Reviews name the repository as the CLI normalises it, in lower case.
    for (const r of await data().list("reviews")) {
      await data().update("reviews", r.id, {
        prRepository: "https://github.com/octo/api",
        critical: 1,
        warning: 1,
      });
    }
    expect((await timeline())?.map(({ at: _, ...step }) => step)).toEqual([
      { kind: "reviewed", head: C1, critical: 1, warning: 1 },
      { kind: "fixed", commit: C2, fixed: 1, left: 1 },
      { kind: "merge_armed", by: "octocat" },
      { kind: "merged", by: null },
    ]);
  });
});

describe("a pull request in the inbox", () => {
  it("says how many rounds ocra's fix loop ran on it and what they fixed", async () => {
    await setLevel("commit");
    await ask([t.first, t.second]);
    expect(await runRound(fakeExec(`${JSON.stringify(round())}\n`).exec)).toBe(true);
    const [platform] = t.reader().platforms;
    if (!platform) throw new Error("no platform");
    const pull = { repo: "Octo/API", number: 7, state: "open" } as PlatformPull;
    const loopOf = await pullLoops(data(), [{ platform, pulls: [pull] }]);
    expect(loopOf(platform, pull)).toMatchObject({ running: false, rounds: 1, fixed: 1 });
  });
});
