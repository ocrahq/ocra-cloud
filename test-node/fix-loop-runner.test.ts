import { describe, expect, it, vi } from "vitest";
import { runRunner } from "../src/node/remote-runner.js";
import { fakeExec, fixLoop, RUNNER_TOKEN, round } from "./fix-loop-fakes.js";
import { ORIGIN } from "./graph-server.js";

// A round of the fix loop as a remote runner takes it (docs/runner.md): the
// runner reads the claim with its own schema before anything runs.

const t = fixLoop();
const { setLevel, loop, data } = t;
const hello = { name: "mini", version: "0.22.0" };

async function runOnce(exec: ReturnType<typeof fakeExec>["exec"], legacyDetail?: string) {
  const stop = new AbortController();
  let claimed = false;
  let report: unknown;
  await runRunner(
    {
      server: ORIGIN,
      token: RUNNER_TOKEN,
      ...hello,
      exec,
      cli: "/opt/ocra/main.js",
      pollMs: 5,
      fetch: async (input, init) => {
        const url = String(input);
        // A second claim would mean the first assignment could not be read.
        if (url.endsWith("/claim")) {
          if (claimed) {
            stop.abort();
            return Response.json({ assignment: null });
          }
          claimed = true;
        }
        if (url.endsWith("/settle-answer")) {
          report = JSON.parse(String(init?.body));
          if (legacyDetail) {
            const sent = report as { ran: Record<string, unknown> };
            init = {
              ...init,
              body: JSON.stringify({ ...sent, ran: { ...sent.ran, detail: legacyDetail } }),
            };
          }
        }
        const res = await t.s.host.fetch(new Request(input, init));
        if (url.endsWith("/settle-answer")) stop.abort();
        return res;
      },
    },
    stop.signal,
  );
  return report;
}

describe("a remote runner", () => {
  it("gives a round the repository's fix instructions as they were written", async () => {
    await setLevel("commit");
    const told = 'Use early returns.\nKeep "quotes" as they are.';
    await t.s.call(`/api/auto-review/repos/${t.repoId}/ship`, {
      method: "PUT",
      headers: t.auth,
      json: { instructions: told },
    });
    await t.ask([t.first]);
    await data().update("mendJobs", (await loop())?.id ?? "", { notBefore: null });
    const { exec, seen } = fakeExec(JSON.stringify(round({ items: [] })));
    await runOnce(exec);
    expect(seen.args).toContain("--instructions");
    expect(seen.instructions).toBe(told);
  });

  it("takes a round that brings no findings, as one over conflicts alone does", async () => {
    await setLevel("commit", t.auth, false, true);
    await t.s.call("/api/auto-review/mends/conflicts", {
      method: "POST",
      headers: t.auth,
      json: { platform: "github", repo: "Octo/API", number: 7 },
    });
    await data().update("mendJobs", (await loop())?.id ?? "", { notBefore: null });
    const { exec, seen } = fakeExec(JSON.stringify(round({ items: [] })));
    await runOnce(exec);
    expect(seen.args.slice(9)).toEqual(["--conflicts", "--config", expect.any(String)]);
    expect(await loop()).toMatchObject({ state: "done", outcome: "committed" });
  });

  it("sends no CLI stderr and ignores stderr sent by older runners", async () => {
    await setLevel("commit");
    await t.ask([t.first]);
    await data().update("mendJobs", (await loop())?.id ?? "", { notBefore: null });
    const { exec } = fakeExec("", 2);
    const source = "return internalPrice(customer);";
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const report = await runOnce(
        async (command, args, options) => ({
          ...(await exec(command, args, options)),
          ...(options.stderr ? { stderr: source } : {}),
        }),
        source,
      );
      expect(report).toMatchObject({ ran: { failure: "review_failed" } });
      expect(JSON.stringify(report)).not.toContain(source);
      expect(JSON.stringify([...log.mock.calls, ...error.mock.calls])).not.toContain(source);
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
  });
});
