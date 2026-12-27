import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEMO_SCENARIOS } from "./demo/scenarios.js";
import { emptyProgress, fold } from "./live/fold.js";
import { Demo } from "./pages/Demo.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("demo scenarios", () => {
  it("fold cleanly to their expected finished verdict", () => {
    for (const scenario of DEMO_SCENARIOS) {
      const progress = fold(emptyProgress(), scenario.events);
      expect(progress.ending?.kind).toBe("finished");
      expect(progress.costUsd).toBeGreaterThan(0);
    }
    const clean = DEMO_SCENARIOS.find((s) => s.id === "clean-refactor");
    expect(clean).toBeDefined();
    if (clean) {
      const p = fold(emptyProgress(), clean.events);
      expect(p.findings.size).toBe(0);
      expect(p.ending?.kind === "finished" && p.ending.verdict).toBe("approved");
    }
  });
});

describe("Demo page", () => {
  it("measures stage time from revealed events rather than the wall clock", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
    const { container } = render(<Demo />);
    const stageTime = () => container.querySelector(".stage-now .elapsed")?.textContent;
    expect(stageTime()).toBeUndefined();

    for (const delay of [550, 500, 450, 450]) {
      act(() => void vi.advanceTimersByTime(delay));
    }
    expect(screen.getByText("Review", { selector: ".stage-now span" })).toBeTruthy();
    expect(stageTime()).toBe("0s");
    act(() => void vi.advanceTimersByTime(350));
    expect(stageTime()).toBe("1s");

    fireEvent.click(screen.getByRole("button", { name: /Pause/i }));
    act(() => void vi.advanceTimersByTime(60_000));
    expect(stageTime()).toBe("1s");
    fireEvent.click(screen.getByRole("button", { name: /Skip/i }));
    expect(stageTime()).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: /Replay/i }));
    expect(stageTime()).toBeUndefined();
    act(() => void vi.advanceTimersByTime(550));
    expect(stageTime()).toBe("0s");
  });

  it("moves focus and selection with the tablist keys", async () => {
    render(<Demo />);
    const first = screen.getByRole("tab", { name: /Critical bug/ });
    const second = screen.getByRole("tab", { name: /Hostile fork/ });
    const last = screen.getByRole("tab", { name: /Quiet pass/ });
    expect(first.tabIndex).toBe(0);
    expect(second.tabIndex).toBe(-1);
    act(() => first.focus());

    fireEvent.keyDown(first, { key: "ArrowRight" });
    await waitFor(() => expect(document.activeElement).toBe(second));
    expect(second.getAttribute("aria-selected")).toBe("true");
    expect(first.tabIndex).toBe(-1);
    expect(second.tabIndex).toBe(0);

    fireEvent.keyDown(second, { key: "End" });
    await waitFor(() => expect(document.activeElement).toBe(last));
    fireEvent.keyDown(last, { key: "Home" });
    await waitFor(() => expect(document.activeElement).toBe(first));
    fireEvent.keyDown(first, { key: "ArrowLeft" });
    await waitFor(() => expect(document.activeElement).toBe(last));
    expect(last.getAttribute("aria-selected")).toBe("true");
  });

  it("links signed-out visitors to sign-in without naming a provider", () => {
    const { rerender } = render(<Demo />);
    expect(screen.queryByRole("link", { name: "Sign in" })?.getAttribute("href")).toBe("/");

    rerender(<Demo signedIn />);
    expect(screen.getByRole("link", { name: "Open your inbox" }).getAttribute("href")).toBe("/");
  });

  it("replays, skips to the final finding, and switches scenarios", () => {
    render(<Demo />);
    fireEvent.click(screen.getByRole("button", { name: /Skip/i }));
    expect(screen.getAllByText("Every session is treated as expired").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("tab", { name: /Quiet pass/i }));
    fireEvent.click(screen.getByRole("button", { name: /Skip/i }));
    expect(screen.getByText("Finished").parentElement?.classList.contains("stack-tight")).toBe(
      true,
    );
    expect(screen.getByText("No findings")).toBeTruthy();
  });
});

it("compares recorded selections and lets a visitor undo a simulated veto", () => {
  const url = location.href;
  try {
    history.replaceState(null, "", "/demo?view=evidence");
    render(<Demo />);
    const plan = screen.getByRole("region", { name: "Recorded test plans" });
    expect(plan.querySelectorAll("li")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: "PR #855" }));
    expect(plan.querySelector("ol")?.textContent).toContain("deliver.test.ts");
    fireEvent.click(screen.getByRole("button", { name: "PR #900" }));
    expect(plan.querySelector("ol")?.textContent).not.toContain("deliver.test.ts");
    expect(screen.getByRole("status").textContent).toContain("1 earlier PR");
    fireEvent.click(screen.getByRole("button", { name: "Mark #855 outdated" }));
    expect(screen.getByRole("status").textContent).toContain("stop at #855");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("status").textContent).toContain("1 earlier PR");
  } finally {
    history.replaceState(null, "", url);
  }
});

it("replays both Hono revisions and distinguishes the co-edited test", () => {
  const url = location.href;
  try {
    history.replaceState(null, "", "/demo?view=evidence&repo=hono");
    render(<Demo />);
    const tests = screen.getByRole("region", { name: "Recorded test plans" }).querySelector("ol");
    const status = screen.getByRole("status");
    expect(status.textContent).toContain("Inspect next · linear-router/router.test.ts");
    for (const [action, reason] of [
      ["Advance 91 days", "90-day window"],
      ["Change import path", "differs from this review"],
      ["Mark #5541 outdated", "Outdated"],
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: action }));
      expect(status.textContent).toContain(reason);
      expect(status.textContent).toContain("Inspect next · node/index.test.ts");
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      expect(status.textContent).toContain("Inspect next · linear-router/router.test.ts");
    }
    expect(tests?.textContent).toContain("linear-router/router.test.ts");
    expect(screen.getByRole("link", { name: "View on GitHub" }).getAttribute("href")).toBe(
      "https://github.com/honojs/hono/pull/5674",
    );
    fireEvent.click(screen.getByRole("button", { name: "PR #5541" }));
    expect(tests?.textContent).toContain("common.case.test.ts");
    expect(tests?.textContent).not.toContain("linear-router/router.test.ts");
    expect(screen.getByRole("link", { name: "View on GitHub" }).getAttribute("href")).toBe(
      "https://github.com/honojs/hono/pull/5541",
    );
  } finally {
    history.replaceState(null, "", url);
  }
});
