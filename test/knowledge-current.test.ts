import { beforeEach, expect, it } from "vitest";
import { scoped } from "../src/db/scoped.js";
import type { KnowledgeView, TestPlanView } from "../src/shared/index.js";
import { askFocus } from "../src/test-plan-history.js";
import { DAY } from "../src/time.js";
import { call, db, resetDb, signIn } from "./helpers.js";
import { rows } from "./table-rows.js";

beforeEach(resetDb);
const repository = "https://github.com/octo/api";
const base = "a".repeat(40);
const source = { path: "one.test.ts", via: ["one.ts"] };
type Evidence = TestPlanView["evidence"];

async function fixture() {
  const { account, auth } = await signIn(1, "one");
  const data = scoped(db, account.id);
  await data.setSharing(true);
  const now = Date.now();
  async function add(
    number: number,
    days: number,
    {
      suggestions = [source],
      confirmed = [],
      firstPass,
    }: {
      suggestions?: Evidence["suggestions"];
      confirmed?: number[];
      firstPass?: Evidence["firstPass"];
    } = {},
  ) {
    const head = number.toString(16).padStart(40, "0");
    const reviewId = await data.insert("reviews", {
      ...rows.reviews(`${number}-${days}`),
      prRepository: repository,
      prNumber: number,
      prHeadSha: head,
    });
    const at = now - days * DAY;
    const id = await data.insert("reviewTestPlans", {
      reviewId,
      repository,
      head,
      number,
      base,
      createdAt: new Date(at),
      evidence: {
        suggestions,
        baseSha: base,
        version: 1,
        historyDepth: 10,
        ...(firstPass ? { firstPass } : {}),
      },
      decisions: confirmed.map((index) => ({ at: at + 1, index, response: "relevant" })),
    });
    return { id, reviewId };
  }
  async function current(reviewId: string) {
    const view = (await (
      await call("/api/insights/knowledge?days=30", { auth })
    ).json()) as KnowledgeView;
    const chat = (await (await call(`/api/reviews/${reviewId}/chat`, { auth })).json()) as {
      focus?: { source: string; count: number };
    };
    const short = await call(`/api/reviews/${reviewId}/chat?only=focus`, { auth });
    expect(await short.json()).toEqual(chat.focus ? { focus: chat.focus } : {});
    return { entries: view.entries.filter((e) => e.reviewId === reviewId), focus: chat.focus };
  }
  return { add, data, current, now, auth };
}

it("keeps the dispatch receipt but reflects a later veto and its undo when asking today", async () => {
  const { add, data, current, now } = await fixture();
  const one = await add(1, 6, { confirmed: [0] });
  const two = await add(2, 5, { confirmed: [0] });
  const firstPass = { index: 0, confirmations: 2, slots: 1, tasks: 3, from: 3 };
  const { reviewId } = await add(3, 3, { firstPass });
  const newer = await add(4, 2);
  await data.update("reviewTestPlans", newer.id, {
    decisions: [{ index: 0, at: now, response: "outdated" }],
  });
  const stopped = await current(reviewId);
  expect(stopped.focus).toBeUndefined();
  expect(stopped.entries[0]?.preview).toBe("blocked");
  expect(stopped.entries[0]).toMatchObject({
    state: "reused",
    history: { count: 2 },
    firstPass,
    current: { status: "rejected", number: 4, confirmations: 0 },
  });
  await data.update("reviewTestPlans", newer.id, { decisions: [] });
  const restored = await current(reviewId);
  expect(restored.focus).toEqual({ source: "one.ts", count: 2 });
  expect(restored.entries[0]?.current).toEqual({
    status: "preferred",
    confirmations: 2,
    support: [
      {
        number: 2,
        target: { reviewId: two.reviewId, suggestionIndex: 0 },
        expiresAt: new Date(now + 85 * DAY + 1).toISOString(),
      },
      {
        number: 1,
        target: { reviewId: one.reviewId, suggestionIndex: 0 },
        expiresAt: new Date(now + 84 * DAY + 1).toISOString(),
      },
    ],
  });
  await add(5, 1, { suggestions: [{ ...source, via: ["new.ts", "one.ts"] }] });
  const changed = await current(reviewId);
  expect(changed.focus).toBeUndefined();
  expect(changed.entries[0]?.current).toEqual({ status: "changed", number: 5, confirmations: 0 });
});

