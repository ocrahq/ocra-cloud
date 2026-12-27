import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { clearCache } from "../cache.js";
import { date } from "../format.js";
import { KnowledgeList, KnowledgeSection } from "./knowledge.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearCache();
});
it("filters by state, links the originating review and hides the last repository while switching", async () => {
  const row = {
    sources: ["src.ts"],
    test: "src.test.ts",
    reviewId: "rev",
    number: 4,
    response: null,
    history: { count: 2, latest: 2 },
    state: "reused",
    preview: "eligible",
  };
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json({
      repositories: ["a", "b"],
      repository: url.includes("repo=b") ? "b" : "a",
      plans: 1,
      entries: url.includes("repo=b") ? [] : [row],
    }),
  );
  render(<KnowledgeSection days={30} />);
  fireEvent.click(await screen.findByText("src.test.ts"));
  expect((await screen.findByRole("link", { name: "Open review #4" })).getAttribute("href")).toBe(
    "/reviews/rev",
  );
  expect(screen.getByText(/Repeated support/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /Stopped/ }));
  expect(screen.queryByText("src.test.ts")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Reused/ }));
  expect(screen.getByText("src.test.ts")).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "b" } });
  expect(screen.queryByText("src.test.ts")).toBeNull();
  await screen.findByRole("combobox");
  expect(screen.queryByText("src.test.ts")).toBeNull();
});

