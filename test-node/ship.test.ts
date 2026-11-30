import { describe, expect, it } from "vitest";
import { enrollRepo } from "../src/auto-review/enroll.js";
import { mendFailedChecks } from "../src/auto-review/mend-checks.js";
import { shipPolicy } from "../src/auto-review/ship.js";
import { shipReviewed } from "../src/auto-review/ship-work.js";
import type { Row } from "../src/db/scoped.js";
import { SHIP_OPT_OUT, type ShipSettingsView } from "../src/shared/index.js";
import { fixLoop } from "./fix-loop-fakes.js";
import { C1, C2 } from "./graph-fakes.js";

// Ship mode (src/shared/ship.ts): its settings, the policy every gate of
// the fix loop reads, and the step after a review that asks the loop for
// what it found.

const t = fixLoop();
const { ask, asked, loop, data, reader, setLevel } = t;

const putShip = (json: Record<string, unknown>) =>
  t.s.call("/api/auto-review/ship", { method: "PUT", headers: t.auth, json });
const putRepo = (json: Record<string, unknown>) =>
  t.s.call(`/api/auto-review/repos/${t.repoId}/ship`, { method: "PUT", headers: t.auth, json });
const repo = async () => {
  const r = await data().get("reviewRepos", t.repoId);
  if (!r) throw new Error("no repository");
  return r;
};

/** The loop of pull request 7, asked for one finding, as though it had run `rounds` rounds. */
async function ranRounds(rounds: number) {
  await data().mends.request(
    { reviewRepoId: t.repoId, number: 7 },
    [{ findingId: t.first, fingerprint: "fp-warn" }],
    10,
    new Date(),
    new Date(),
  );
  const job = await loop();
  if (!job) throw new Error("no loop");
  await data().update("mendJobs", job.id, { loop: { rounds, costUsd: 0, items: {} } });
}

/** Ship mode on, set up, with the repository at `level`. */
async function shipAt(level: string, more: Record<string, unknown> = {}) {
  await putShip({ mode: "ship", setUp: true });
  await putRepo({ level, ...more });
}

describe("the settings", () => {
  it("start as Classic, never set up, and keep what is put", async () => {
    const view = async () =>
      (await (
        await t.s.call("/api/auto-review/ship", { headers: t.auth })
      ).json()) as ShipSettingsView;
    expect(await view()).toEqual({
      mode: "classic",
      setUp: false,
      newRepos: "asked",
      mine: "repository",
      custom: { findings: true, checks: true, drafts: false },
      mergeMine: false,
    });
    const put = await putShip({
      mode: "ship",
      setUp: true,
      mine: "custom",
      custom: { drafts: true },
    });
    expect(put.status).toBe(200);
    expect(await view()).toMatchObject({
      mode: "ship",
      setUp: true,
      mine: "custom",
      custom: { findings: true, checks: true, drafts: true },
    });
    // Back to Classic keeps the setup.
    await putShip({ mode: "classic" });
    expect(await view()).toMatchObject({ mode: "classic", setUp: true, mine: "custom" });
    const kinds = (await data().list("auditEvents")).map((e) => e.kind);
    expect(kinds.filter((k) => k === "ship.mode_changed")).toHaveLength(2);
    expect(kinds).toContain("ship.settings_changed");
  });

  it("refuses what is not a setting", async () => {
    expect((await putShip({ mode: "turbo" })).status).toBe(400);
    expect((await putShip({ admins: [] })).status).toBe(400);
    expect((await putRepo({ level: "drafts" })).status).toBe(400);
    expect((await putRepo({ excluded: ["not a login"] })).status).toBe(400);
    expect((await putRepo({ rounds: 0 })).status).toBe(400);
    expect((await putRepo({ rounds: 7 })).status).toBe(400);
  });

  it("keep a repository's level and people once each, beside Classic's", async () => {
    const put = await putRepo({
      level: "ship",
      drafts: true,
      runsFor: ["mona", "Mona", "hubot"],
      excluded: ["octocat"],
    });
    expect(await put.json()).toEqual({
      level: "ship",
      checks: true,
      conflicts: true,
      drafts: true,
      runsFor: ["mona", "hubot"],
      excluded: ["octocat"],
      rounds: 6,
      merge: false,
      instructions: null,
    });
    expect(await repo()).toMatchObject({ mend: "propose", shipLevel: "ship" });
    expect(await (await putRepo({ rounds: 3 })).json()).toMatchObject({ rounds: 3 });
    expect((await putRepo({ runsFor: null })).status).toBe(200);
    expect(await repo()).toMatchObject({ shipRunsFor: null, shipExcluded: ["octocat"] });
  });

  it("give a repository enrolled later the level chosen for new ones", async () => {
    await putShip({ newRepos: "ship" });
    const [github] = reader().platforms;
    if (!github) throw new Error("no platform");
    const platform = {
      ...github,
      contents: {
        ...github.contents,
        head: async () => ({
          platformRepoId: "12",
          fullName: "Octo/Web",
          branch: "main",
          commit: C1,
        }),
      },
    };
    const added = await enrollRepo(data(), platform, "ghs_bot", "Octo/Web", { automatic: true });
    expect(added).toMatchObject({
      outcome: "enrolled",
      repo: { shipLevel: "ship", mend: "propose" },
    });
  });
});

