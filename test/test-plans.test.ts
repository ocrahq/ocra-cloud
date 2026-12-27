import { beforeEach, expect, it } from "vitest";
import type { Row } from "../src/db/scoped.js";
import { scoped } from "../src/db/scoped.js";
import type { TestPlanView } from "../src/shared/index.js";
import {
  agentContext,
  assessHistory,
  nextInspection,
  summarizeTestFeedback,
} from "../src/shared/index.js";
import { feedbackHistory } from "../src/test-plan-history.js";
import { DAY } from "../src/time.js";
import { call, db, ORIGIN, resetDb, signIn, signInCli } from "./helpers.js";
import { rows } from "./table-rows.js";

beforeEach(resetDb);
const repository = "https://github.com/acme/app",
  head = "a".repeat(40),
  base = "b".repeat(40);
const evidence = {
  version: 1,
  baseSha: base,
  historyDepth: 6,
  suggestions: [
    { path: "a.test.ts", history: { source: "a.ts", commits: 2, lastSharedAgo: 1 } },
    { path: "other.test.ts", via: ["other.ts"] },
  ],
};
const body = {
  runId: "run1",
  repoHash: "b".repeat(64),
  source: "github",
  durationMs: 32,
  findings: { critical: 0, warning: 0, suggestion: 0 },
  findingList: [],
  pullRequest: { repository, number: 5, headSha: head, testEvidence: evidence },
};
const headers = { origin: ORIGIN };
async function setup() {
  const cli = await signInCli(1, "one");
  const web = await signIn(1, "one");
  const auth = web.auth;
  const post = async (json: unknown) =>
    (await (await call("/api/reviews", { method: "POST", auth: cli.auth, json })).json()) as {
      id: string;
      duplicate?: true;
    };
  const sharing = (enabled: boolean) =>
    call("/api/account/sharing", {
      method: "PUT",
      auth,
      headers,
      json: { enabled, deleteExisting: !enabled },
    });
  const get = async (path: string) =>
    (await (await call(path, { auth })).json()) as { plan: TestPlanView | null };
  const read = async (id: string) => (await get(`/api/reviews/${id}/tests`)).plan;
  const respond = (
    id: string,
    response: string,
    revision = 0,
    over: Record<string, unknown> = {},
  ) =>
    call(`/api/reviews/${id}/tests`, {
      method: "POST",
      auth,
      headers,
      json: { head, base, response, index: 0, revision, ...over },
    });
  return { web, post, sharing, read, respond, get };
}
it("commits the exact plan once, protects feedback with a revision, and undoes it", async () => {
  const { post, sharing, respond, read, get, web } = await setup();
  await sharing(true);
  const pair = await Promise.all([post(body), post(body)]);
  expect(pair.filter((r) => r.duplicate)).toHaveLength(1);
  const id = pair[0]?.id ?? "";
  expect(id).toBeTruthy();
  expect(await read(id)).toMatchObject({ evidence, revision: 0, decisions: [] });
  const query = new URLSearchParams({ repository, number: "5", head, base });
  expect((await get(`/api/reviews/tests/pull/current?${query}`)).plan?.reviewId).toBe(id);
  query.set("base", "d".repeat(40));
  expect((await get(`/api/reviews/tests/pull/current?${query}`)).plan).toBeNull();
  expect((await respond(id, "relevant", 0, { head: "wrong" })).status).toBe(409);
  expect((await respond(id, "relevant", 0, { index: 3 })).status).toBe(400);
  const attempts = await Promise.all([respond(id, "relevant"), respond(id, "unrelated")]);
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await read(id))?.decisions).toHaveLength(1);
  expect((await respond(id, "undo", 1, { index: 1 })).status).toBe(409);
  expect((await respond(id, "undo", 1)).status).toBe(200);
  expect(await read(id)).toMatchObject({ decisions: [], revision: 2 });
  expect(await post(body)).toEqual({ id, duplicate: true });
  expect((await read(id))?.revision).toBe(2);
  const other = await signIn(2, "two");
  expect(await (await call(`/api/reviews/${id}/tests`, { auth: other.auth })).json()).toEqual({
    plan: null,
  });
  await sharing(false);
  expect(await scoped(db, web.account.id).count("reviewTestPlans")).toBe(0);
});
it("does not store evidence without consent, shared findings or a valid projection", async () => {
  const { post, sharing, web } = await setup();
  await post(body);
  await sharing(true);
  await post({ ...body, runId: "missing", findingList: undefined });
  await post({
    ...body,
    runId: "invalid",
    pullRequest: { ...body.pullRequest, testEvidence: { ...evidence, version: 99 } },
  });
  expect(await scoped(db, web.account.id).count("reviewTestPlans")).toBe(0);
});
it("only carries an explicit vote to a freshly retrieved pair in another PR", async () => {
  const { post, sharing, read, respond } = await setup();
  await sharing(true);
  const first = await post(body);
  expect((await respond(first.id, "relevant")).status).toBe(200);
  const next = await post({
    ...body,
    runId: "next",
    pullRequest: { ...body.pullRequest, number: 6, headSha: "c".repeat(40) },
  });
  expect((await read(next.id))?.priorRelevant).toEqual([1, 0]);
  expect((await respond(first.id, "undo", 1)).status).toBe(200);
  expect((await read(next.id))?.priorRelevant).toEqual([0, 0]);
});
it("stops reusing a relationship after an explicit rejection and restores it after undo", async () => {
  const { post, sharing, read, respond, web } = await setup();
  await sharing(true);
  const add = (number: number, headSha: string, repo = repository) =>
    post({
      ...body,
      runId: `run-${number}`,
      pullRequest: { ...body.pullRequest, repository: repo, number, headSha },
    });
  const first = await post(body);
  await respond(first.id, "relevant");
  const second = await add(7, "c".repeat(40));
  expect((await respond(second.id, "outdated", 0, { head: "c".repeat(40) })).status).toBe(200);
  const third = await add(8, "d".repeat(40));
  const data = scoped(db, web.account.id);
  const snapshot = await data.findOne("reviewTestPlans", { reviewId: third.id });
  if (!snapshot) throw Error("missing snapshot");
  const prior = await data.listNewest("reviewTestPlans", 1, { repository }, snapshot.createdAt);
  expect(prior.map((p) => p.reviewId)).toEqual([second.id]);
  expect((await read(third.id))?.priorRelevant).toEqual([0, 0]);
  expect((await read(third.id))?.feedbackHistory).toEqual([
    { count: 0, stopped: { number: 7, response: "outdated" } },
    { count: 0 },
  ]);
  await respond(second.id, "undo", 1, { head: "c".repeat(40) });
  expect((await read(third.id))?.priorRelevant).toEqual([1, 0]);
  expect((await read(third.id))?.feedbackHistory).toEqual([{ count: 1, latest: 5 }, { count: 0 }]);
  expect(
    (await read((await add(9, "f".repeat(40), "https://github.com/acme/other")).id))?.priorRelevant,
  ).toEqual([0, 0]);
});

