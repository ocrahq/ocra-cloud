import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PULL_VIEWS, type PullItem } from "../../src/shared/index.js";
import { clearCache } from "./cache.js";
import { Inbox } from "./pages/Inbox.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  await clearCache();
});

const pull = (n: number, over: Partial<PullItem> = {}): PullItem => ({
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
  head: `head${n}`,
  unread: false,
  repliesWaiting: 0,
  standing: { stage: "waiting", reason: null },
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
        pull(1, { roles: ["reviewer"], author: "ada", unread: true, unreadReason: "commits" }),
        pull(2, { roles: ["reviewer"], author: "ada" }),
        pull(3, { unread: true, unreadReason: "replies", repliesWaiting: 2 }),
      ],
    },
  ],
};

type Mark = { read: boolean; pulls: { number: number }[] };
const refusal = () => Response.json({ error: "internal" }, { status: 500 });
const success = (mark: Mark) => Response.json({ changed: mark.pulls.length });

const show = async (
  refuse = false,
  respond: (mark: Mark) => Response | Promise<Response> = (mark) =>
    refuse ? refusal() : success(mark),
  list = () => answer,
) => {
  const sent: Mark[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/pull-views") {
        return Response.json({ views: [], defaults: DEFAULT_PULL_VIEWS });
      }
      if (url !== "/api/pulls/seen/bulk") return Response.json(list());
      const mark = JSON.parse(String(init?.body)) as Mark;
      sent.push(mark);
      return respond(mark);
    }),
  );
  render(<Inbox />);
  await waitFor(() => expect(screen.getByText("Change 1")).toBeTruthy());
  return sent;
};
const unreadNumbers = () => [
  ...new Set(
    [...document.querySelectorAll(".pull-line.unread .pull-num")].map((n) => n.textContent),
  ),
];
const click = (name: string) =>
  act(() => void fireEvent.click(screen.getAllByRole("button", { name })[0] as HTMLElement));

/** Picks an item of the inbox's options menu. */
async function inboxOption(item: string, role: "menuitem" | "menuitemradio" = "menuitem") {
  fireEvent.click(screen.getByRole("button", { name: "Inbox options" }));
  const option = await screen.findByRole(role, { name: item });
  await act(async () => void fireEvent.click(option));
}

