import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { LiveRunView } from "../../../src/shared/index.js";
import { Live } from "./Live.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const run = (id: string, over: Partial<LiveRunView> = {}): LiveRunView => ({
  id,
  runId: id,
  owner: "ada",
  access: "owner",
  target: "pr",
  title: "Cache responses",
  source: "gitlab",
  repo: "platform/payments",
  prNumber: 7,
  state: "finished",
  verdict: "approved",
  costUsd: 0.05,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...over,
});

it("names a pull request once over its runs one after another, in its platform's words", async () => {
  const runs = [run("a"), run("b"), run("c"), run("d", { prNumber: 8, title: "Other" })];
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ runs, shared: [] })),
  );
  render(<Live />);
  expect(await screen.findAllByText("Cache responses")).toHaveLength(1);
  expect(screen.getAllByText("Earlier run")).toHaveLength(2);
  expect(screen.getByText("Other")).toBeTruthy();
  expect(document.body.textContent).toContain("!7");
});
