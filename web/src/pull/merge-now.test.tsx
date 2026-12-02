import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { PullFilesView } from "../../../src/shared/index.js";
import { MergeNow, MergeStep } from "./merge-now.js";

afterEach(cleanup);

const data = {
  url: "https://github.com/octo/api/pull/13",
  head: "a".repeat(40),
} as unknown as PullFilesView;
const pull = { platform: "github" as const, repo: "octo/api", number: 13 };

const merge = (conflicts: boolean) => {
  cleanup();
  render(
    <MergeNow
      data={data}
      pull={pull}
      method="merge"
      primary={false}
      conflicts={conflicts}
      onDone={() => undefined}
    />,
  );
  return screen.getByRole("button", { name: "Create a merge commit" }) as HTMLButtonElement;
};

it("holds merge now while the pull request conflicts with its base, and says where to resolve it", () => {
  expect(merge(true).disabled).toBe(true);
  expect(screen.getByText(/Resolve the conflicts with ocra above/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "on GitHub" }).getAttribute("href")).toBe(
    "https://github.com/octo/api/pull/13/conflicts",
  );
  expect(merge(false).disabled).toBe(false);
  expect(screen.queryByRole("link", { name: "on GitHub" })).toBeNull();
});

it("keeps the head's way to the merge card in ink, so green is the merging button alone", () => {
  render(<MergeStep queues={false} />);
  expect(screen.getByRole("link", { name: "Merge" }).className).not.toContain("bg-(--go)");
});
