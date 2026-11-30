import { describe, expect, it } from "vitest";
import { githubCurrent, keepCurrent, keepCurrentOn } from "../src/auto-review/ship-current.js";
import { githubSteps } from "../src/inbound/steps.js";
import type { ReadinessFacts } from "../src/platforms/readiness.js";
import { SHIP_OPT_OUT } from "../src/shared/index.js";
import { fixLoop } from "./fix-loop-fakes.js";
import { C1, C2 } from "./graph-fakes.js";

// Ship mode keeps a branch current only when being behind its base is all
// that holds its merge (src/auto-review/ship-current.ts).

const t = fixLoop();
const { data, reader } = t;

const putShip = (json: Record<string, unknown>) =>
  t.s.call("/api/auto-review/ship", { method: "PUT", headers: t.auth, json });
const putRepo = (json: Record<string, unknown>) =>
  t.s.call(`/api/auto-review/repos/${t.repoId}/ship`, { method: "PUT", headers: t.auth, json });
const repo = async () => {
  const r = await data().get("reviewRepos", t.repoId);
  if (!r) throw new Error("no repository");
  return r;
};

async function shipAt(level: string, more: Record<string, unknown> = {}) {
  await putShip({ mode: "ship", setUp: true });
  await putRepo({ level, ...more });
}

type Run = { name: string; state: "passed" | "failed"; required: boolean };
const ci = (runs: Run[]) => ({ required: ["ci"], requiredAtLeast: [], runs, truncated: false });
const passed: Run = { name: "ci", state: "passed", required: true };
const ABOUT = { title: "t", description: "", head: C1, files: 1, lines: 1, exact: true };

/** A pull request whose merge waits only for its base's new commits, its check passed. */
const behind = (more: Partial<ReadinessFacts> = {}): ReadinessFacts => ({
  state: "open",
  head: C1,
  platformRepoId: "11",
  draft: false,
  conflicts: false,
  behind: true,
  branchRule: "read",
  rulesets: "read",
  otherRules: [],
  resolveThreads: false,
  mergeable: false,
  reviews: {
    required: 0,
    requiredAtLeast: 0,
    decision: "none_required",
    dismissesStale: false,
    requiresCodeOwners: false,
    approvals: [],
  },
  checks: ci([passed]),
  threads: { unresolved: 0, truncated: false },
  changed: { paths: ["src/a.ts"], truncated: false },
  codeowners: null,
  ownerRules: null,
  facts: ABOUT,
  ...more,
});

const updates: { number: number; head: string }[] = [];

/** The reader, with the platform's readiness of every pull request as `facts`. */
function platformSays(facts: ReadinessFacts) {
  const base = reader();
  const [github] = base.platforms;
  if (!github) throw new Error("no platform");
  const platform = {
    ...github,
    readiness: { read: async () => facts },
    edits: {
      ...github.edits,
      updateBranch: async (_t: string, _r: string, number: number, head: string) => {
        updates.push({ number, head });
        return "updating" as const;
      },
    },
  };
  return { ...base, platforms: [platform] };
}

const keep = async (facts: ReadinessFacts) =>
  keepCurrent(platformSays(facts), data(), await repo(), 7);