describe("the policy", () => {
  const settings = (over: Partial<Row<"shipSettings">> = {}) =>
    ({
      accountId: "a",
      mode: "ship",
      setUpAt: new Date(),
      newRepos: "asked",
      mine: "repository",
      fixFindings: true,
      fixChecks: true,
      fixDrafts: false,
      updatedAt: null,
      createdAt: new Date(),
      ...over,
    }) as Row<"shipSettings">;
  const repoRow = {
    mend: "commit" as const,
    mendChecks: true,
    mendConflicts: false,
    shipLevel: "ship" as const,
    shipChecks: true,
    shipConflicts: false,
    shipDrafts: false,
    shipRunsFor: null,
    shipExcluded: ["octocat"],
  };
  const mona = { id: "1", login: "mona" };
  const pull = { author: mona, own: null, optedOut: false };

  it("is Classic's outside Ship mode", () => {
    expect(shipPolicy(undefined, repoRow, pull)).toEqual({
      ship: false,
      mend: "commit",
      checks: true,
      conflicts: false,
      findings: false,
      drafts: false,
    });
    expect(shipPolicy(settings({ mode: "classic" }), repoRow, pull).ship).toBe(false);
  });

  it("follows the repository, and leaves excluded people and opted-out pull requests to people", () => {
    expect(shipPolicy(settings(), repoRow, pull)).toMatchObject({
      mend: "commit",
      findings: true,
      checks: true,
      conflicts: false,
    });
    const octocat = { ...pull, author: { id: "2", login: "OctoCat" } };
    expect(shipPolicy(settings(), repoRow, octocat)).toMatchObject({
      mend: "commit",
      findings: false,
      checks: false,
    });
    expect(shipPolicy(settings(), repoRow, { ...pull, optedOut: true }).findings).toBe(false);
    const listed = { ...repoRow, shipRunsFor: ["hubot"] };
    expect(shipPolicy(settings(), listed, pull).findings).toBe(false);
  });

  it("takes the account's own choice on its own pull requests, never past Review only", () => {
    const own = { ...pull, own: { id: "1", login: "someone-renamed" } };
    expect(shipPolicy(settings({ mine: "off" }), repoRow, own).mend).toBe("propose");
    expect(shipPolicy(settings({ mine: "asked" }), repoRow, own)).toMatchObject({
      mend: "commit",
      findings: false,
    });
    const custom = settings({ mine: "custom", fixFindings: false, fixDrafts: true });
    expect(shipPolicy(custom, repoRow, own)).toMatchObject({ findings: false, drafts: true });
    const reviewOnly = { ...repoRow, shipLevel: "review" as const };
    expect(shipPolicy(settings({ mine: "ship" }), reviewOnly, own).mend).toBe("propose");
    // Its own lists do not hold the account back.
    const excluded = { ...repoRow, shipExcluded: ["mona"] };
    expect(shipPolicy(settings({ mine: "ship" }), excluded, own).findings).toBe(true);
  });
});

describe("a person's ask in Ship mode", () => {
  it("is taken at Fix when asked though Classic proposes, and refused at Review only", async () => {
    expect((await asked([t.second])).outcome).toBe("not_enabled");
    await shipAt("asked");
    expect(await asked([t.second])).toMatchObject({
      outcome: "queued",
      mend: { level: "commit" },
    });
    await putRepo({ level: "review" });
    expect(await asked([t.first])).toMatchObject({
      outcome: "not_enabled",
      mend: { level: "propose" },
    });
    // Classic again: its own level holds.
    await putShip({ mode: "classic" });
    await setLevel("commit");
    expect((await ask([t.first])).status).toBe(200);
  });
});

describe("a failed check in Ship mode", () => {
  const failed = async () =>
    mendFailedChecks(reader(), data(), await repo(), { head: C1, numbers: [7] }, new Date());

  it("starts a round at the Ship level where the repository fixes checks", async () => {
    await shipAt("asked");
    expect(await failed()).toBe(0);
    await putRepo({ level: "ship", checks: false });
    expect(await failed()).toBe(0);
    await putRepo({ checks: true });
    expect(await failed()).toBe(1);
    expect(await loop()).toMatchObject({ state: "queued", checks: true });
  });

  it("is left to people once the loop ran the repository's rounds", async () => {
    await shipAt("ship", { rounds: 2 });
    await ranRounds(2);
    expect(await failed()).toBe(0);
    await putRepo({ rounds: 3 });
    expect(await failed()).toBe(1);
  });
});