it("expires prior confirmations since the original review, including those outside the displayed period", async () => {
  const { add, current } = await fixture();
  await add(1, 95, { confirmed: [0] });
  await add(2, 91, { confirmed: [0] });
  const { reviewId } = await add(3, 10);
  const { entries, focus } = await current(reviewId);
  expect(focus).toBeUndefined();
  expect(entries[0]?.preview).toBe("blocked");
  expect(entries[0]).toMatchObject({
    history: { count: 2 },
    current: { status: "expired", number: 2, confirmations: 0 },
  });
});

it("ranks one Ask candidate, keeps tie order, and never chooses a conflicting target", async () => {
  const { add, current } = await fixture();
  const history = { source: "b.ts", commits: 1, lastSharedAgo: 0 };
  const suggestions = [
    source,
    { path: "two.test.ts", via: ["two.ts"] },
    { path: "multi.test.ts", via: ["x.ts"], history },
  ];
  for (const n of [1, 2]) await add(n, 6 - n, { suggestions, confirmed: [0, 1, 2] });
  const { reviewId } = await add(3, 3, { suggestions });
  const { entries, focus } = await current(reviewId);
  expect(focus).toEqual({ source: "one.ts", count: 2 });
  expect(entries[2]?.preview).not.toBe("eligible");
  expect(entries.map((e) => e.suggestionIndex)).toEqual([0, 1, 2]);
  expect(entries.map((e) => e.current?.status)).toEqual(["preferred", "alternate", "ambiguous"]);
  await add(4, 2, { suggestions, confirmed: [1] });
  const later = await current(reviewId);
  expect(later.focus).toEqual(focus);
  expect(later.entries[1]?.current?.confirmations).toBe(2);
});

it("does not claim support that Ask can no longer see in the active repository window", async () => {
  const { add, current } = await fixture();
  for (const n of [1, 2]) await add(n, 8 - n, { confirmed: [0] });
  for (let n = 3; n <= 51; n++)
    await add(n, 5 - n / 100, { suggestions: [{ path: "extra.test.ts", via: ["x.ts"] }] });
  const { reviewId } = await add(52, 1);
  const { entries, focus } = await current(reviewId);
  expect(entries[0]?.history.count).toBe(1);
  expect(focus).toBeUndefined();
  expect(entries[0]?.current).toEqual({ status: "insufficient", confirmations: 1 });
});

it("uses the bound history on both the review and Insights", async () => {
  const { add, data, current, auth } = await fixture();
  await add(1, 7, { confirmed: [0] });
  const wrong = await add(2, 6, { confirmed: [0] });
  await data.update("reviews", wrong.reviewId, { prHeadSha: "d".repeat(40) });
  const detached = await add(3, 5, { confirmed: [0] });
  await data.update("reviewTestPlans", detached.id, { base: "e".repeat(40) });
  const review = await add(4, 4);
  const { entries, focus } = await current(review.reviewId);
  const result = (await (await call(`/api/reviews/${review.reviewId}/tests`, { auth })).json()) as {
    plan: TestPlanView;
  };
  expect(focus).toBeUndefined();
  expect(entries[0]?.history.count).toBe(1);
  expect(result.plan.priorRelevant).toEqual([1]);
});
it("preserves a later veto even if that record cannot contribute support", async () => {
  const { add, data, current, now } = await fixture();
  for (const n of [1, 2]) await add(n, 6 - n, { confirmed: [0] });
  const review = await add(3, 2);
  const veto = await add(4, 1);
  await data.update("reviewTestPlans", veto.id, {
    base: "c".repeat(40),
    decisions: [{ index: 0, at: now, response: "unrelated" }],
  });
  const { entries, focus } = await current(review.reviewId);
  expect(focus).toBeUndefined();
  expect(entries[0]?.current?.status).toBe("rejected");
});
it("keeps history at the review date when newer plans displace older votes from Ask", async () => {
  const { add, current } = await fixture();
  for (const n of [1, 2]) await add(n, 8 - n, { confirmed: [0] });
  for (let n = 3; n <= 50; n++)
    await add(n, 5 - n / 100, { suggestions: [{ path: "extra.test.ts", via: ["x.ts"] }] });
  const review = await add(51, 2);
  expect((await current(review.reviewId)).focus?.count).toBe(2);
  await add(52, 1);
  const { entries, focus } = await current(review.reviewId);
  expect(entries[0]?.history.count).toBe(2);
  expect(focus).toBeUndefined();
  expect(entries[0]?.current).toEqual({ status: "insufficient", confirmations: 1 });
});

