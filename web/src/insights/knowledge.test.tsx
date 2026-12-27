import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { clearCache } from "../cache.js";
import { KnowledgeSection } from "./knowledge.js";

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
  expect(screen.getByRole("link", { name: "Open review #4" }).getAttribute("href")).toBe(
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
  const timeline = screen.getByRole("region", { name: "Evidence timeline" });
  expect(timeline.textContent).toMatch(/#2.*#3.*Evidence changed.*#4.*Confirmed again/);
  expect(timeline.textContent).not.toContain("#1");
});
