import { beforeEach, describe, expect, it } from "vitest";
import { resolveFixedThreads } from "../src/auto-review/round-follow-up.js";
import type { Row } from "../src/db/scoped.js";
import { fakeExec, fixLoop, round } from "./fix-loop-fakes.js";
import { C2 } from "./graph-fakes.js";

// What follows a round of the fix loop that committed: Ship reviews the new
// head itself, and the threads of what the round fixed are resolved.

const t = fixLoop();
const { ask, data, runRound, setLevel } = t;

const repo = async () => {
  const r = await data().get("reviewRepos", t.repoId);
  if (!r) throw new Error("no repository");
  return r;
};

async function shipAt(level: string) {
  await t.s.call("/api/auto-review/ship", {
    method: "PUT",
    headers: t.auth,
    json: { mode: "ship", setUp: true },
  });
  await t.s.call(`/api/auto-review/repos/${t.repoId}/ship`, {
    method: "PUT",
    headers: t.auth,
    json: { level },
  });
}

/** Asks a fix of both findings and runs the round, which commits C2. */
async function committedRound() {
  await ask([t.first, t.second]);
  expect(await runRound(fakeExec(`${JSON.stringify(round())}\n`).exec)).toBe(true);
}

const reviewsOfC2 = async () =>
  (await data().list("reviewJobs")).filter((j) => j.number === 7 && j.head === C2);

describe("a round that committed", () => {
  beforeEach(() => setLevel("commit"));

  it("is reviewed again in Ship mode, though reviews are not automatic", async () => {
    await shipAt("ship");
    await data().update("reviewRepos", t.repoId, { automatic: false });
    await committedRound();
    expect(await reviewsOfC2()).toMatchObject([{ state: "queued" }]);
  });

  it("is left to the push's webhook where reviews are automatic", async () => {
    await shipAt("ship");
    await data().update("reviewRepos", t.repoId, { automatic: true });
    await committedRound();
    expect(await reviewsOfC2()).toEqual([]);
  });

  it("waits for a person in Classic, and at Fix when asked", async () => {
    await data().update("reviewRepos", t.repoId, { automatic: false });
    await committedRound();
    expect(await reviewsOfC2()).toEqual([]);
    await shipAt("asked");
    await committedRound();
    expect(await reviewsOfC2()).toEqual([]);
  });
});

describe("the threads of the findings a round fixed", () => {
  const thread = (id: string, fingerprint: string, over: Record<string, unknown> = {}) => ({
    id,
    resolved: false,
    outdated: false,
    canResolve: true,
    comments: [{ body: `<!-- ocra:finding ${fingerprint} -->\nA finding` }],
    ...over,
  });
  const A = "aaaaaaaaaaaaaaaa";
  const B = "bbbbbbbbbbbbbbbb";

  it("are resolved, and only ocra's open ones of those findings", async () => {
    const resolved: string[] = [];
    const [github] = t.reader().platforms;
    if (!github) throw new Error("no platform");
    const platform = {
      ...github,
      threads: {
        ...github.threads,
        list: async () => ({
          head: C2,
          truncated: false,
          threads: [
            thread("t1", A),
            thread("t2", B),
            thread("t3", A, { resolved: true }),
            thread("t4", A, { comments: [{ body: `> <!-- ocra:finding ${A} -->` }] }),
            // GitHub reads viewerCanResolve false for the App's own threads.
            thread("t5", A, { canResolve: false }),
          ],
        }),
        resolve: async (token: string, _r: string, _n: number, id: string) => {
          resolved.push(`${id}:${token}`);
          return { outcome: "done" as const, findings: [] };
        },
      },
    } as unknown as typeof github;
    const bots = {
      forRepo: async (_repo: unknown, access?: string) => ({ token: access ?? "review" }),
    } as unknown as ReturnType<typeof t.reader>["bots"];
    const source = { platforms: [platform], bots };
    const r: Row<"reviewRepos"> = await repo();
    expect(await resolveFixedThreads(source, r, 7, [A])).toBe(2);
    expect(resolved).toEqual(["t1:commit", "t5:commit"]);
    expect(await resolveFixedThreads(source, r, 7, [])).toBe(0);
  });
});
