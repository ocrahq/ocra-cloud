import { expect, it } from "vitest";
import { diffText } from "../src/chat/prompt.js";
import { scoped } from "../src/db/scoped.js";
import type { PatchedFile, PullPatches } from "../src/platforms/changes.js";
import { trustedPath } from "../src/test-plan-history.js";
import { DAY } from "../src/time.js";
import { db, resetDb, signIn } from "./helpers.js";
import { rows } from "./table-rows.js";

const file = (path: string, patch: string | null): PatchedFile => ({
  path,
  oldPath: path,
  status: "modified",
  patch,
  version: null,
  additions: 1,
  deletions: 1,
});
const pull = (files: PatchedFile[]): PullPatches => ({
  files,
  truncated: false,
  head: "h",
  base: "b",
  title: null,
  author: null,
  authorAvatar: null,
  url: null,
  state: null,
  updatedAt: null,
  branches: null,
});
it("allocates in recorded order before moving a patch, never restores excluded bytes", () => {
  const files = Array.from({ length: 5 }, (_, i) => file(String(i), String(i).repeat(11999)));
  const original = diffText(pull(files), "h");
  const moved = diffText(pull(files), "h", "4");
  expect(moved.indexOf("File 4")).toBeLessThan(moved.indexOf("File 0"));
  expect(moved.split("\n").sort()).toEqual(original.split("\n").sort());
  expect(moved).not.toContain("44444");
  for (const last of [file("4", null), { ...file("4", "patch"), oldPath: "old" }]) {
    const live = pull([...files.slice(0, 4), last]);
    expect(diffText(live, "h", "4")).toBe(diffText(live, "h"));
  }
  const full = pull([...files, file("5", "never visible")]);
  expect(diffText(full, "h", "5")).toBe(diffText(full, "h"));
});

it("does not revive expired support or let a more recent veto steer an old review", async () => {
  await resetDb();
  const { account } = await signIn(1, "one");
  const data = scoped(db, account.id);
  const repository = "https://github.com/octo/repo",
    base = "e".repeat(40);
  const now = Date.now();
  async function add(number: number, age: number, response?: "relevant" | "outdated") {
    const head = String(number).repeat(40);
    const id = await data.insert("reviews", {
      ...rows.reviews(`case-${number}`),
      prHeadSha: head,
      prRepository: repository,
      prNumber: number,
    });
    await data.insert("reviewTestPlans", {
      repository,
      head,
      number,
      base,
      reviewId: id,
      createdAt: new Date(now - age),
      decisions: response ? [{ response, index: 0, at: now - age + 1 }] : [],
      evidence: {
        baseSha: base,
        historyDepth: 1,
        version: 1,
        suggestions: [{ path: "a.test.ts", via: ["a.ts"] }],
      },
    });
    return id;
  }
  await add(1, 91 * DAY, "relevant");
  await add(2, 5 * DAY, "relevant");
  expect(await trustedPath(data, await add(3, 4 * DAY))).toBeUndefined();
  await add(4, 3 * DAY, "relevant");
  const id = await add(5, 2 * DAY);
  expect(await trustedPath(data, id)).toMatchObject({ source: "a.ts", count: 2 });
  await add(6, DAY, "outdated");
  expect(await trustedPath(data, id)).toBeUndefined();
});
