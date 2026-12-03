import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GraphRepoView } from "../../../src/shared/index.js";
import { clearCache } from "../cache.js";
import { CodeGraphs } from "./CodeGraphs.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearCache();
});

const repo = (latest: Partial<NonNullable<GraphRepoView["latest"]>> | null): GraphRepoView => ({
  id: "g1",
  platform: "github",
  host: "github.com",
  fullName: "octo/api",
  url: "https://github.com/octo/api",
  identity: "https://github.com/octo/api",
  branch: "main",
  latest: latest && {
    commit: "a".repeat(40),
    state: "done",
    files: 1200,
    bytes: 2_400_000,
    truncated: false,
    error: null,
    finishedAt: new Date().toISOString(),
    ...latest,
  },
});

function fakeApi(repos: GraphRepoView[], answers: Record<string, unknown> = {}) {
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url}`;
    if (key in answers) return Response.json(answers[key]);
    if (key === "GET /api/graphs/repos") return Response.json({ repos });
    return Response.json({ error: "not_found" }, { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

describe("the code graphs page", () => {
  it("lists each repository's newest build", async () => {
    fakeApi([repo({}), { ...repo({ state: "failed", error: "unlinked" }), id: "g2" }]);
    render(<CodeGraphs policy="keep" platforms={["github", "gitlab"]} />);
    await screen.findByText("Built");
    expect(screen.getAllByText("aaaaaaa")).toHaveLength(2);
    expect(screen.getAllByText(/^1,200 files · 2\.3 MB/)).toHaveLength(2);
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.getByText(/no longer connected to the platform/)).toBeTruthy();
    expect(screen.getAllByText("GitHub · main")).toHaveLength(2);
  });

  it("rebuilds a graph and shows the queued build", async () => {
    const fetch = fakeApi([repo({ state: "failed", error: "build_failed" })], {
      "POST /api/graphs/repos/g1/builds": { queued: true, repo: repo({ state: "queued" }) },
    });
    render(<CodeGraphs policy="keep" platforms={["github", "gitlab"]} />);
    fireEvent.click(await screen.findByRole("button", { name: "Rebuild" }));
    await screen.findByText("Queued");
    expect(fetch).toHaveBeenCalledWith(
      "/api/graphs/repos/g1/builds",
      expect.objectContaining({ method: "POST" }),
    );
    expect(screen.getByRole("button", { name: "Rebuild" }).hasAttribute("disabled")).toBe(true);
    // A purge leaves a running build to finish, so the row would not be empty.
    fireEvent.click(screen.getByRole("button", { name: "Actions for octo/api" }));
    const purge = await screen.findByRole("menuitem", { name: "Purge" });
    expect(purge.getAttribute("aria-disabled")).toBe("true");
  });

  it("purges a graph only after a second click, and puts it back when the server refuses", async () => {
    const fetch = fakeApi([repo({})]);
    render(<CodeGraphs policy="keep" platforms={["github", "gitlab"]} />);
    fireEvent.click(await screen.findByRole("button", { name: "Actions for octo/api" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Purge" }));
    expect(fetch).not.toHaveBeenCalledWith("/api/graphs/repos/g1/graphs", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Delete graphs" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/graphs/repos/g1/graphs",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
    await screen.findByRole("alert");
    expect(screen.getByText("Built")).toBeTruthy();
  });

  it("asks for consent before adding where the server keeps graphs only with it", async () => {
    fakeApi([]);
    render(<CodeGraphs policy="opt-in" platforms={["github", "gitlab"]} />);
    await screen.findByText("No code graphs yet");
    fireEvent.click(screen.getAllByRole("button", { name: "Add repositories" })[0] as HTMLElement);
    fireEvent.change(screen.getByLabelText("Search repositories"), {
      target: { value: "octo/api" },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Add octo/api on GitHub" }));
    const add = screen.getByRole("button", { name: "Add 1 repository" });
    expect(add.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /I own these repositories/ }));
    expect(add.hasAttribute("disabled")).toBe(false);
  });

  it("adds the picked repositories one after another and shows each GitLab hook's secret", async () => {
    const added = (fullName: string, platform: "github" | "gitlab") => ({
      repo: { ...repo({}), id: fullName, fullName, platform, latest: null },
      webhook:
        platform === "gitlab"
          ? { url: "https://ocra.example.com/api/graphs/webhooks/gitlab", secret: `s_${fullName}` }
          : { url: "https://ocra.example.com/api/webhooks/github" },
    });
    const sent: unknown[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/graphs/repos" && init?.method === "POST") {
          const body = JSON.parse(String(init.body));
          sent.push(body);
          return Response.json(added(body.fullName, body.platform));
        }
        if (url === "/api/graphs/repos") return Response.json({ repos: [] });
        return Response.json({
          platforms: [
            { platform: "github", repositories: [{ fullName: "octo/api" }] },
            { platform: "gitlab", repositories: [{ fullName: "pay/ledger" }] },
          ],
        });
      }),
    );
    render(<CodeGraphs policy="keep" platforms={["github", "gitlab"]} />);
    await screen.findByText("No code graphs yet");
    fireEvent.click(screen.getAllByRole("button", { name: "Add repositories" })[0] as HTMLElement);
    fireEvent.click(await screen.findByRole("checkbox", { name: "octo/api" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "pay/ledger" }));
    await act(
      async () => void fireEvent.click(screen.getByRole("button", { name: "Add 2 repositories" })),
    );
    expect(sent).toEqual([
      { platform: "github", fullName: "octo/api" },
      { platform: "gitlab", fullName: "pay/ledger" },
    ]);
    expect(screen.queryByRole("dialog")).toBeNull();
    const note = screen.getByRole("status");
    expect(note.textContent).toContain("s_pay/ledger");
    expect(note.textContent).not.toContain("octo/api");
  });

  it("says so where the server keeps none, and reads nothing", () => {
    const fetch = fakeApi([]);
    render(<CodeGraphs policy="off" platforms={["github", "gitlab"]} />);
    expect(screen.getByText("This server keeps no code graphs")).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});
