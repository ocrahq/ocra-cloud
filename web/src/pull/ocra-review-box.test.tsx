import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { OcraReviewBox } from "./ocra-review-box.js";

afterEach(cleanup);

const HEAD = "a".repeat(40);
const review = (current: boolean, complete = true) => ({
  id: "r1",
  head: current ? HEAD : "b".repeat(40),
  current,
  complete,
  createdAt: new Date().toISOString(),
});

it("says where ocra's review stands, and leads into it", () => {
  render(<OcraReviewBox review={review(true)} open={2} />);
  expect(screen.getByText("2 open findings on the diff below.")).toBeTruthy();
  expect(screen.getByText("Reviewed").className).toBe("status status-ok");
  expect(screen.getByText(/Reviewed this head/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "ocra review" }).getAttribute("href")).toBe(
    "/reviews/r1",
  );
  cleanup();
  render(<OcraReviewBox review={review(false)} open={2} />);
  expect(screen.queryByText(/on the diff below/)).toBeNull();
  expect(screen.getByText("Out of date")).toBeTruthy();
  expect(screen.getByText(/Last reviewed bbbbbbb, before the newest commits/)).toBeTruthy();
});

it("says how a review gets here when there is none, and nothing until that is known", () => {
  const { container } = render(<OcraReviewBox review={undefined} />);
  expect(container.textContent).toBe("");
  cleanup();
  render(<OcraReviewBox review={null} />);
  expect(screen.getByText(/Not reviewed yet/)).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});

it("leaves the wording to the server's runner where there is one", () => {
  render(
    <OcraReviewBox review={review(true)}>
      <span>ocra reviewed this head, asked 2m ago.</span>
    </OcraReviewBox>,
  );
  expect(screen.getAllByText(/reviewed this head/i)).toHaveLength(1);
  expect(screen.getByRole("link", { name: "ocra review" })).toBeTruthy();
});

it("never calls a review that left files unreviewed a review of the head", () => {
  render(<OcraReviewBox review={review(true, false)} />);
  expect(screen.getByText("Incomplete").className).toBe("status status-warn");
  expect(screen.queryByText("Reviewed")).toBeNull();
  expect(screen.getByText(/left files unreviewed, so it is not a pass/)).toBeTruthy();
  expect(screen.queryByText(/Reviewed this head/)).toBeNull();
  expect(screen.getByRole("link", { name: "ocra review" })).toBeTruthy();
});

it("sits in merge readiness as the row of the requirement it decides, opening in place", () => {
  const row = { kind: "critical_findings" as const, state: "met" as const, detail: "None open" };
  render(
    <ul>
      <OcraReviewBox review={review(false)} row={row} />
    </ul>,
  );
  const summary = screen.getByText("Critical findings").closest("summary");
  expect(summary?.textContent).toContain("ocra · Out of date");
  expect(summary?.closest("details")?.open).toBe(false);
  expect(screen.getByRole("link", { name: "Open the review" }).getAttribute("href")).toBe(
    "/reviews/r1",
  );
  cleanup();
  render(
    <ul>
      <OcraReviewBox review={undefined} row={row} />
    </ul>,
  );
  expect(screen.getByText("Critical findings")).toBeTruthy();
});

it("starts open on asking for the first review where this server can run it", () => {
  const row = { kind: "critical_findings" as const, state: "met" as const, detail: "None open" };
  render(
    <ul>
      <OcraReviewBox review={null} row={row}>
        <button type="button">Review now</button>
      </OcraReviewBox>
    </ul>,
  );
  expect(screen.getByRole("button", { name: "Review now" }).closest("details")?.open).toBe(true);
});
