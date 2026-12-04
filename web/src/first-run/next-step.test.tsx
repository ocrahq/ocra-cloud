import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetKeys } from "../account-keys.js";
import type { Me } from "../api.js";
import { type Enrolled, EnrollResults } from "../auto-review/enroll-results.js";
import { clearCache } from "../cache.js";
import { AutoReview } from "../pages/AutoReview.js";
import { Keys } from "../pages/Keys.js";
import { forgetProviders } from "../ui.js";
import { GetStarted } from "./get-started.js";
import { NextSetupStep } from "./step-action.js";

// A new account is led from each setup step to the next on the page where it
// did the step, without going back to the inbox's card to find it.

const me: Me = {
  login: "new-user",
  githubId: 1,
  githubUrl: "https://github.com",
  avatarUrl: null,
  session: "web",
  since: "",
  codeGraphs: "off",
  autoReview: true,
  platforms: ["github"],
};
const openai = {
  name: "openai",
  label: "OpenAI",
  group: "Major",
  base: "https://api.openai.com",
  paths: ["/v1/chat/completions"],
};
const key = {
  provider: "openai",
  managed: false,
  last4: "0000",
  createdAt: "2026-12-01T00:00:00Z",
  checkable: true,
  lastUsedAt: null,
  calls7d: 0,
  checkStatus: "ok",
  checkedAt: null,
};

type Account = { keys?: number; enrolled?: string[]; pulls?: { repo: string; number: number }[] };

function serve(o: Account) {
  let keys = o.keys ?? 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const path = String(input).replace(/^\/api/, "");
      if (init?.method === "PUT") {
        keys += 1;
        return Response.json({ check: { status: "ok" } });
      }
      if (path === "/platforms/repos")
        return Response.json({
          sharing: false,
          platforms: [
            {
              platform: "github",
              host: "github.com",
              linked: true,
              failed: false,
              more: false,
              installUrl: "https://github.com/apps/ocra-cloud/installations/new",
              repositories: [{ id: "1", fullName: "acme/retry", private: true }],
            },
          ],
        });
      if (path === "/platforms/pulls")
        return Response.json({ platforms: [{ platform: "github", pulls: o.pulls ?? [] }] });
      if (path === "/providers") return Response.json({ providers: [openai] });
      if (path === "/keys") return Response.json({ keys: Array(keys).fill(key) });
      if (path === "/auto-review/repos")
        return Response.json({
          repos: (o.enrolled ?? []).map((fullName) => ({ platform: "github", fullName })),
        });
      if (path === "/sessions") return Response.json({ sessions: [] });
      if (path.startsWith("/reviews"))
        return Response.json({ summary: { reviews: 0 }, reviews: [], reviewers: {}, days: 90 });
      return Response.json({}, { status: 404 });
    }),
  );
}

beforeEach(async () => {
  await clearCache();
  localStorage.clear();
});
afterEach(() => {
  forgetKeys();
  forgetProviders();
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

describe("the step after the one a page just did", () => {
  it("is offered in the key drawer once the provider accepts the key", async () => {
    serve({});
    render(<Keys next={<NextSetupStep hosted after="key" />} />);
    fireEvent.click(await screen.findByRole("button", { name: "Add your first key" }));
    const drawer = await screen.findByRole("dialog");
    fireEvent.click(within(drawer).getByText("OpenAI"));
    expect(within(drawer).queryByRole("link")).toBeNull();
    fireEvent.change(within(drawer).getByLabelText("API key"), {
      target: { value: "sk-synthetic-0000" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: "Save and test" }));
    const next = await within(drawer).findByRole("link", { name: "Set up auto review" });
    expect(next.getAttribute("href")).toBe("/auto-review?add");
    expect(within(drawer).queryByRole("button", { name: "Save and test" })).toBeNull();
    expect(within(drawer).getByRole("heading").textContent).toBe("Add OpenAI key");
    expect(drawer.textContent).not.toContain("replaces the current key");
  });

  it("opens the repository picker with the page it leads to", async () => {
    serve({ keys: 1 });
    history.replaceState(null, "", "/auto-review?add");
    render(<AutoReview platforms={["github"]} />);
    const picker = await screen.findByRole("dialog");
    expect(await within(picker).findByText("acme/retry")).toBeTruthy();
    fireEvent.click(within(picker).getByRole("button", { name: "Cancel" }));
    expect(location.search).toBe("");
  });

  it("leads from the added repositories to a pull request ocra can review now", async () => {
    serve({ keys: 1, enrolled: ["acme/retry"], pulls: [{ repo: "acme/retry", number: 20 }] });
    const added = { fullName: "acme/retry", outcome: "enrolled" } as Enrolled["result"];
    const results: Enrolled[] = [{ platform: "github", result: added }];
    render(
      <EnrollResults
        results={results}
        onDone={() => {}}
        next={<NextSetupStep hosted after="enroll" />}
      />,
    );
    const next = await screen.findByRole("link", { name: "Review a pull request" });
    expect(next.getAttribute("href")).toBe("/pull/github/acme%2Fretry/20");
  });

  it("gives the first review a button only when a pull request under review is open", async () => {
    serve({ keys: 1, enrolled: ["acme/retry"], pulls: [{ repo: "acme/other", number: 3 }] });
    render(<GetStarted me={me} />);
    const current = await screen.findByRole("listitem", { current: "step" });
    expect(current.textContent).toContain("Open a pull request in a repository under auto review");
    expect(within(current).queryByRole("link")).toBeNull();
    cleanup();
    await clearCache();
    serve({ keys: 1, enrolled: ["acme/retry"], pulls: [{ repo: "acme/retry", number: 20 }] });
    render(<GetStarted me={me} />);
    const link = await screen.findByRole("link", { name: "Review a pull request" });
    expect(link.getAttribute("href")).toBe("/pull/github/acme%2Fretry/20");
  });
});