describe("the inbox's unread marks", () => {
  it("show which pull requests changed and why, and mark one read with what the list saw", async () => {
    const sent = await show();
    expect(unreadNumbers()).toEqual(["#1", "#3"]);
    expect(screen.getAllByRole("button", { name: "Mark #1 read" })[0]?.title).toBe(
      "New commits. Mark read",
    );
    await click("Mark #1 read");
    expect(unreadNumbers()).toEqual(["#3"]);
    expect(sent).toEqual([
      {
        read: true,
        pulls: [
          {
            platform: "github",
            repo: "octo/api",
            number: 1,
            updatedAt: "2026-11-21T10:00:00Z",
            head: "head1",
          },
        ],
      },
    ]);
  });

  it("count the replies waiting on a row until it is marked read", async () => {
    await show();
    expect(screen.getAllByTitle("2 replies waiting for you")[0]?.textContent).toBe("2");
    expect(screen.getAllByRole("button", { name: "Mark #3 read" })[0]?.title).toBe(
      "Replies waiting for you. Mark read",
    );
    await click("Mark #3 read");
    expect(screen.queryByTitle("2 replies waiting for you")).toBeNull();
  });

  it("mark the current row unread and read again with u", async () => {
    const sent = await show();
    await act(() => void fireEvent.keyDown(document.body, { key: "j" }));
    await act(() => void fireEvent.keyDown(document.body, { key: "u" }));
    expect(unreadNumbers()).toEqual(["#1", "#2", "#3"]);
    expect(sent).toEqual([
      { read: false, pulls: [{ platform: "github", repo: "octo/api", number: 2 }] },
    ]);
    await act(() => void fireEvent.keyDown(document.body, { key: "u" }));
    expect(unreadNumbers()).toEqual(["#1", "#3"]);
  });

  it("mark everything read at once, and offer it only while something is unread", async () => {
    const sent = await show();
    await inboxOption("Mark all read");
    expect(unreadNumbers()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Inbox options" }));
    const item = await screen.findByRole("menuitem", { name: "Mark all read" });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect((sent[0] as { pulls: { number: number }[] }).pulls.map((p) => p.number)).toEqual([1, 3]);
  });

  it("mark only what the search lets through, and offer nothing when it matches none", async () => {
    const sent = await show();
    const find = screen.getByRole("searchbox", { name: "Find" });
    await act(() => void fireEvent.change(find, { target: { value: "Change 3" } }));
    await inboxOption("Mark 1 read");
    expect((sent[0] as { pulls: { number: number }[] }).pulls.map((p) => p.number)).toEqual([3]);
    await act(() => void fireEvent.change(find, { target: { value: "nothing like it" } }));
    fireEvent.click(screen.getByRole("button", { name: "Inbox options" }));
    const item = await screen.findByRole("menuitem", { name: "Mark 0 read" });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(item, { key: "Escape" });
    await click("Clear filters");
    expect(unreadNumbers()).toEqual(["#1"]);
  });

  it("take the mark back and say so when the server refuses", async () => {
    await show(true);
    await click("Mark #3 read");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Could not mark/));
    expect(unreadNumbers()).toEqual(["#1", "#3"]);
  });

  it("rolls back only the failed mark when another row was already saved", async () => {
    let rejectFirst = () => {};
    const first = new Promise<Response>((resolve) => {
      rejectFirst = () => resolve(refusal());
    });
    const sent = await show(false, (mark) => (mark.pulls[0]?.number === 1 ? first : success(mark)));
    await click("Mark #1 read");
    await click("Mark #3 read");
    expect(unreadNumbers()).toEqual([]);
    expect(sent.map((mark) => mark.pulls[0]?.number)).toEqual([1, 3]);
    await act(async () => rejectFirst());
    await waitFor(() => expect(unreadNumbers()).toEqual(["#1"]));
    expect(screen.queryByTitle("2 replies waiting for you")).toBeNull();
  });

  it("does not restore the old unread reason over a newer mark on the same row", async () => {
    let rejectBulk = () => {};
    const bulk = new Promise<Response>((resolve) => {
      rejectBulk = () => resolve(refusal());
    });
    const sent = await show(false, (mark) => (mark.pulls.length > 1 ? bulk : success(mark)));
    await inboxOption("Mark all read");
    await click("Mark #1 unread");
    expect(screen.getAllByRole("button", { name: "Mark #1 read" })[0]?.title).toBe(
      "Marked unread. Mark read",
    );
    await act(async () => rejectBulk());
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(unreadNumbers()).toEqual(["#1", "#3"]);
    expect(screen.getAllByRole("button", { name: "Mark #1 read" })[0]?.title).toBe(
      "Marked unread. Mark read",
    );
  });

  it("does not send a queued unread mark after the pull is opened", async () => {
    let finishFirst = () => {};
    const first = new Promise<Response>((resolve) => {
      finishFirst = () => resolve(Response.json({ changed: 1 }));
    });
    const sent = await show(false, (mark) => (mark.read ? first : success(mark)));
    await click("Mark #1 read");
    await click("Mark #1 unread");
    expect(sent.map((mark) => mark.read)).toEqual([true]);
    expect(unreadNumbers()).toContain("#1");

    const url = location.href;
    await act(() => void fireEvent.click(screen.getByText("Change 1")));
    history.replaceState(null, "", url);
    expect(unreadNumbers()).not.toContain("#1");

    await act(async () => finishFirst());
    expect(sent.map((mark) => mark.read)).toEqual([true]);
  });

  it("reloads server state when only part of a bulk request was applied", async () => {
    let partial = false;
    await show(
      false,
      () => {
        partial = true;
        return Response.json({ changed: 1 });
      },
      () =>
        partial
          ? {
              platforms: answer.platforms.map((p) => ({
                ...p,
                pulls: p.pulls.map((row) => (row.number === 1 ? { ...row, unread: false } : row)),
              })),
            }
          : answer,
    );
    await inboxOption("Mark all read");
    await waitFor(() => expect(unreadNumbers()).toEqual(["#3"]));
  });
});
