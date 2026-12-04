import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { skipText } from "../src/auto-review/skip-note.js";
import { hmacHex } from "../src/crypto.js";
import { runnerSeen } from "../src/db/review-runners.js";
import { scoped } from "../src/db/scoped.js";
import { call, db, request, resetDb, signIn } from "./helpers.js";

// A pull request that opens without a review says why on the pull request,
// once: a draft, or a rule that skips it. A push to it later stays quiet.

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());

const SECRET = "review-skip-secret";
const repository = { id: 11, full_name: "octo/api" };
const pull = (over: Record<string, unknown> = {}) => ({
  head: { sha: "a".repeat(40) },
  title: "feat: parser",
  user: { login: "mona" },
  base: { ref: "main" },
  ...over,
});

const appWith = (remote: boolean) =>
  createApp({
    openDb: (e: Env) => drizzle(e.DB),
    clientAddress: () => "192.0.2.1",
    githubWebhookSecret: SECRET,
    autoReview: remote ? { kick: () => {}, remote: true } : { kick: () => {} },
    bots: { forRepo: async () => ({ token: "ghs_bot", login: "ocra-review[bot]" }) },
  });
const local = appWith(false);

async function deliver(payload: unknown, app = local) {
  const body = JSON.stringify(payload);
  const ctx = createExecutionContext();
  const res = await app.fetch(
    request("/api/webhooks/github", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "x-github-event": "pull_request",
        "x-github-delivery": crypto.randomUUID(),
        "x-hub-signature-256": `sha256=${await hmacHex(SECRET, body)}`,
      },
    }),
    env,
    ctx,
  );
  await res.text();
  await waitOnExecutionContext(ctx);
  return res.status;
}

async function setUp(over: { automatic?: boolean } = {}) {
  const me = await signIn(42, "octo");
  await scoped(db, me.account.id).insert("reviewRepos", {
    platform: "github",
    host: "github.com",
    platformRepoId: "11",
    fullName: "octo/api",
    ...over,
  });
  const comments: { path: string; body: string }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = new Request(input, init);
    const path = new URL(req.url).pathname;
    if (req.method === "POST" && path.endsWith("/comments")) {
      comments.push({ path, body: ((await req.json()) as { body: string }).body });
      return Response.json({ id: 1 }, { status: 201 });
    }
    return Response.json({});
  });
  return { me, comments };
}

describe("a pull request opened without a review", () => {
  it("says on a draft that it waits until ready, once", async () => {
    const { comments } = await setUp();
    expect(
      await deliver({
        action: "opened",
        number: 7,
        pull_request: pull({ draft: true }),
        repository,
      }),
    ).toBe(202);
    await deliver({
      action: "synchronize",
      number: 7,
      pull_request: pull({ draft: true, head: { sha: "b".repeat(40) } }),
      repository,
    });
    expect(comments).toEqual([
      { path: "/repos/octo/api/issues/7/comments", body: expect.stringContaining("marked ready") },
    ]);
  });

  it("says a rule skipped it, and names where the rules are", async () => {
    const { me, comments } = await setUp();
    const added = await call("/api/automations/rules", {
      method: "POST",
      auth: me.auth,
      json: {
        name: "no bots",
        trigger: "queued",
        conditions: {},
        actions: [{ kind: "skip_review" }],
      },
    });
    expect(added.status).toBe(200);
    await deliver({ action: "opened", number: 8, pull_request: pull(), repository });
    expect(comments.map((c) => c.body)).toEqual([expect.stringContaining("automation rule")]);
    expect(comments[0]?.body).toContain("/automations)");
  });

  it("stays quiet where auto review is off", async () => {
    const { comments } = await setUp({ automatic: false });
    await deliver({ action: "opened", number: 9, pull_request: pull({ draft: true }), repository });
    expect(comments).toEqual([]);
  });

  it("says a queued review waits while no runner is online, once it opens", async () => {
    const { comments } = await setUp();
    const remote = appWith(true);
    await deliver({ action: "opened", number: 10, pull_request: pull(), repository }, remote);
    await deliver(
      {
        action: "synchronize",
        number: 10,
        pull_request: pull({ head: { sha: "c".repeat(40) } }),
        repository,
      },
      remote,
    );
    expect(comments.map((c) => c.body)).toEqual([
      expect.stringContaining("no review runner is online"),
    ]);

    await runnerSeen(db, "mini", "0.30.0", new Date());
    await deliver({ action: "opened", number: 11, pull_request: pull(), repository }, remote);
    expect(comments).toHaveLength(1);
  });

  it("tells how to review it now", () => {
    for (const skip of ["draft", "rule"] as const) {
      expect(skipText(skip, "https://app.example")).toContain("`@ocra-cloud review`");
    }
  });
});