it("expires history, deduplicates repeated votes and rejects changed thresholds", () => {
  const at = 100 * DAY;
  const current: Row<"reviewTestPlans"> = {
    ...rows.reviewTestPlans("focus"),
    accountId: "one",
    createdAt: new Date(at),
    revision: 0,
  };
  const earlier: typeof current = {
    ...current,
    number: 9,
    head: "c".repeat(40),
    createdAt: new Date(at - 100),
    decisions: [{ at: at - 50, index: 0, response: "relevant" }],
  };
  expect(feedbackHistory(current, [earlier, earlier]).map((x) => x.count)).toEqual([1]);
  for (const change of [
    { createdAt: new Date(0) },
    { accountId: "two" },
    { number: current.number },
    { head: current.head },
    { decisions: [] },
    { decisions: [{ at: at + 1, index: 0, response: "relevant" as const }] },
  ]) {
    expect(feedbackHistory(current, [{ ...earlier, ...change }]).map((x) => x.count)).toEqual([0]);
  }
  const rule = (limit: number) => ({
    ...current.evidence,
    suggestions: [
      {
        path: "a.test.ts",
        rule: { kind: "line_limit" as const, source: "a.ts", lines: 480, limit },
      },
    ],
  });
  expect(
    feedbackHistory({ ...current, evidence: rule(500) }, [{ ...earlier, evidence: rule(450) }]).map(
      (x) => x.count,
    ),
  ).toEqual([0]);
});

it("breaks ties between a confirmation and a veto conservatively", () => {
  const yes = { number: 1, head: "a", response: "relevant" as const, at: 1 };
  const no = { number: 2, head: "b", response: "outdated" as const, at: 1 };
  for (const votes of [
    [yes, no],
    [no, yes],
  ])
    expect(summarizeTestFeedback(votes)).toEqual({
      count: 0,
      stopped: { number: 2, response: "outdated" },
    });
});

