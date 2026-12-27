import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EvidenceDemo } from "./demo/evidence.js";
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
    render(<EvidenceDemo />);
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
    render(<EvidenceDemo />);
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

it.each([
  ["&repo=hono", 5541, 5674, "src/context.ts"],
  ["", 855, 900, "workflow.ts"],
] as const)(
  "simulates an initial queue from two confirmations and restores it after undo %s",
  (query, earlier, later, path) => {
    const url = location.href;
    try {
      history.replaceState(null, "", `/demo?view=evidence${query}`);
      render(<EvidenceDemo />);
      const queue = screen.getByRole("list", { name: "Review task order" });
      const tasks = () => Array.from(queue.querySelectorAll("li .mono"), (e) => e.textContent);
      const original = tasks();
      expect(original).toHaveLength(3);
      expect(original.at(-1)).toBe(path);
      const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
      click(`Confirm #${later} too`);
      expect(tasks()).toEqual([path, ...original.slice(0, 2)]);
      expect(screen.getByText("Moved #3 → #1")).toBeTruthy();
      const conditions = screen.getByRole("combobox", { name: "Review conditions" });
      const choose = (value: string) => fireEvent.change(conditions, { target: { value } });
      choose("pair");
      expect(screen.getAllByText("First batch")).toHaveLength(2);
      expect(screen.getByText("Waits").closest("li")?.textContent).toContain(original[1]);
      expect(screen.getByText(/With two slots/).textContent).toContain(path);
      click(`Undo confirmation on #${later}`);
      expect(tasks()).toEqual(original);
      expect(screen.getByText("Waits").closest("li")?.textContent).toContain(path);
      click(`Confirm #${later} too`);
      expect(Boolean(screen.queryByText(/#5674 reverts #5541/))).toBe(later === 5674);
      choose("parallel");
      expect(tasks()[0]).toBe(path);
      expect(screen.getByText(/start together/)).toBeTruthy();
      choose("limited");
      expect(tasks()).toEqual(original.slice(0, 2));
      expect(screen.getByText(/cannot add it back/)).toBeTruthy();
      choose("sensitive");
      expect(tasks()[0]).toBe("src/auth/validate.ts");
      expect(tasks().at(-1)).toBe(path);
      choose("serial");
      expect(tasks()[0]).toBe(path);
      for (const action of ["Change import path", "Advance 91 days", `Mark #${earlier} outdated`]) {
        click(action);
        expect(tasks()).toEqual(original);
        click("Undo");
        expect(tasks()[0]).toBe(path);
      }
      click(`Undo confirmation on #${later}`);
      expect(tasks()).toEqual(original);
      expect(
        screen.getByRole("region", { name: "Recorded test plans" }).querySelectorAll("li"),
      ).toHaveLength(3);
    } finally {
      history.replaceState(null, "", url);
    }
  },
);

it("keeps keyboard focus on each scenario through undo", () => {
  const url = location.href;
  try {
    history.replaceState(null, "", "/demo?view=evidence");
    render(<EvidenceDemo />);
    for (const name of ["Change import path", "Mark #855 outdated", "Advance 91 days"]) {
      const trigger = screen.getByRole("button", { name });
      trigger.focus();
      fireEvent.click(trigger);
      const undo = screen.getByRole("button", { name: "Undo" });
      expect(document.activeElement).toBe(undo);
      fireEvent.click(undo);
      expect(document.activeElement).toBe(screen.getByRole("button", { name }));
    }
  } finally {
    history.replaceState(null, "", url);
  }
});

it("shares only the simulated queue and restores a visitor's exact decision", async () => {
  const url = location.href;
  const writeText = vi.fn<(value: string) => Promise<void>>().mockResolvedValue(undefined);
  try {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    history.replaceState(
      null,
      "",
      "/demo?view=evidence&repo=hono&private=omit&mode=constructor&change=unknown&votes=4#omit",
    );
    const first = render(<EvidenceDemo />);
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    const conditions = () =>
      screen.getByRole<HTMLSelectElement>("combobox", { name: "Review conditions" });
    expect(conditions().value).toBe("serial");
    click("Confirm #5674 too");
    fireEvent.change(conditions(), { target: { value: "parallel" } });
    click("Advance 91 days");
    await act(async () => void click("Copy scenario link"));
    const link = writeText.mock.calls[0]?.[0];
    expect(link).toBe(
      `${location.origin}/demo?view=evidence&repo=hono&votes=2&mode=parallel&change=expired`,
    );
    first.unmount();
    history.replaceState(null, "", link);
    render(<EvidenceDemo />);
    expect(conditions().value).toBe("parallel");
    expect(screen.getByText("Original order")).toBeTruthy();
    click("Undo");
    expect(screen.getByText("Moved #3 → #1")).toBeTruthy();
    click("Reset scenario");
    expect(conditions().value).toBe("serial");
    expect(screen.getByRole("button", { name: "Confirm #5674 too" })).toBeTruthy();
    expect(screen.getByText("Original order")).toBeTruthy();
    await act(async () => void click("Copy scenario link"));
    expect(writeText).toHaveBeenLastCalledWith(`${location.origin}/demo?view=evidence&repo=hono`);
  } finally {
    history.replaceState(null, "", url);
    vi.unstubAllGlobals();
  }
});
