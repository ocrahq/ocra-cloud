import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { scoped } from "../src/db/scoped.js";
import { serverGraphs } from "../src/node/runner-graphs.js";
import { GITHUB_COM } from "../src/platforms/github-host.js";
import type { ImpactView } from "../src/shared/index.js";
import { C1, C2 } from "./graph-fakes.js";
import { graphServer, ORIGIN, type Server } from "./graph-server.js";

// Code graphs on a Node server whose reviews a remote runner runs: the server
// builds the graphs, and the runner reads them and leaves each review's impact.

const TOKEN = "runner-token-of-at-least-32-characters";

const view: ImpactView = {
  pull: { base: C1, head: C2, files: 1, truncated: false, unread: 0 },
  graph: { commit: C1, current: true, truncated: false, files: 2 },
  build: null,
  symbols: [],
  more: 0,
};

let dir: string;
let n = 0;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "ocra-node-runner-graphs-"));
});
afterAll(() => rm(dir, { recursive: true, force: true }));

let s: Server;
let accountId: string;
let auth: Record<string, string>;
let repoId: string;
beforeEach(async () => {
  s = await graphServer(dir, `node-runner-${n++}.db`, "keep", undefined, {
    bots: { githubApi: GITHUB_COM.api },
    tokens: { forRepo: async () => ({ token: "ghs_bot", login: "ocra-review[bot]" }) },
    workers: 0,
    runnerToken: TOKEN,
  });
  const me = await s.signIn(1);
  accountId = me.account.id;
  auth = me.auth;
  repoId =
    (await scoped(s.host.db, accountId).graphs.addRepo(
      {
        platform: "github",
        host: "github.com",
        platformRepoId: "11",
        fullName: "Octo/API",
        branch: "main",
        webhookSecretHash: null,
        consentedAt: null,
      },
      5,
    )) ?? "";
});
afterEach(() => s.host.close());

const runner = () =>
  serverGraphs(ORIGIN, TOKEN, async (input, init) =>
    s.host.fetch(new Request(String(input), init)),
  );

describe("a remote runner of a Node server that builds its own graphs", () => {
  it("leaves a review's impact, which the console shows while the server has no graph", async () => {
    await runner().keepImpact(accountId, repoId, 7, view);
    const res = await s.call(`/api/graphs/repos/${repoId}/impact?pull=7`, { headers: auth });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(view);
  });

  it("is never given a build to upload", async () => {
    const res = await s.call("/api/runner/graphs/builds/b1", {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}` },
      json: { accountId, attempts: 1, failure: "build_failed" },
    });
    expect(res.status).toBe(404);
  });
});