it("resets a changed chain even when the endpoint or another signal survives", () => {
  const at = 100 * DAY;
  const row = rows.reviewTestPlans("focus");
  const item = {
    path: "a.test.ts",
    via: ["b.ts", "a.ts"],
    history: { source: "a.ts", commits: 2, lastSharedAgo: 1 },
  };
  const current: Row<"reviewTestPlans"> = {
    ...row,
    revision: 0,
    accountId: "one",
    number: 10,
    head: "a".repeat(40),
    createdAt: new Date(at),
    evidence: { ...row.evidence, suggestions: [item] },
  };
  const earlier = {
    ...current,
    number: 8,
    head: "b".repeat(40),
    createdAt: new Date(at - 300),
    decisions: [{ index: 0, at: at - 200, response: "relevant" as const }],
  };
  const changed = {
    ...earlier,
    number: 9,
    head: "c".repeat(40),
    createdAt: new Date(at - 100),
    decisions: [],
    evidence: { ...row.evidence, suggestions: [{ ...item, via: ["c.ts", "a.ts"] }] },
  };
  const otherTarget = {
    ...changed,
    evidence: {
      ...row.evidence,
      suggestions: [{ path: item.path, via: ["b.ts", "different.ts"] }],
    },
  };
  expect(feedbackHistory(current, [earlier, otherTarget])).toEqual([{ count: 1, latest: 8 }]);
  expect(feedbackHistory(current, [{ ...earlier, evidence: otherTarget.evidence }])).toEqual([
    { count: 0 },
  ]);
  expect(feedbackHistory(current, [earlier, changed])[0]?.count).toBe(0);
  expect(
    feedbackHistory(current, [
      { ...changed, decisions: [{ index: 0, response: "relevant", at: at - 50 }] },
    ])[0]?.count,
  ).toBe(0);
  expect(
    feedbackHistory(current, [{ ...earlier, createdAt: new Date(at - 91 * DAY) }])[0],
  ).toMatchObject({ count: 0, reset: { reason: "expired" } });
  expect(
    feedbackHistory(current, [
      {
        ...earlier,
        evidence: {
          ...row.evidence,
          suggestions: [{ ...item, history: { ...item.history, commits: 3 } }],
        },
      },
    ])[0]?.count,
  ).toBe(1);
});

it("restarts support after a break without resurrecting a late vote or expiring day 90", () => {
  const vote = {
    number: 1,
    head: "a",
    created: 1,
    ageDays: 90,
    changed: false,
    decision: { at: 8, response: "relevant" as const },
  };
  expect(assessHistory([vote])).toEqual({ count: 1, latest: 1 });
  const reset = {
    ...vote,
    number: 2,
    head: "b",
    created: 2,
    ageDays: 2,
    changed: true,
    decision: undefined,
  };
  const next = {
    ...vote,
    number: 3,
    head: "c",
    created: 3,
    ageDays: 1,
    decision: { ...vote.decision, at: 4 },
  };
  for (const entries of [
    [vote, reset, next],
    [next, vote, reset],
  ]) {
    expect(assessHistory(entries)).toEqual({
      count: 1,
      latest: 3,
      reset: { number: 2, reason: "changed" },
    });
  }
});

it("keeps co-edits provisional and resolves uncertainty before repeated confirmations", () => {
  const item = { structural: true, reviewed: false, summary: { count: 2, latest: 11 } };
  const checks = [
    item,
    { ...item, summary: { count: 1, latest: 10 } },
    { ...item, summary: { count: 0 } },
    { ...item, structural: false },
  ];
  expect(nextInspection(checks)?.index).toBe(0);
  for (const mode of ["history", "fresh", "once", "repeated"]) {
    const choice = nextInspection(checks, true);
    expect(choice?.mode).toBe(mode);
    const check = choice && checks[choice.index];
    if (check) check.reviewed = true;
  }
  expect(nextInspection(checks)).toBeUndefined();
});

it("projects scoped knowledge, carries support, explains a veto and honors revocation", async () => {
  const { sharing, post, respond, web } = await setup();
  const get = async (auth = web.auth, query = "") =>
    (await call(`/api/insights/knowledge?days=30${query}`, { auth })).json() as Promise<
      import("../src/shared/index.js").KnowledgeView
    >;
  await sharing(true);
  const first = await post(body);
  await respond(first.id, "relevant");
  const secondHead = "d".repeat(40);
  const second = await post({
    ...body,
    runId: "second",
    pullRequest: { ...body.pullRequest, headSha: secondHead, number: 6 },
  });
  const info = await get();
  expect(info.repository).toBe(repository);
  expect(info.entries.map((e) => e.state)).toEqual(["reused", "unrated", "confirmed", "unrated"]);
  expect(info.entries[0]).toMatchObject({
    test: "a.test.ts",
    sources: ["a.ts"],
    history: { count: 1, latest: 5 },
  });
  expect(JSON.stringify(info)).not.toContain(secondHead);
  expect((await get(web.auth, "&repo=unrelated")).entries).toEqual([]);
  const other = await signIn(2, "two");
  expect((await get(other.auth)).repositories).toEqual([]);
  await respond(second.id, "outdated", 0, { head: secondHead });
  expect((await get()).entries[0]?.state).toBe("stopped");
  await respond(second.id, "undo", 1, { head: secondHead });
  expect((await get()).entries[0]?.state).toBe("reused");
  await sharing(false);
  expect((await get()).entries).toEqual([]);
});

it("allows only repeated structural evidence into the offline context preview", () => {
  const supported = { count: 2, latest: 4 };
  expect(agentContext(supported, true, null)).toBe("eligible");
  expect(agentContext(supported, false, null)).toBe("history");
  expect(agentContext(supported, true, "outdated")).toBe("blocked");
  expect(agentContext({ count: 1, latest: 3 }, true, "relevant")).toBe("insufficient");
  expect(
    agentContext({ count: 0, reset: { reason: "changed", number: 2 } }, true, "relevant"),
  ).toBe("blocked");
});
