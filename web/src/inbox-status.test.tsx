import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PULL_VIEWS, type PullItem, type PullStanding } from "../../src/shared/index.js";
import type { Me } from "./api.js";
import { clearCache } from "./cache.js";
import { rowsOf, statusSections } from "./inbox/sections.js";
import { Inbox } from "./pages/Inbox.js";
import { useReadiness } from "./pull/readiness-box.js";
import { forgetShip } from "./ship/state.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  forgetShip();
  await clearCache();
});

const pull = (n: number, standing: PullStanding, over: Partial<PullItem> = {}): PullItem => ({
  id: String(n),
  number: n,
  title: `Change ${n}`,
  url: `https://github.com/octo/api/pull/${n}`,
  repo: "octo/api",
  author: "octo",
  authorAvatar: null,
  draft: false,
  state: "open",
  createdAt: "2026-11-20T10:00:00Z",
  updatedAt: "2026-11-21T10:00:00Z",
  mergedAt: null,
  roles: ["author"],
  checks: null,
  review: null,
  labels: [],
  verdict: null,
  additions: null,
  deletions: null,
  head: null,
  unread: false,
  repliesWaiting: 0,
  standing,
  ...over,
});

const answer = {
  platforms: [
    {
      platform: "github" as const,
      host: "github.com",
      linked: true,
      failed: false,
      more: false,
      pulls: [
        pull(1, { stage: "waiting", reason: "checks_pending" }),
        pull(2, { stage: "fixing", reason: null }),
        pull(3, { stage: "needs_you", reason: "fix_failed" }, { title: "Cap refunds" }),
        pull(4, { stage: "ready", reason: null }),
        pull(5, { stage: "needs_you", reason: "review_asked" }, { roles: ["reviewer"] }),
      ],
    },
  ],
};

/** Picks an item of the inbox's options menu. */
async function inboxOption(item: string, role: "menuitem" | "menuitemradio" = "menuitem") {
  fireEvent.click(screen.getByRole("button", { name: "Inbox options" }));
  const option = await screen.findByRole(role, { name: item });
  await act(async () => void fireEvent.click(option));
}

describe("the inbox grouped by status", () => {
  it("shows the groups that hold a pull request, what needs the user first", () => {
    const shown = statusSections(rowsOf(answer), { text: "", repo: "" });
    expect(shown.map((s) => [s.key, s.rows.map((r) => r.number)])).toEqual([
      ["stage:needs_you", [3, 5]],
      ["stage:fixing", [2]],
      ["stage:ready", [4]],
      ["stage:waiting", [1]],
    ]);
    expect(statusSections(rowsOf(answer), { text: "refunds", repo: "" })).toHaveLength(1);
  });

  it("reuses readiness read on detail until the inbox learns of a newer change", async () => {
    const head = "a".repeat(40);
    const ref = { platform: "github", repo: "octo/api", number: 1 };
    const listed = {
      platforms: answer.platforms.map((platform) => ({
        ...platform,
        pulls: [
          pull(1, { stage: "needs_you", reason: "checks_failing" }, { head, checks: "failing" }),
        ],
      })),
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          ...ref,
          head,
          state: "open",
          ready: "met",
          items: [{ kind: "required_checks", state: "met", detail: "Required checks passed" }],
          codeOwners: [],
          staleApprovals: [],
          otherRules: [],
          canUpdateBranch: false,
        }),
      ),
    );
    const detail = renderHook(() => useReadiness(ref, head));
    await waitFor(() => expect(detail.result.current?.ready).toBe("met"));
    detail.unmount();
    expect(rowsOf(listed)[0]).toMatchObject({
      checks: "failing",
      standing: { stage: "ready", reason: null },
    });
    const changedAt = new Date(Date.now() + 1_000).toISOString();
    expect(rowsOf({ ...listed, changedAt })[0]?.standing.reason).toBe("checks_failing");
    await clearCache();
    expect(rowsOf(listed)[0]?.standing.reason).toBe("checks_failing");
  });

  const me: Me = {
    login: "sample-user",
    githubId: null,
    githubUrl: "https://github.com",
    avatarUrl: null,
    session: "web",
    since: "2026-11-01T00:00:00Z",
    codeGraphs: "keep",
    autoReview: true,
    platforms: ["github"],
  };
  const answers: Record<string, unknown> = {
    "/api/pull-views": { views: [], defaults: DEFAULT_PULL_VIEWS },
    "/api/platforms/pulls": answer,
  };
  const show = (mode: "ship" | "classic") => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/auto-review/ship") return Response.json({ mode });
        // What only the setup steps read: they wait for it, and draw nothing.
        return url in answers ? Response.json(answers[url]) : new Response(null, { status: 404 });
      }),
    );
    render(<Inbox me={me} />);
  };
  const regions = () => screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));

  it("is how Ship mode opens the inbox, each row saying why it is in its group", async () => {
    show("ship");
    await waitFor(() =>
      expect(regions()).toEqual([
        "Needs you",
        "ocra is fixing",
        "Ready to merge",
        "Waiting on others",
      ]),
    );
    const needs = screen.getByRole("region", { name: "Needs you" });
    expect(within(needs).getByText("Fix failed")).toBeTruthy();
    expect(within(needs).getByText("Your review")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Inbox options" }));
    await screen.findByRole("menuitemradio", { name: "Status" });
    expect(screen.queryByRole("menuitem", { name: "New section" })).toBeNull();
  });

  it("keeps the views in Classic, and the user's pick of either in this browser", async () => {
    show("classic");
    await waitFor(() => expect(regions()).toContain("Needs my review"));
    await inboxOption("Status", "menuitemradio");
    await waitFor(() => expect(regions()[0]).toBe("Needs you"));
    expect(localStorage.getItem("ocra.inbox.grouping")).toBe("status");
    await inboxOption("Section", "menuitemradio");
    await waitFor(() => expect(regions()).toContain("Needs my review"));
  });
});
