import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Charts } from "./charts.js";

afterEach(cleanup);

it("tells reviewers with the same rate apart by how many findings were decided", () => {
  render(
    <Charts
      daily={{ critical: [], warning: [], suggestion: [], spend: [], p50: [], p95: [] }}
      acceptance={[
        { reviewer: "tests", rate: 0.5, decided: 2 },
        { reviewer: "security", rate: 0.5, decided: 20 },
      ]}
      reasons={[]}
    />,
  );
  const chart = screen.getByRole("region", { name: "Acceptance by reviewer" });
  const text = chart.textContent ?? "";
  expect(within(chart).getByText("10 of 20 · 50%")).toBeTruthy();
  expect(within(chart).getByText("1 of 2 · 50%")).toBeTruthy();
  expect(text.indexOf("10 of 20")).toBeLessThan(text.indexOf("1 of 2"));
});
