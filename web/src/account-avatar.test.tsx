import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Me } from "./api.js";
import { AccountMenu } from "./chrome.js";
import { forgetRecentPulls, recentPulls, rememberPull } from "./recent-pulls.js";
import { rememberSignedIn, wasSignedIn } from "./signed-in.js";
import { ToastProvider } from "./toast.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const me: Me = {
  login: "alice",
  githubId: null,
  githubUrl: null,
  avatarUrl: null,
  session: "web",
  since: "",
  codeGraphs: "off",
  autoReview: true,
  platforms: ["gitlab"],
};

it("marks an account without a picture, as a single sign-on one is, with its initial", () => {
  render(<AccountMenu me={me} />);
  const mark = screen.getByRole("button", { name: "Account: alice" }).querySelector(".avatar");
  expect(mark?.textContent).toBe("A");
});

it("reports a failed sign-out instead of leaving the current page", async () => {
  const fetch = vi.fn(async () => Response.json({ error: "internal" }, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  const current = location.href;
  render(
    <ToastProvider>
      <AccountMenu me={me} />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Account: alice" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
  expect(await screen.findByText(/Could not sign out/)).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith(
    "/api/auth/logout",
    expect.objectContaining({ method: "POST" }),
  );
  expect(location.href).toBe(current);
});

it("clears the local session and returns home when sign-out finds it already expired", async () => {
  vi.stubGlobal("localStorage", window.localStorage);
  vi.stubGlobal("location", { href: "/reviews" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ error: "unauthenticated" }, { status: 401 })),
  );
  rememberSignedIn(true);
  rememberPull({ to: "/pull/example", title: "Example pull request", ref: "#1" });
  try {
    render(
      <ToastProvider>
        <AccountMenu me={me} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Account: alice" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(location.href).toBe("/"));
    expect(wasSignedIn()).toBe(false);
    expect(recentPulls()).toEqual([]);
    expect(screen.queryByText(/Could not sign out/)).toBeNull();
  } finally {
    rememberSignedIn(false);
    forgetRecentPulls();
  }
});
