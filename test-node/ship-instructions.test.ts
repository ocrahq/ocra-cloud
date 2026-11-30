import { MAX_FIX_INSTRUCTIONS } from "@open-cr-agent/cloud-contract";
import { describe, expect, it } from "vitest";
import { mendInput } from "../src/auto-review/mend-round.js";
import { MAX_SHIP_INSTRUCTIONS } from "../src/shared/index.js";
import { fixLoop } from "./fix-loop-fakes.js";

// A repository's fix instructions (src/auto-review/ship-routes.ts), given
// to every round of its fix loop as `ocra mend --instructions`.

const t = fixLoop();

const putRepo = (json: Record<string, unknown>) =>
  t.s.call(`/api/auto-review/repos/${t.repoId}/ship`, { method: "PUT", headers: t.auth, json });
const repo = async () => {
  const r = await t.data().get("reviewRepos", t.repoId);
  if (!r) throw new Error("no repository");
  return r;
};

describe("fix instructions", () => {
  it("are as long as the contract lets them be, in the web too", () => {
    expect(MAX_SHIP_INSTRUCTIONS).toBe(MAX_FIX_INSTRUCTIONS);
  });

  it("are kept trimmed, cleared when empty, and refused past the limit", async () => {
    const put = await putRepo({ instructions: "  Use early returns.\n" });
    expect(await put.json()).toMatchObject({ instructions: "Use early returns." });
    expect((await putRepo({ instructions: "x".repeat(MAX_FIX_INSTRUCTIONS + 1) })).status).toBe(
      400,
    );
    expect((await putRepo({ instructions: " " })).status).toBe(200);
    expect((await repo()).shipInstructions).toBeNull();
  });

  it("reach each round as text, after the state", async () => {
    await t.data().update("reviewRepos", t.repoId, { mend: "commit" });
    await t.ask([t.first]);
    const job = await t.loop();
    if (!job) throw new Error("no loop");
    const plain = await mendInput(t.s.host.db, t.data(), job.id, await repo());
    expect(typeof plain === "string" ? [] : plain.more).toEqual([]);
    await putRepo({ instructions: "Use early returns." });
    const told = await mendInput(t.s.host.db, t.data(), job.id, await repo());
    expect(typeof told === "string" ? [] : told.more).toEqual([
      { flag: "--instructions", input: "Use early returns.", text: true },
    ]);
  });
});
