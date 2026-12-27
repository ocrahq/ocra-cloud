import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Me } from "./api.js";
import { forgetRecentPulls, recentPulls, rememberPull } from "./recent-pulls.js";
import { matchRoute } from "./routes.js";
import { Frame, routeTitle } from "./shell.js";
import { ToastProvider } from "./toast.js";
import { PageHead } from "./ui.js";

const me: Me = {
  login: "sample-user",
  githubId: null,
  githubUrl: "https://github.com",
  avatarUrl: null,
  session: "web",
  since: "2026-11-01T00:00:00Z",
  codeGraphs: "keep",
  autoReview: true,
  platforms: ["github", "gitlab"],
};

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    if (url === "/api/notifications/feed/unread") return Response.json({ unread: 0 });
    if (url === "/api/auto-review/ship") return Response.json({ mode: "classic" });
    return Response.json({ error: "not_found" }, { status: 404 });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a grouped place's page menu", () => {
  it("lists the place's pages by group from the bar's page name, the open one marked", async () => {
    render(
      <Frame me={me} route={matchRoute("/sessions")?.route} path="/sessions">
        <p>page</p>
      </Frame>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "CLI & sessions: go to another Settings page" }),
    );
    const open = await screen.findByRole("menuitem", { name: "CLI & sessions" });
    expect(open.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("menuitem", { name: "Audit log" }).getAttribute("aria-current")).toBe(
      null,
    );
    expect(screen.getByRole("group", { name: "Models & spend" })).toBeTruthy();
  });

  it("names a place's first page by its own name, not the place's", async () => {
    render(
      <Frame me={me} route={matchRoute("/repositories")?.route} path="/repositories">
        <p>page</p>
      </Frame>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Overview: go to another Repositories page" }),
    );
    expect(await screen.findByRole("menuitem", { name: "Code graphs" })).toBeTruthy();
  });
});

describe("command menu", () => {
  it("opens on Ctrl+K, finds a page by its place's name and goes there", async () => {
    history.replaceState(null, "", "/");
    render(
      <Frame me={me} route={matchRoute("/")?.route} path="/">
        <p>page</p>
      </Frame>,
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = await screen.findByPlaceholderText("Search or go to…");
    fireEvent.change(input, { target: { value: "insights" } });
    const usage = await screen.findByRole("option", { name: /^Usage/ });
    expect(screen.queryByRole("option", { name: /^Inbox/ })).toBeNull();
    fireEvent.click(usage);
    expect(location.pathname).toBe("/usage");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("reports a failed sign-out without navigating away", async () => {
    history.replaceState(null, "", "/reviews");
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url) =>
        String(url).endsWith("/auth/logout")
          ? Response.json({ error: "internal" }, { status: 503 })
          : Response.json({ error: "not_found" }, { status: 404 }),
      );
    render(
      <ToastProvider>
        <Frame me={me} route={matchRoute("/reviews")?.route} path="/reviews">
          <p>page</p>
        </Frame>
      </ToastProvider>,
    );
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    fireEvent.click(await screen.findByRole("option", { name: "Sign out" }));
    expect(await screen.findByText(/Could not sign out/)).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/logout",
      expect.objectContaining({ method: "POST" }),
    );
    expect(location.pathname).toBe("/reviews");
  });
});

describe("theme", () => {
  it("is chosen from the command menu and kept in this browser", async () => {
    history.replaceState(null, "", "/");
    localStorage.removeItem("ocra.theme");
    render(
      <Frame me={me} route={matchRoute("/")?.route} path="/">
        <p>page</p>
      </Frame>,
    );
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = await screen.findByPlaceholderText("Search or go to…");
    fireEvent.change(input, { target: { value: "dark" } });
    fireEvent.click(await screen.findByRole("option", { name: /Use the dark theme/ }));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("ocra.theme")).toBe("dark");
    localStorage.removeItem("ocra.theme");
  });
});

describe("rail", () => {
  it("carries each place's name, and leaves its keys to the tip", () => {
    history.replaceState(null, "", "/");
    render(
      <Frame me={me} route={matchRoute("/")?.route} path="/">
        <p>page</p>
      </Frame>,
    );
    const insights = screen.getByRole("link", { name: "Insights" });
    expect(insights.getAttribute("title")).toBeNull();
    expect(insights.querySelector(".rail-label")?.textContent).toBe("Insights");
    expect(insights.querySelector("kbd")).toBeNull();
  });

  it("expands and collapses the side rail on click and keeps the choice in this browser", () => {
    history.replaceState(null, "", "/");
    localStorage.removeItem("ocra.rail");
    const { container } = render(
      <Frame me={me} route={matchRoute("/")?.route} path="/">
        <p>page</p>
      </Frame>,
    );
    const slot = container.querySelector(".rail-slot");
    expect(slot?.classList.contains("is-open")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(slot?.classList.contains("is-open")).toBe(true);
    expect(localStorage.getItem("ocra.rail")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(slot?.classList.contains("is-open")).toBe(false);
    expect(localStorage.getItem("ocra.rail")).toBeNull();
  });
});

describe("page head", () => {
  const head = (path: string) => {
    history.replaceState(null, "", path);
    render(
      <Frame me={me} route={matchRoute(path)?.route} path={path}>
        <PageHead title="Title" sub="What the page is for." note="What it does with your code." />
      </Frame>,
    );
    return screen.getByRole("heading", { level: 1, name: "Title" });
  };

  it("leaves a place's tab to the bar's name, keeping only its note", () => {
    expect(head("/findings").className).toBe("sr-only");
    expect(screen.queryByText("What the page is for.")).toBeNull();
    expect(screen.getByText("What it does with your code.")).not.toBeNull();
  });

  it("keeps a settings page's title and sentence", () => {
    expect(head("/sessions").className).toBe("");
    expect(screen.getByText("What the page is for.")).not.toBeNull();
  });
});

describe("recent pull requests", () => {
  it("offers the ones opened last before anything is typed", async () => {
    history.replaceState(null, "", "/pull/github/acme%2Fweb/8");
    rememberPull({ to: "/pull/github/acme/web/7", title: "Cache the pricing", ref: "acme/web #7" });
    rememberPull({ to: "/pull/github/acme/web/8", title: "Open right now", ref: "acme/web #8" });
    render(
      <Frame me={me} route={matchRoute("/")?.route} path="/">
        <p>page</p>
      </Frame>,
    );
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const recent = await screen.findByRole("option", { name: /Cache the pricing/ });
    expect(screen.queryByRole("option", { name: /Open right now/ })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Search or go to…"), {
      target: { value: "usage" },
    });
    await waitFor(() => expect(recent.isConnected).toBe(false));
    forgetRecentPulls();
    expect(recentPulls()).toEqual([]);
  });
});

describe("the tab's name", () => {
  it("names a place's own page as the mode's bar does", () => {
    const inbox = matchRoute("/", me)?.route;
    expect(routeTitle(inbox, false)).toBe("Inbox");
    expect(routeTitle(inbox, true)).toBe("Pull requests");
    expect(routeTitle(matchRoute("/live", me)?.route, true)).toBe("Live");
    expect(routeTitle(matchRoute("/insights", me)?.route, false)).toBe("Insights");
  });
});

describe("the page bar", () => {
  it("names a pull request by its repository and number, under its place", () => {
    const path = "/pull/github/octo%2Fapi/7";
    render(
      <Frame me={me} route={matchRoute(path)?.route} path={path}>
        <p>page</p>
      </Frame>,
    );
    expect(document.querySelector(".crumb-here")?.textContent).toBe("octo/api #7");
  });
});
