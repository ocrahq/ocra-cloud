import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PullFilesView } from "../../../src/shared/index.js";
import { MergeCard } from "./merge-card.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HEAD = "a".repeat(40);
const pull = { platform: "github" as const, repo: "octo/api", number: 7 };
const data = { head: HEAD, mergeMethods: ["squash", "rebase"] } as unknown as PullFilesView;

function show(standing: { ready: boolean; unmet: boolean }) {
  const sent: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!init?.method) return Response.json({ intent: null, server: false });
      sent.push({ url, body: JSON.parse(String(init.body)) });
      return Response.json({ outcome: "done", intent: null });
    }),
  );
  render(
    <MergeCard data={data} pull={pull} {...standing} conflicts={false} onDone={() => undefined} />,
  );
  return sent;
}

const button = (name: string) => screen.queryByRole("button", { name });
const pick = async (role: string, name: string) => {
  fireEvent.click(screen.getByRole("button", { name: "Merge options" }));
  await act(async () => void fireEvent.click(await screen.findByRole(role, { name })));
};

describe("the merge card", () => {
  it("offers one button: merge when ready while something is in the way, its method under it, with merging now in its menu", async () => {
    show({ ready: false, unmet: true });
    expect(await screen.findByRole("button", { name: "Merge when ready" })).toBeTruthy();
    expect(button("Squash and merge")).toBeNull();
    expect(screen.getByText("Squash and merge")).toBeTruthy();
    await pick("menuitem", "Merge now instead");
    expect(button("Squash and merge")).toBeTruthy();
    expect(button("Merge when ready")).toBeNull();
  });

  it("merges now, in green and named by its method alone, once nothing is in the way, by the method picked in the menu", async () => {
    const sent = show({ ready: true, unmet: false });
    expect(button("Squash and merge")?.className).toContain("bg-(--go)");
    expect(screen.getAllByText("Squash and merge")).toHaveLength(1);
    expect(button("Merge when ready")).toBeNull();
    await pick("menuitemradio", "Rebase and merge");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(await screen.findByRole("button", { name: "Rebase and merge" }));
    await act(
      async () =>
        void fireEvent.click(screen.getByRole("button", { name: "Confirm: rebase and merge" })),
    );
    expect(sent).toEqual([
      { url: "/api/pulls/merge", body: { ...pull, method: "rebase", head: HEAD } },
    ]);
  });

  it("merges now without green while its readiness cannot say", () => {
    show({ ready: false, unmet: false });
    expect(button("Squash and merge")?.className).not.toContain("bg-(--go)");
  });
});