describe("after a review in Ship mode", () => {
  const labels: string[][] = [];
  /** The reader, with the pull request's head and description as the platform says. */
  const platformSays = (head = C1, description = "") => {
    const base = reader();
    const [github] = base.platforms;
    if (!github) throw new Error("no platform");
    const platform = {
      ...github,
      mergeStatus: {
        ...github.mergeStatus,
        facts: async () => ({ title: "t", description, head, files: 1, lines: 1, exact: true }),
      },
      actions: {
        ...github.actions,
        addLabels: async (_t: string, _r: string, _n: number, l: string[]) => {
          labels.push(l);
          return "done" as const;
        },
      },
    };
    return { ...base, platforms: [platform] };
  };
  let kicks = 0;
  const reviewed = async (head = C1, description = "") =>
    shipReviewed(
      platformSays(head, description),
      data(),
      await repo(),
      { number: 7, head: C1, repository: "https://github.com/Octo/API" },
      () => kicks++,
      new Date(),
    );

  it("asks the loop for the open critical findings and warnings, and labels the pull request", async () => {
    kicks = 0;
    labels.length = 0;
    await shipAt("ship");
    expect(await reviewed()).toBe(2);
    expect(kicks).toBe(1);
    expect(labels).toEqual([["ocra: fixing"]]);
    expect(await loop()).toMatchObject({ state: "queued", labeled: true });
    const kinds = (await data().list("auditEvents")).map((e) => e.kind);
    expect(kinds).toContain("pull.ship_fix_requested");
    // Asked once: the same review asks nothing more.
    expect(await reviewed()).toBe(0);
  });

  it("asks nothing below the Ship level, for an older head, or where the description opts out", async () => {
    await shipAt("asked");
    expect(await reviewed()).toBe(0);
    await putRepo({ level: "ship" });
    expect(await reviewed(C2)).toBe(0);
    expect(await reviewed(C1, `Notes\n${SHIP_OPT_OUT}`)).toBe(0);
    await putShip({ mode: "classic" });
    expect(await reviewed()).toBe(0);
    expect(await loop()).toBeUndefined();
  });

  it("waits for a person once they stopped the loop", async () => {
    await shipAt("ship");
    await data().mends.request(
      { reviewRepoId: t.repoId, number: 7 },
      [{ findingId: t.first, fingerprint: "fp-warn" }],
      10,
      new Date(),
      new Date(),
    );
    expect(await data().mends.stop(t.repoId, 7, new Date())).toBe("stopped");
    expect(await reviewed()).toBe(0);
  });

  it("waits for a person once the loop ran the repository's rounds", async () => {
    await shipAt("ship", { rounds: 1 });
    await ranRounds(1);
    expect(await reviewed()).toBe(0);
    expect(await t.view()).toMatchObject({ loop: { rounds: 1 }, ship: { rounds: 1 } });
    await putRepo({ rounds: 2 });
    // The finding asked already waits; the other is asked now.
    expect(await reviewed()).toBe(1);
  });
});

describe("the setup's repositories", () => {
  it("move in the same save, each audited, and an unknown one is passed over", async () => {
    const put = await putShip({
      setUp: true,
      newRepos: "ship",
      repos: { [t.repoId]: "ship", gone: "review" },
    });
    expect(put.status).toBe(200);
    expect(await repo()).toMatchObject({ shipLevel: "ship" });
    const changed = (await data().list("auditEvents")).filter(
      (e) => e.kind === "auto_review.ship_changed",
    );
    expect(changed).toHaveLength(1);
    const many = Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`r${i}`, "ship"]));
    expect((await putShip({ repos: many })).status).toBe(400);
    expect((await putShip({ repos: { [t.repoId]: "turbo" } })).status).toBe(400);
  });
});

describe("a pull request in Ship mode", () => {
  const stop = () =>
    t.s.call("/api/auto-review/mends/stop", {
      method: "POST",
      headers: t.auth,
      json: { platform: "github", repo: "Octo/API", number: 7 },
    });

  it("says how far ocra goes on it, and Stop shipping stops the round that waits", async () => {
    expect(await t.view()).toMatchObject({ ship: null });
    await shipAt("ship");
    expect(await t.view()).toMatchObject({
      ship: { level: "ship", from: "repository", held: null, rounds: 6 },
    });
    await data().mends.request(
      { reviewRepoId: t.repoId, number: 7 },
      [{ findingId: t.first, fingerprint: "fp-warn" }],
      10,
      new Date(),
      new Date(),
    );
    const stopped = await stop();
    expect(stopped.status).toBe(200);
    expect(await stopped.json()).toMatchObject({
      outcome: "stopped",
      mend: { ship: { level: "ship" } },
    });
    expect((await data().list("auditEvents")).map((e) => e.kind)).toContain("pull.mend_stopped");
    expect(await (await stop()).json()).toMatchObject({ outcome: "idle" });
  });
});