describe("keeping a branch current", () => {
  it("updates a branch whose merge waits only for its base", async () => {
    updates.length = 0;
    await shipAt("ship");
    expect(await keep(behind())).toBe(true);
    expect(updates).toEqual([{ number: 7, head: C1 }]);
    const kinds = (await data().list("auditEvents")).map((e) => e.kind);
    expect(kinds).toContain("pull.ship_branch_updated");
  });

  it("leaves a branch alone while anything else holds the merge", async () => {
    updates.length = 0;
    await shipAt("ship");
    expect(await keep(behind({ checks: ci([{ ...passed, state: "failed" }]) }))).toBe(false);
    expect(await keep(behind({ checks: ci([]) }))).toBe(false);
    const wanted = { ...behind().reviews, required: 1, decision: "review_required" as const };
    expect(await keep(behind({ reviews: wanted }))).toBe(false);
    expect(await keep(behind({ threads: { unresolved: 1, truncated: false } }))).toBe(false);
    expect(await keep(behind({ conflicts: true }))).toBe(false);
    expect(await keep(behind({ conflicts: null }))).toBe(false);
    expect(await keep(behind({ draft: true }))).toBe(false);
    expect(await keep(behind({ behind: false }))).toBe(false);
    expect(updates).toEqual([]);
  });

  it("leaves it to people in Classic, below the Ship level, with the switch off, or opted out", async () => {
    updates.length = 0;
    const ready = behind();
    await putShip({ mode: "classic" });
    expect(await keep(ready)).toBe(false);
    await shipAt("asked");
    expect(await keep(ready)).toBe(false);
    await shipAt("ship", { conflicts: false });
    expect(await keep(ready)).toBe(false);
    await putRepo({ conflicts: true });
    const description = `Notes\n${SHIP_OPT_OUT}`;
    expect(await keep(behind({ facts: { ...ABOUT, description } }))).toBe(false);
    expect(updates).toEqual([]);
  });

  it("looks at the open pull requests on a pushed base, and those at a head", async () => {
    updates.length = 0;
    await shipAt("ship");
    const row = (number: number, baseBranch: string, head: string, state = "open") => ({
      reviewRepoId: t.repoId,
      number,
      title: `#${number}`,
      url: `https://github.com/Octo/API/pull/${number}`,
      state: state as "open",
      openedAt: new Date(),
      changedAt: new Date(),
      labels: [],
      reviewerIds: [],
      assigneeIds: [],
      head,
      baseBranch,
    });
    await data().insert("pullIndex", row(7, "main", C1));
    await data().insert("pullIndex", row(8, "release", C2));
    await data().insert("pullIndex", row(9, "main", C2, "closed"));
    const says = platformSays(behind());
    expect(await keepCurrentOn(says, data(), await repo(), { base: "main" })).toBe(1);
    expect(await keepCurrentOn(says, data(), await repo(), { head: C2 })).toBe(1);
    expect(updates.map((u) => u.number)).toEqual([7, 8]);
    await putShip({ mode: "classic" });
    expect(await keepCurrentOn(says, data(), await repo(), { number: 7 })).toBe(0);
  });
});

describe("the deliveries that can leave a branch only behind", () => {
  const repository = { id: 11, full_name: "Octo/API" };

  it("read a push to a branch, a finished check, a review and a change", () => {
    expect(githubCurrent("push", { ref: "refs/heads/main", repository })).toEqual({
      repoId: "11",
      signal: { base: "main" },
    });
    expect(githubCurrent("push", { ref: "refs/tags/v1", repository })).toBeNull();
    expect(githubCurrent("push", { ref: "refs/heads/old", deleted: true, repository })).toBeNull();
    const suite = { action: "completed", check_suite: { head_sha: C1 }, repository };
    expect(githubCurrent("check_suite", suite)?.signal).toEqual({ head: C1 });
    const run = { action: "completed", check_run: { head_sha: C1 }, repository };
    expect(githubCurrent("check_run", run)).toBeNull();
    const status = (state: string) => ({ sha: C1, state, repository });
    expect(githubCurrent("status", status("success"))?.signal).toEqual({ head: C1 });
    expect(githubCurrent("status", status("failure"))).toBeNull();
    const review = { pull_request: { number: 7 }, repository };
    expect(githubCurrent("pull_request_review", review)?.signal).toEqual({ number: 7 });
    const pull = (action: string, merged?: boolean) => ({
      action,
      number: 7,
      pull_request: { head: { sha: C1 }, merged },
      repository,
    });
    expect(githubCurrent("pull_request", pull("ready_for_review"))?.signal).toEqual({ number: 7 });
    expect(githubCurrent("pull_request", pull("synchronize"))).toBeNull();
    expect(githubCurrent("pull_request", pull("closed", true))).toBeNull();
  });

  it("keep a step for them only in Ship mode", async () => {
    const push = { ref: "refs/heads/main", repository };
    expect(await githubSteps(t.s.host.db, "github.com", "push", push)).toEqual([]);
    await putShip({ mode: "ship", setUp: true });
    expect(await githubSteps(t.s.host.db, "github.com", "push", push)).toEqual(["current"]);
  });
});
