import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CheckList } from "./checks.js";

afterEach(cleanup);

it("links the guide a failed check names, not its path in the repository", () => {
  const url = "https://github.com/ocrahq/ocra-cloud/blob/main/docs/runner.md";
  render(
    <CheckList
      checks={[
        {
          ok: false,
          title: "Review runners",
          detail: "No remote runner asked for work in the last five minutes, so reviews wait.",
          fix: "Start a runner, or check its log.",
          guide: { label: "Running a review runner", url },
        },
      ]}
    />,
  );
  expect(screen.getByRole("link", { name: "Running a review runner" }).getAttribute("href")).toBe(
    url,
  );
  expect(document.body.textContent).not.toContain("docs/runner.md");
});
