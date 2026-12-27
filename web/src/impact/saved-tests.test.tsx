import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { TestPlanView } from "../../../src/shared/index.js";
import { clearCache } from "../cache.js";
import { SavedTests } from "./saved-tests.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearCache();
});
const head = "a".repeat(40),
  base = "b".repeat(40);
const plan: TestPlanView = {
  head,
  reviewId: "r",
  number: 4,
  repository: "https://github.com/acme/app",
  revision: 0,
  decisions: [],
  priorRelevant: [2],
  evidence: {
    version: 1,
    historyDepth: 12,
    baseSha: base,
    suggestions: [
      {
        path: "test/login.test.ts",
        via: ["auth.ts"],
        history: { source: "auth.ts", commits: 3, lastSharedAgo: 2 },
        rule: { kind: "line_limit", source: "auth.ts", limit: 500, lines: 496 },
      },
    ],
  },
};
const show = () => render(<SavedTests head={head} path="/reviews/r/tests" />);
it("reopens feedback from the server and undoes it at the observed revision", async () => {
  let saved = plan;
  const writes: unknown[] = [];
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    if (init.method === "POST") {
      const body = JSON.parse(String(init.body));
      writes.push(body);
      saved = {
        ...saved,
        revision: saved.revision + 1,
        decisions:
          body.response === "undo" ? [] : [{ at: 10, index: body.index, response: body.response }],
      };
    }
    return Response.json({ plan: saved });
  });
  const onFeedback = vi.fn();
  const mounted = () =>
    render(<SavedTests head={head} path="/reviews/r/tests" onFeedback={onFeedback} />);
  const first = mounted();
  fireEvent.click(await screen.findByText("login.test.ts"));
  expect(screen.getByText(/in 3 of 12 commits/)).toBeTruthy();
  expect(screen.getByText(/2 earlier PRs/)).toBeTruthy();
  const choice = screen.getByRole("button", { name: "Relevant" });
  choice.focus();
  fireEvent.click(choice);
  await screen.findByText("Undo");
  expect(document.activeElement).toBe(screen.getByText("login.test.ts").closest("summary"));
  first.unmount();
  await clearCache();
  mounted();
  fireEvent.click(await screen.findByText("Undo"));
  await screen.findByText("Relevant");
  expect(onFeedback).toHaveBeenCalledTimes(2);
  expect(writes).toEqual([
    { head, base, index: 0, response: "relevant", revision: 0 },
    { head, base, index: 0, response: "undo", revision: 1 },
  ]);
});
it("reloads a conflicting vote without claiming it was saved", async () => {
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) =>
    init.method === "POST"
      ? Response.json({ error: "stale" }, { status: 409 })
      : Response.json({ plan }),
  );
  show();
  fireEvent.click(await screen.findByText("login.test.ts"));
  fireEvent.click(screen.getByText("Outdated"));
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText("Undo")).toBeNull();
});
it("explains a break in prior confirmations without treating it as a verdict", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      plan: {
        ...plan,
        priorRelevant: [0],
        feedbackHistory: [{ count: 0, stopped: { number: 42, response: "outdated" } }],
      },
    }),
  );
  show();
  fireEvent.click(await screen.findByText("login.test.ts"));
  expect(screen.getByText(/stop at #42/)).toBeTruthy();
  expect(screen.getByText(/does not change the verdict/)).toBeTruthy();
  expect(screen.queryByText(/earlier PRs/)).toBeNull();
});

it("opens the weakest unchecked suggestion and advances after feedback without moving rows", async () => {
  const current = {
    ...plan,
    evidence: {
      ...plan.evidence,
      suggestions: [
        ...plan.evidence.suggestions,
        { path: "test/cart.test.ts", history: { source: "cart.ts", commits: 2, lastSharedAgo: 1 } },
        { path: "test/search.test.ts", via: ["search.ts"] },
      ],
    },
    feedbackHistory: [
      { count: 2, latest: 3 },
      { count: 0 },
      { count: 0, reset: { number: 2, reason: "changed" } },
    ],
  };
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) =>
    Response.json({
      plan:
        init.method === "POST"
          ? { ...current, revision: 1, decisions: [{ index: 2, at: 1, response: "relevant" }] }
          : current,
    }),
  );
  show();
  const next = await screen.findByRole("button", { name: "Inspect next" });
  fireEvent.click(next);
  const rows = screen.getByRole("list").querySelectorAll("details");
  expect(rows.item(2).open).toBe(true);
  expect(document.activeElement).toBe(rows.item(2).querySelector("summary"));
  fireEvent.click(within(rows.item(2)).getByRole("button", { name: "Relevant" }));
  await screen.findByText("Undo");
  expect(screen.getByText("test/login.test.ts", { selector: "p" })).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "Weak evidence first" }));
  fireEvent.click(next);
  expect(rows.item(1).open).toBe(true);
  expect(rows.item(0).open).toBe(false);
  expect(rows.item(0).textContent).toContain("login.test.ts");
});