it("uses the current votes if a rejection arrives between the plan lookup and the bound read", async () => {
  const { add, data, now } = await fixture();
  for (const n of [1, 2]) await add(n, 7 - n, { confirmed: [0] });
  const target = await add(3, 2);
  const stale = await data.get("reviewTestPlans", target.id);
  if (!stale) throw new Error("missing test plan");
  const before = await data.knowledge.snapshots(repository, 51);
  expect(askFocus(stale, before, now).choice?.count).toBe(2);
  await data.update("reviewTestPlans", target.id, {
    decisions: [{ index: 0, at: now, response: "outdated" }],
  });
  const live = await data.knowledge.snapshots(repository, 51);
  expect(askFocus(stale, live, now).choice).toBeUndefined();
});

it("keeps the exact 90-day boundary and falls back to the next candidate after a veto", async () => {
  const { add, now, data } = await fixture();
  const suggestions = [source, { path: "b.test.ts", via: ["b.ts"] }];
  for (const n of [1, 2]) await add(n, 91 - n, { suggestions, confirmed: [0, 1] });
  const target = await add(3, 2, { suggestions });
  const rows = await data.knowledge.snapshots(repository, 51);
  const latest = rows[0];
  if (!latest) throw new Error("missing test plan");
  expect(askFocus(latest, rows, now).choice?.source).toBe("one.ts");
  expect(askFocus(latest, rows, now + 1).choice).toBeUndefined();
  await add(4, 1, { suggestions, confirmed: [0, 1] });
  await data.update("reviewTestPlans", target.id, {
    decisions: [{ index: 0, at: now, response: "unrelated" }],
  });
  const view = askFocus(latest, await data.knowledge.snapshots(repository, 51), now);
  expect(view.choice).toEqual({ source: "b.ts", count: 2, index: 1 });
  expect(view.current.map((c) => c.status)).toEqual(["rejected", "preferred"]);
});

it("a rerun cannot skip an earlier veto or changed import on that PR or head", async () => {
  const { add, now, data } = await fixture();
  for (const n of [1, 2]) await add(n, 9 - n, { confirmed: [0] });
  await add(3, 5);
  await add(4, 1);
  const [plan, prior, ...older] = await data.knowledge.snapshots(repository, 51);
  if (!plan || !prior) throw new Error("missing plans");
  for (const same of [{ number: plan.number }, { head: plan.head }]) {
    const previous = { ...prior, ...same };
    for (const response of ["outdated", "unrelated", "relevant"] as const) {
      const decisions = [{ index: 0, response, at: previous.createdAt.getTime() + 1 }];
      const revised = { ...previous, decisions };
      const result = askFocus(plan, [plan, revised, ...older], now);
      expect(result.current[0]?.status).toBe(response === "relevant" ? "preferred" : "rejected");
      expect(result.choice?.count).toBe(response === "relevant" ? 2 : undefined);
    }
    const changed = {
      ...previous,
      evidence: { ...prior.evidence, suggestions: [{ ...source, via: ["helper.ts", "one.ts"] }] },
    };
    expect(askFocus(plan, [plan, changed, ...older], now).current[0]?.status).toBe("changed");
    expect(askFocus(plan, [plan, previous, ...older], now).choice?.count).toBe(2);
  }
});

it("traces only two counted votes and dates the window from the snapshot, even for late feedback", async () => {
  const { add, now, current, data } = await fixture();
  // The late vote is on the original review, outside the display window.
  // A newer run of PR #1 puts the same test at another position.
  const first = await add(1, 85, {
    suggestions: [{ path: "other.test.ts", via: ["other.ts"] }, source],
  });
  await add(1, 14, { confirmed: [0] });
  await add(2, 12, { confirmed: [0] });
  const third = await add(3, 8, { confirmed: [0] });
  await data.update("reviewTestPlans", first.id, {
    decisions: [{ index: 1, at: now - 6 * DAY, response: "relevant" }],
  });
  const { reviewId } = await add(4, 2);
  const { entries, focus } = await current(reviewId);
  expect(focus).toEqual({ source: "one.ts", count: 3 });
  expect(entries[0]?.current).toEqual({
    status: "preferred",
    confirmations: 3,
    support: [
      {
        number: 1,
        target: { reviewId: first.reviewId, suggestionIndex: 1 },
        expiresAt: new Date(now + 5 * DAY + 1).toISOString(),
      },
      {
        number: 3,
        target: { reviewId: third.reviewId, suggestionIndex: 0 },
        expiresAt: new Date(now + 82 * DAY + 1).toISOString(),
      },
    ],
  });
});