it("keeps stops and renewed support visible across state filters, excluding unrelated sources", async () => {
  const rows = ["confirmed", "stopped", "confirmed", "unrated"].map((state, i) => ({
    state,
    number: 4 - i,
    reviewId: String(i),
    test: "same.ts",
    sources: [i === 3 ? "else.ts" : "a.ts"],
    response: state === "confirmed" ? "relevant" : null,
    history: i === 1 ? { count: 0, reset: { number: 2, reason: "changed" } } : { count: 0 },
    preview: "blocked",
  }));
  vi.stubGlobal("fetch", async () =>
    Response.json({ repositories: ["a"], repository: "a", plans: 4, entries: rows }),
  );
  render(<KnowledgeSection days={30} />);
  fireEvent.click(await screen.findByRole("button", { name: /Stopped/ }));
  fireEvent.click(screen.getByText("same.ts"));
  const timeline = await screen.findByRole("region", { name: "Evidence timeline" });
  expect(timeline.textContent).toMatch(/#2.*#3.*Evidence changed.*#4.*Confirmed again/);
  expect(timeline.textContent).not.toContain("#1");
});

it("filters the recorded schedule independently of later feedback or follow-up eligibility", async () => {
  const entries = [3, 2, 1].map((number) => ({
    number,
    reviewId: String(number),
    sources: ["src.ts"],
    test: `case-${number}.test.ts`,
    history: { count: 2, latest: 34 },
    response: number === 3 ? "outdated" : null,
    state: number === 3 ? "stopped" : "reused",
    preview: number === 3 ? "blocked" : "eligible",
    ...(number !== 2 ? { firstPass: { from: number, tasks: 4, index: 0, confirmations: 2 } } : {}),
  }));
  vi.stubGlobal("fetch", async () =>
    Response.json({ repositories: ["a"], repository: "a", plans: 3, entries }),
  );
  render(<KnowledgeSection days={30} />);
  const filter = await screen.findByRole("button", { name: /Initial review decisions · 2/ });
  expect(screen.getByText("1 moved up · 1 already first")).toBeTruthy();
  fireEvent.click(filter);
  expect(screen.queryByText("case-2.test.ts")).toBeNull();
  expect(screen.getByText("case-1.test.ts", { selector: "summary span" })).toBeTruthy();
  const file = screen.getByText("case-3.test.ts", { selector: "summary span" });
  fireEvent.click(file);
  const row = file.closest("details");
  if (!row?.open) throw new Error("expected an expanded suggestion");
  expect(
    (await within(row).findByRole("region", { name: "Initial review queue" })).textContent,
  ).toMatch(/Moved #3 → #1.*src.ts/);
  expect(screen.getByText(/Ask ocra preview · Stopped/)).toBeTruthy();
  fireEvent.click(filter);
  fireEvent.click(screen.getByText("case-2.test.ts"));
  expect(await screen.findByText(/Eligible for a check/)).toBeTruthy();
});

it("only builds the timeline for the expanded row, retaining the whole history", async () => {
  const entries = Array.from({ length: 60 }, (_, i) => ({
    number: i + 1,
    reviewId: String(i),
    sources: ["src.ts"],
    test: `case-${i % 3}.test.ts`,
    history: { count: 0 },
    response: null,
    state: "unrated",
    preview: "insufficient",
  }));
  vi.stubGlobal("fetch", async () =>
    Response.json({ repositories: ["a"], repository: "a", plans: 20, entries }),
  );
  const { container } = render(<KnowledgeSection days={30} />);
  const file = (await screen.findAllByText("case-1.test.ts"))[0];
  if (!file) throw new Error("expected a test suggestion");
  expect(container.querySelectorAll("details")).toHaveLength(60);
  expect(container.querySelectorAll("ol")).toHaveLength(0);
  fireEvent.click(file);
  const timeline = await screen.findByRole("region", { name: "Evidence timeline" });
  expect(timeline.querySelectorAll("li")).toHaveLength(20);
  expect(container.querySelectorAll("ol")).toHaveLength(1);
  fireEvent.click(file);
  await waitFor(() => expect(container.querySelectorAll("ol")).toHaveLength(0));
});

it("uses local dates and keeps a way out when the last scheduled entry disappears", async () => {
  const at = "2026-12-27T23:15:00Z";
  const base = {
    number: 3,
    reviewId: "r",
    test: "one.test.ts",
    sources: ["source.ts"],
    response: null,
    state: "unrated" as const,
    history: { count: 0 },
    preview: "insufficient" as const,
    at,
  };
  const row = { ...base, firstPass: { from: 3, tasks: 4, index: 0, confirmations: 2 } };
  const { rerender } = render(<KnowledgeList entries={[row]} />);
  fireEvent.click(screen.getByRole("button", { name: /Initial review decisions/ }));
  fireEvent.click(screen.getByText("one.test.ts"));
  const timeline = await screen.findByRole("region", { name: "Evidence timeline" });
  expect(timeline.querySelector("time")?.textContent).toBe(date(at));
  rerender(<KnowledgeList entries={[base]} />);
  expect(screen.getByRole("link", { name: "Set up priority" }).getAttribute("href")).toBe(
    "/settings?focus=priority",
  );
  expect(screen.getByText("one.test.ts", { selector: "summary span" })).toBeTruthy();
});

it("counts only measured changes to the first batch and opens their evidence", async () => {
  const entries = [4, 3, 2, 1].map((from) => ({
    number: from,
    reviewId: String(from),
    test: `batch-${from}.test.ts`,
    sources: ["src.ts"],
    response: null,
    state: "reused" as const,
    history: { count: 2, latest: 10 },
    preview: "eligible" as const,
    firstPass: { from, tasks: 4, index: 0, confirmations: 2, ...(from === 4 ? {} : { slots: 2 }) },
  }));
  const { rerender } = render(<KnowledgeList entries={entries} />);
  expect(screen.getByRole("button", { name: "Initial review decisions · 4" })).toBeTruthy();
  expect(screen.getByText(/1 decision lacks slot data/)).toBeTruthy();
  expect(screen.getByText("Already in first batch")).toBeTruthy();
  expect(screen.getByText("Already first")).toBeTruthy();
  expect(screen.getByText("#4 → #1")).toBeTruthy();
  const changed = screen.getByRole("button", { name: "First batch changed · 1 of 3" });
  fireEvent.click(changed);
  expect(changed.getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByText("batch-4.test.ts")).toBeNull();
  expect(screen.queryByText("batch-2.test.ts")).toBeNull();
  fireEvent.click(screen.getByText("batch-3.test.ts"));
  expect(
    (await screen.findByRole("region", { name: "Initial review queue" })).textContent,
  ).toContain("src.ts entered the first batch");
  rerender(<KnowledgeList entries={entries.slice(0, 1)} />);
  expect(screen.queryByRole("button", { name: /First batch changed/ })).toBeNull();
  expect(screen.getByText("batch-4.test.ts")).toBeTruthy();
});
