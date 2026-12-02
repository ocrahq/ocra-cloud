import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PullMoreMenu } from "./more-menu.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const pull = { platform: "gitlab", repo: "group/project", number: 3 } as const;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Answers the draft read as an open pull request that is no draft, and writes with `write`. */
const stub = (write: () => Response) => {
  const fetch = vi.fn<Fetch>(async (_, init) =>
    init?.method === "POST" ? write() : Response.json({ state: "open", draft: false }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

const sentBody = (fetch: ReturnType<typeof stub>) => {
  const sent = fetch.mock.calls.find(([, init]) => init?.method === "POST");
  return { url: sent?.[0], body: JSON.parse(String(sent?.[1]?.body)) };
};

const pick = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  fireEvent.click(await screen.findByRole("menuitem", { name }));
};

it("sends the new title with the one the page read", async () => {
  const fetch = stub(() => Response.json({ outcome: "done" }));
  const onDone = vi.fn();
  render(<PullMoreMenu pull={pull} title="Fix the cache" state="open" onDone={onDone} />);
  await pick("Edit title");
  fireEvent.change(screen.getByLabelText("Pull request title"), { target: { value: "Fix it" } });
  fireEvent.click(screen.getByRole("button", { name: "Save title" }));
  await waitFor(() => expect(onDone).toHaveBeenCalledWith("Title", "done"));
  expect(sentBody(fetch)).toEqual({
    url: "/api/pulls/details",
    body: { ...pull, title: { from: "Fix the cache", to: "Fix it" } },
  });
});

it("says a title someone changed since was not overwritten", async () => {
  stub(() => Response.json({ error: "stale" }, { status: 409 }));
  render(<PullMoreMenu pull={pull} title="Fix the cache" state="open" onDone={vi.fn()} />);
  await pick("Edit title");
  fireEvent.change(screen.getByLabelText("Pull request title"), { target: { value: "Fix it" } });
  fireEvent.click(screen.getByRole("button", { name: "Save title" }));
  expect((await screen.findByRole("alert")).textContent).toContain("someone changed it");
});

it("closes an open merge request and offers to reopen a closed one, in GitLab's words", async () => {
  const fetch = stub(() => Response.json({ outcome: "done" }));
  const onDone = vi.fn();
  const { rerender } = render(
    <PullMoreMenu pull={pull} title="Fix the cache" state="open" onDone={onDone} />,
  );
  await pick("Close merge request");
  await waitFor(() => expect(onDone).toHaveBeenCalledWith("State", "done"));
  expect(sentBody(fetch)).toEqual({ url: "/api/pulls/state", body: { ...pull, state: "closed" } });
  rerender(<PullMoreMenu pull={pull} title="Fix the cache" state="closed" onDone={onDone} />);
  fireEvent.click(screen.getByRole("button", { name: "More actions" }));
  expect(await screen.findByRole("menuitem", { name: "Reopen merge request" })).toBeTruthy();
  expect(screen.queryByRole("menuitem", { name: "Edit title" })).toBeNull();
});

it("takes an open pull request back to a draft", async () => {
  const fetch = stub(() => Response.json({ outcome: "done" }));
  const onDone = vi.fn();
  render(<PullMoreMenu pull={pull} title="Fix the cache" state="open" onDone={onDone} />);
  await screen.findByRole("button", { name: "More actions" });
  await waitFor(() => expect(fetch).toHaveBeenCalled());
  await waitFor(async () => {
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Convert to draft" }));
  });
  await waitFor(() => expect(onDone).toHaveBeenCalledWith("Draft", "done"));
  expect(sentBody(fetch)).toEqual({ url: "/api/pulls/draft", body: { ...pull, draft: true } });
});
