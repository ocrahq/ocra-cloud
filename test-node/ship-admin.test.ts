import { afterEach, describe, expect, it, vi } from "vitest";
import { gitlabAccess } from "../src/platforms/access.js";
import { fixLoop } from "./fix-loop-fakes.js";

// Only an administrator of a repository on its platform changes its Ship
// settings (src/auto-review/ship-admin.ts); everyone keeps their own.

const t = fixLoop();

const putShip = (json: Record<string, unknown>) =>
  t.s.call("/api/auto-review/ship", { method: "PUT", headers: t.auth, json });
const putRepo = (json: Record<string, unknown>) =>
  t.s.call(`/api/auto-review/repos/${t.repoId}/ship`, { method: "PUT", headers: t.auth, json });
const admin = async () =>
  (await (await t.s.call("/api/auto-review/ship/admin", { headers: t.auth })).json()) as {
    repos: Record<string, boolean>;
  };
const level = async () => (await t.data().get("reviewRepos", t.repoId))?.shipLevel;

describe("Ship settings of a repository", () => {
  it("change only for an administrator of it", async () => {
    expect(await admin()).toEqual({ repos: { [t.repoId]: true } });
    expect((await putRepo({ level: "ship" })).status).toBe(200);
    t.admin = false;
    expect(await admin()).toEqual({ repos: { [t.repoId]: false } });
    expect((await putRepo({ level: "asked", merge: true })).status).toBe(403);
    expect((await putShip({ repos: { [t.repoId]: "review" } })).status).toBe(403);
    expect(await level()).toBe("ship");
    // The person's own settings stay theirs.
    expect((await putShip({ mode: "ship", setUp: true, mergeMine: true })).status).toBe(200);
    // A level the setup leaves as it is asks nothing.
    expect((await putShip({ repos: { [t.repoId]: "ship" } })).status).toBe(200);
  });
});

describe("GitLab's administrators", () => {
  afterEach(() => vi.restoreAllMocks());
  const answer = (permissions: unknown, status = 200) =>
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ permissions }, { status }));
  const ask = () => gitlabAccess("https://gitlab.test").canAdmin("glpat", "team/api");

  it("are Maintainers or above, of the project or its group", async () => {
    answer({ project_access: { access_level: 40 }, group_access: null });
    expect(await ask()).toBe(true);
    answer({ project_access: null, group_access: { access_level: 50 } });
    expect(await ask()).toBe(true);
    answer({ project_access: { access_level: 30 }, group_access: null });
    expect(await ask()).toBe(false);
    answer(null, 404);
    expect(await ask()).toBe(false);
    answer(null, 500);
    expect(await ask()).toBeNull();
  });
});
