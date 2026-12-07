import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Me } from "./api.js";
import { AccountMenu } from "./chrome.js";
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