it.each([1, 3])("opens the test behind an initial task queued from position %s", async (from) => {
  const scheduled = {
    ...plan,
    evidence: {
      ...plan.evidence,
      suggestions: [{ path: "other.test.ts", via: ["other.ts"] }, ...plan.evidence.suggestions],
      firstPass: { index: 1, confirmations: 4, from, tasks: 5 },
    },
  };
  vi.stubGlobal("fetch", async () => Response.json({ plan: scheduled }));
  show();
  const queue = await screen.findByRole("region", { name: "Initial review queue" });
  expect(queue.textContent).toContain(from === 1 ? "Already first" : "Moved #3 → #1");
  expect(queue.textContent).toContain("5 tasks");
  expect(queue.textContent).not.toMatch(/first batch|slots/i);
  expect(queue.textContent).toContain("auth.ts");
  expect(queue.textContent).toContain("test/login.test.ts");
  expect(queue.textContent).toContain("4 earlier PRs");
  fireEvent.click(within(queue).getByRole("button", { name: "Show supporting test" }));
  const rows = screen.getByRole("list").querySelectorAll("details");
  expect(rows.item(1).open).toBe(true);
  expect(rows.item(0).open).toBe(false);
  expect(document.activeElement).toBe(rows.item(1).querySelector("summary"));
});

it("does not infer a priority change from support without a scheduling record", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ plan: { ...plan, feedbackHistory: [{ count: 3, latest: 27 }] } }),
  );
  show();
  expect(await screen.findByText(/No initial queue decision recorded/)).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Initial review queue" })).toBeNull();
});

it("names the line rule behind a one-task receipt without claiming a move", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      plan: {
        ...plan,
        evidence: {
          ...plan.evidence,
          suggestions: [
            {
              path: "guard.test.ts",
              rule: { source: "auth.ts", kind: "line_limit", lines: 496, limit: 500 },
            },
          ],
          firstPass: { index: 0, confirmations: 2, from: 1, tasks: 1 },
        },
      },
    }),
  );
  show();
  const queue = await screen.findByRole("region", { name: "Initial review queue" });
  expect(queue.textContent).toContain("Already first · 1 task");
  expect(queue.textContent).not.toContain("1 tasks");
  expect(queue.textContent).toContain("500-line limit");
  expect(queue.textContent).not.toMatch(/import|moved/i);
});

it("explains the limit of co-edits and links to priority settings without a receipt", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      plan: {
        ...plan,
        evidence: {
          ...plan.evidence,
          suggestions: [
            { path: "cart.test.ts", history: { source: "cart.ts", commits: 2, lastSharedAgo: 1 } },
          ],
        },
      },
    }),
  );
  show();
  fireEvent.click(await screen.findByText("cart.test.ts", { selector: "summary span" }));
  expect(screen.getByText(/Co-edits alone cannot move/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Set up priority" }).getAttribute("href")).toBe(
    "/settings?focus=priority",
  );
});

it.each([
  [1, 2, "was already first"],
  [2, 2, "was already in the first batch"],
  [3, 2, "entered the first batch"],
  [2, 1, "entered the first batch"],
] as const)("distinguishes queue position %i with %i slots", async (from, slots, outcome) => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      plan: {
        ...plan,
        evidence: {
          ...plan.evidence,
          firstPass: { index: 0, confirmations: 2, from, slots, tasks: 4 },
        },
      },
    }),
  );
  show();
  const queue = await screen.findByRole("region", { name: "Initial review queue" });
  expect(queue.textContent).toContain(from === 1 ? "Already first" : `Moved #${from} → #1`);
  expect(queue.textContent).toContain(`auth.ts ${outcome}`);
  expect(queue.textContent).toContain(slots === 1 ? "1 slot" : "2 slots");
  expect(queue.textContent).toContain("task preparation");
  expect(queue.textContent).toContain("model calls");
});
