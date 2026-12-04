import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { PullReadinessView } from "../../../src/shared/index.js";
import { ReadinessBox, useReadiness } from "./readiness-box.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HEAD = "a".repeat(40);
const pull = { platform: "github", repo: "octo/api", number: 7 };

const Box = () => <ReadinessBox view={useReadiness(pull, HEAD)} />;

const Lead = () => <ReadinessBox view={useReadiness(pull, HEAD)} lead="critical_findings" />;

const serve = (answer: PullReadinessView) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(answer)),
  );

it("lists each requirement with its state, and hides when the pull request is closed", async () => {
  const view: PullReadinessView = {
    ...pull,
    platform: "github",
    state: "open",
    head: HEAD,
    ready: "unmet",
    items: [
      { kind: "approvals", state: "unmet", detail: "1 of 2 required approvals" },
      { kind: "threads", state: "met", detail: "No unresolved threads" },
      { kind: "required_checks", state: "unknown", detail: "The token cannot read" },
    ],
    codeOwners: [],
    staleApprovals: [],
    otherRules: [],
    canUpdateBranch: false,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(view)),
  );
  render(<Box />);
  // The page's head says where it stands; the card counts.
  expect(await screen.findByText("1 of 3 met")).toBeTruthy();
  expect(screen.queryByText("Not ready")).toBeNull();
  // One line a requirement, what is in the way first; why it is not met opens in place.
  expect(screen.getAllByRole("img").map((m) => m.getAttribute("aria-label"))).toEqual([
    "Not met",
    "Cannot be read",
    "Met",
  ]);
  const why = screen.getByText("1 of 2 required approvals");
  expect(why.closest("details")?.open).toBe(false);
  expect(screen.getByText("Approvals").closest("summary")).toBeTruthy();
  expect(screen.getByText("Threads").closest("li")?.getAttribute("title")).toBe(
    "No unresolved threads",
  );
  cleanup();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ ...view, state: "merged", ready: null, items: [] })),
  );
  const { container } = render(<Box />);
  await new Promise((r) => setTimeout(r, 20));
  expect(container.textContent).toBe("");
});

it("stays calm when the rest cannot be read, and names owner groups and stale approvals", async () => {
  serve({
    ...pull,
    platform: "github",
    state: "open",
    head: HEAD,
    ready: "unknown",
    items: [
      { kind: "approvals", state: "met", detail: "Approved" },
      { kind: "code_owners", state: "unknown", detail: "Owners cannot all be read" },
    ],
    codeOwners: [
      { owners: ["@octo/core"], files: 2, state: "met", approvedBy: ["ada"], required: true },
      { owners: ["@octo/ops"], files: 1, state: "unknown", approvedBy: [], required: null },
    ],
    staleApprovals: ["grace"],
    otherRules: ["merge_queue", "required_signatures", "pull_request_title"],
    canUpdateBranch: false,
  });
  render(<Box />);
  expect((await screen.findByText("Nothing in the way")).className).toBe("status status-quiet");
  expect(screen.getByText("approved by ada, 2 files")).toBeTruthy();
  expect(screen.getByText("cannot be read, 1 file")).toBeTruthy();
  expect(screen.getByText("Approved an earlier head: grace")).toBeTruthy();
  expect(
    screen.getByText(
      "Also required by branch rules: a merge queue, signed commits, pull request title",
    ),
  ).toBeTruthy();
});

const WithAction = () => {
  const view = useReadiness(pull, HEAD);
  return (
    <ReadinessBox view={view}>
      {view?.canUpdateBranch && <button type="button">Update branch</button>}
    </ReadinessBox>
  );
};

it("offers what the user can do about it under the requirements", async () => {
  serve({
    ...pull,
    platform: "github",
    state: "open",
    head: HEAD,
    ready: "unmet",
    items: [{ kind: "required_checks", state: "unmet", detail: "The branch is behind main" }],
    codeOwners: [],
    staleApprovals: [],
    otherRules: [],
    canUpdateBranch: true,
  });
  render(<WithAction />);
  expect(await screen.findByRole("button", { name: "Update branch" })).toBeTruthy();
});

it("folds what is met even when nothing is in the way, and says all of it is", async () => {
  serve({
    ...pull,
    platform: "github",
    state: "open",
    head: HEAD,
    ready: "met",
    items: [
      { kind: "approvals", state: "met", detail: "Approved" },
      { kind: "threads", state: "met", detail: "No unresolved threads" },
    ],
    codeOwners: [],
    staleApprovals: [],
    otherRules: [],
    canUpdateBranch: false,
  });
  render(<Box />);
  expect(await screen.findByText("All 2 requirements met")).toBeTruthy();
  expect(screen.getByText("Approvals").closest("details.readiness-met")).toBeTruthy();
  expect(screen.getByText("Approvals").closest("details")?.open).toBe(false);
});

it("puts the passed requirements behind one line a narrow page can fold, after what blocks", async () => {
  serve({
    ...pull,
    platform: "github",
    state: "open",
    head: HEAD,
    ready: "unmet",
    items: [
      { kind: "draft", state: "met", detail: "Ready for review" },
      { kind: "approvals", state: "unmet", detail: "0 of 1 required approvals" },
      { kind: "conflicts", state: "met", detail: "No conflicts" },
    ],
    codeOwners: [],
    staleApprovals: [],
    otherRules: [],
    canUpdateBranch: false,
  });
  render(<Box />);
  const toggle = await screen.findByRole("button", { name: "2 passed" });
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  const passed = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
  expect(passed?.textContent).toContain("Draft");
  expect(passed?.textContent).toContain("Conflicts");
  expect(passed?.textContent).not.toContain("Approvals");
  fireEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
});

it("keeps a passed requirement that holds the next thing to do out of the fold", async () => {
  serve({
    ...pull,
    platform: "github",
    state: "open",
    head: HEAD,
    ready: "unmet",
    items: [
      { kind: "approvals", state: "unmet", detail: "0 of 1 required approvals" },
      { kind: "conflicts", state: "met", detail: "No conflicts" },
      { kind: "critical_findings", state: "met", detail: "No critical finding open" },
    ],
    codeOwners: [],
    staleApprovals: [],
    otherRules: [],
    canUpdateBranch: false,
  });
  render(<Lead />);
  const toggle = await screen.findByRole("button", { name: "1 passed" });
  const passed = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
  expect(passed?.textContent).toContain("Conflicts");
  expect(passed?.textContent).not.toContain("Critical findings");
  expect(screen.getByText("Critical findings")).toBeTruthy();
});

it("leaves met requirements unfolded while one of them holds the next thing to do", async () => {
  serve({
    ...pull,
    platform: "github",
    state: "open",
    head: HEAD,
    ready: "met",
    items: [
      { kind: "conflicts", state: "met", detail: "No conflicts" },
      { kind: "critical_findings", state: "met", detail: "No critical finding open" },
    ],
    codeOwners: [],
    staleApprovals: [],
    otherRules: [],
    canUpdateBranch: false,
  });
  render(<Lead />);
  expect(
    (await screen.findByText("Critical findings")).closest("details.readiness-met"),
  ).toBeNull();
  expect(screen.queryByText("All 2 requirements met")).toBeNull();
});
