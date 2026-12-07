import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PullMendView } from "../../../src/shared/index.js";
import { ShipBox } from "./ship-box.js";

const PULL = { platform: "github", repo: "octo/api", number: 7 };

const mend = (loop: PullMendView["loop"]): PullMendView => ({
  level: "commit",
  loop,
  items: [],
  checks: [],
  conflicts: [],
  resolves: true,
  suggests: false,
  ship: { level: "ship", from: "yours", held: null, rounds: 3, timeline: [] },
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ShipBox stopping state", () => {
  it("hydrates stopping from the server and resets it when switching pull requests", async () => {
    const stoppingLoop = {
      state: "running" as const,
      outcome: null,
      error: null,
      finishedAt: null,
      rounds: 0,
      stopping: true,
    };
    const runningLoop = {
      state: "running" as const,
      outcome: null,
      error: null,
      finishedAt: null,
      rounds: 0,
      stopping: false,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json(url.includes("number=7") ? mend(stoppingLoop) : mend(runningLoop)),
      ),
    );
    const { rerender } = render(<ShipBox pull={PULL} description="" />);
    expect(await screen.findByText("Commits what it already fixed, then stops.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Stop shipping" })).toBeNull();
    rerender(<ShipBox pull={{ ...PULL, number: 8 }} description="" />);
    expect(await screen.findByRole("button", { name: "Stop shipping" })).toBeTruthy();
  });
});
