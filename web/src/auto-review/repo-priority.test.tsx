import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AutoReviewRepoView } from "../../../src/shared/index.js";
import { RepoPriority } from "./repo-priority.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(firstPass?: boolean, refuse = false) {
  const changed = vi.fn();
  const put: unknown[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    put.push([url, init.method, JSON.parse(String(init.body))]);
    if (refuse) return Response.json({ error: "forbidden" }, { status: 403 });
    return Response.json(JSON.parse(String(init.body)));
  });
  const repo = { id: "p/1", fullName: "octo/api", firstPass } as AutoReviewRepoView;
  render(<RepoPriority r={repo} onChanged={changed} />);
  const toggle = screen.getByRole("switch", { name: "Use confirmed test evidence in octo/api" });
  const flip = () => act(async () => void fireEvent.click(toggle));
  return { changed, put, flip, toggle };
}

it("opts in per repository and can turn priority off without checking sharing", async () => {
  const { changed, put, toggle, flip } = setup();
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  await flip();
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  await flip();
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(put).toEqual(
    [true, false].map((firstPass) => [
      "/api/auto-review/repos/p%2F1/first-pass",
      "PUT",
      { firstPass },
    ]),
  );
  expect(changed).toHaveBeenCalledTimes(2);
});
it("leaves priority off when sharing is required and links the right setting", async () => {
  const { changed, toggle, flip } = setup(false, true);
  await flip();
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(changed).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent).toContain("findings sharing");
  expect(screen.getByRole("link", { name: "Settings" }).getAttribute("href")).toBe(
    "/settings?focus=priority",
  );
});
it("keeps the stored choice after a failed disable", async () => {
  const { changed, toggle, flip } = setup(true, true);
  await flip();
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect(changed).not.toHaveBeenCalled();
  expect(screen.queryByRole("link", { name: "Settings" })).toBeNull();
});

it("follows a server-side reset and describes what the runner shares", () => {
  const r = { id: "r", fullName: "octo/api", firstPass: true } as AutoReviewRepoView;
  const changed = vi.fn();
  const { rerender } = render(<RepoPriority r={r} onChanged={changed} />);
  const toggle = screen.getByRole("switch");
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  const description = toggle.getAttribute("aria-describedby");
  expect(description && document.getElementById(description)?.textContent).toMatch(
    /Before scheduling/,
  );
  rerender(<RepoPriority r={{ ...r, firstPass: false }} onChanged={changed} />);
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(changed).not.toHaveBeenCalled();
});
