import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { scoped } from "../src/db/scoped.js";
import type { Exec } from "../src/node/checkout.js";
import { runNextReview } from "../src/node/review-runner.js";
import type { BotTokens } from "../src/platforms/bot.js";
import { github } from "../src/platforms/github.js";
import { GITHUB_COM } from "../src/platforms/github-host.js";
import { C1 } from "./graph-fakes.js";
import { graphServer, ORIGIN, type Server } from "./graph-server.js";

let dir: string;
let s: Server;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "ocra-review-clone-"));
});
afterEach(() => {
  vi.restoreAllMocks();
  return s.host.close();
});
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("a review job whose clone fails", () => {
  it("logs what git said, so an operator can tell a role from a certificate", async () => {
    s = await graphServer(dir, "clone.db", "off", undefined, {
      bots: { githubApi: GITHUB_COM.api },
      workers: 0,
    });
    const me = await s.signIn(1);
    const jobs = scoped(s.host.db, me.account.id).autoReview;
    const repo = await jobs.enroll(
      { platform: "github", host: "github.com", platformRepoId: "11", fullName: "Octo/API" },
      100,
    );
    await jobs.queue(repo ?? "", 7, C1, new Date());
    const bots: BotTokens = {
      forRepo: async () => ({ token: "ghs_bot", login: "ocra-review[bot]" }),
    };
    const said =
      "fatal: unable to access 'https://github.example/acme/api.git/': SSL certificate problem";
    const exec: Exec = async () => ({ code: 128, stderr: `${said}\n` });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const ran = await runNextReview({
      db: s.host.db,
      platforms: [
        github({ host: GITHUB_COM, id: "self-hosted-app", secret: "test-client-secret" }),
      ],
      bots,
      publicUrl: ORIGIN,
      dailyCalls: 1000,
      exec,
      cli: "/opt/ocra/main.js",
    });

    expect(ran).toBe(true);
    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "review_run_failed",
        reason: "clone_failed",
        code: 128,
      }),
    );
    expect(JSON.stringify(logged.mock.calls)).not.toContain(said);
  });
});

it("requires both sharing and repository consent before a hosted review can schedule from test evidence", async () => {
  s = await graphServer(dir, "scheduled.db", "off", undefined, {
    bots: { githubApi: GITHUB_COM.api },
    workers: 0,
  });
  const me = await s.signIn(1);
  const jobs = scoped(s.host.db, me.account.id).autoReview;
  const id =
    (await jobs.enroll(
      { platform: "github", host: "github.com", platformRepoId: "11", fullName: "Octo/API" },
      100,
    )) ?? "";
  const toggle = (firstPass: boolean, headers = me.auth) =>
    s.call(`/api/auto-review/repos/${id}/first-pass`, {
      method: "PUT",
      headers,
      json: { firstPass },
    });
  const share = (enabled: boolean) =>
    s.call("/api/account/sharing", { method: "PUT", headers: me.auth, json: { enabled } });
  expect((await toggle(true)).status).toBe(403);
  expect((await share(true)).status).toBe(200);
  expect((await toggle(true, (await s.signIn(2)).auth)).status).toBe(404);
  expect(await jobs.permitsFirstPass(id)).toBe(false);
  expect(await (await toggle(true)).json()).toEqual({ firstPass: true });
  const bots: BotTokens = {
    forRepo: async () => ({ token: "ghs_bot", login: "ocra-review[bot]" }),
  };
  const seen: boolean[] = [];
  const exec: Exec = async (command, args, { env }) => {
    if (command === "git") {
      expect(env.OCRA_FIRST_PASS).toBeUndefined();
      await mkdir(join(args.at(-1) ?? "", ".git"), { recursive: true });
    } else seen.push(env.OCRA_FIRST_PASS === "1" && env.OCRA_SHARE_TEST_EVIDENCE === "1");
    return { code: 0 };
  };
  for (const n of [7, 8]) {
    await jobs.queue(id, n, C1, new Date());
    expect(
      await runNextReview({
        db: s.host.db,
        platforms: [github({ host: GITHUB_COM, id: "app", secret: "dummy" })],
        bots,
        publicUrl: ORIGIN,
        dailyCalls: 1000,
        exec,
        cli: "/opt/ocra/main.js",
      }),
    ).toBe(true);
    expect((await share(false)).status).toBe(200);
    await share(true);
    expect(await jobs.permitsFirstPass(id)).toBe(false);
  }
  expect(seen).toEqual([true, false]);
});
