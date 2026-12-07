import { mkdtemp, rm } from "node:fs/promises";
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
