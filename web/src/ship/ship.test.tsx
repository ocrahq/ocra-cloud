import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AutoReviewRepoView } from "../../../src/shared/index.js";
import type { Me } from "../api.js";
import { ShipSettings } from "../pages/ShipSettings.js";
import { matchRoute } from "../routes.js";
import { Frame } from "../shell.js";
import { LevelMenu } from "./level-menu.js";
import { RepoShip } from "./repo-ship.js";
import { ShipBox } from "./ship-box.js";
import { forgetShip } from "./state.js";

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

const SETTINGS = {
  mode: "classic",
  setUp: false,
  newRepos: "asked",
  mine: "repository",
  custom: { findings: true, checks: true, drafts: false },
};

const REPO = {
  id: "rr1",
  platform: "github",
  host: "github.com",
  fullName: "octo/api",
  depth: "standard",
  automatic: true,
  learn: "merge",
  mend: "propose",
  latest: null,
  ship: {
    level: "asked",
    checks: true,
    conflicts: true,
    drafts: false,
    runsFor: null,
    excluded: [],
    rounds: 6,
  },
};

type Sent = { method: string; url: string; body: unknown };

const ADMIN_URL = "/api/auto-review/ship/admin";
const ADMIN = { repos: { rr1: true } };

/** The server as Ship mode's pages read it; what they write is kept in `sent`. */
function server(settings: Record<string, unknown>, routes: Record<string, unknown> = {}) {
  const sent: Sent[] = [];
  let now = { ...SETTINGS, ...settings };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (method !== "GET") sent.push({ method, url, body });
      if (url === "/api/auto-review/ship") {
        if (method === "PUT") {
          const { repos: _, ...own } = body as Record<string, unknown>;
          now = { ...now, ...own };
        }
        return Response.json(now);
      }
      if (url === "/api/auto-review/repos") return Response.json({ repos: [REPO] });
      if (url === ADMIN_URL) return Response.json(ADMIN);
      const path = url.split("?")[0] as string;
      if (path in routes) return Response.json(routes[path]);
      return Response.json({}, { status: 404 });
    }),
  );
  return sent;
}

afterEach(() => {
  cleanup();
  forgetShip();
  vi.unstubAllGlobals();
  localStorage.removeItem("ocra.ship");
});

const frame = () =>
  render(
    <Frame me={me} route={matchRoute("/")?.route} path="/">
      <p>page</p>
    </Frame>,
  );

describe("the mode switch", () => {
  it("opens the setup on the first click, and finishing it turns Ship mode on", async () => {
    history.replaceState(null, "", "/");
    const sent = server({});
    frame();
    const eyes = await screen.findByRole("button", { name: "Classic mode. Set up Ship mode" });
    fireEvent.click(eyes);
    expect(await screen.findByText("ocra takes each pull request to ready to merge")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("radio", { name: /^Ship/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    // Before the first setup a repository does what Classic does: keeping it says so.
    expect(await screen.findAllByRole("cell", { name: "Review only" })).toHaveLength(2);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Turn on Ship mode" }));
    });
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent).toEqual([
      {
        method: "PUT",
        url: "/api/auto-review/ship",
        body: { setUp: true, newRepos: "ship", repos: { rr1: "review" } },
      },
      { method: "PUT", url: "/api/auto-review/ship", body: { mode: "ship" } },
    ]);
    expect(await screen.findByRole("link", { name: /Pull requests/ })).toBeTruthy();
  });

  it("gives every repository the chosen level when asked to", async () => {
    history.replaceState(null, "", "/");
    const sent = server({});
    frame();
    fireEvent.click(await screen.findByRole("button", { name: "Classic mode. Set up Ship mode" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("radio", { name: /^Use Fix when asked/ }));
    await screen.findByRole("cell", { name: "octo/api" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Turn on Ship mode" }));
    });
    await waitFor(() => expect(sent).toHaveLength(2));
    // The repository already stands at Fix when asked, so nothing of it is sent.
    expect(sent[0]?.body).toEqual({ setUp: true, newRepos: "asked", repos: {} });
  });

  it("switches straight back and forth once set up", async () => {
    history.replaceState(null, "", "/");
    const sent = server({ setUp: true });
    frame();
    await act(async () => {
      fireEvent.click(
        await screen.findByRole("button", { name: "Classic mode. Switch to Ship mode" }),
      );
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent).toEqual([{ method: "PUT", url: "/api/auto-review/ship", body: { mode: "ship" } }]);
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Ship mode. Switch to Classic" }));
    });
    expect(sent[1]?.body).toEqual({ mode: "classic" });
    expect(await screen.findByRole("link", { name: /Inbox/ })).toBeTruthy();
  });
});

describe("Ship mode's settings", () => {
  const effect = async () => {
    const terms = await screen.findAllByRole("term");
    return Object.fromEntries(
      terms.map((t) => [t.textContent, t.nextElementSibling?.textContent ?? ""]),
    );
  };

  it("sums up what is in effect, and follows a change made below it", async () => {
    server({
      mode: "ship",
      setUp: true,
      mine: "custom",
      custom: { findings: true, checks: false, drafts: true },
      mergeMine: false,
    });
    render(<ShipSettings />);
    expect(await screen.findByText("In effect now")).toBeTruthy();
    await waitFor(async () =>
      expect(await effect()).toEqual({
        "Your pull requests": "Fixes critical findings and warnings, drafts included",
        Merging: "You merge your pull requests",
        Repositories: "1 at Fix when asked",
        "New repositories": "Start at Fix when asked",
      }),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Merge my pull requests when ready" }));
    });
    await waitFor(async () => expect((await effect()).Merging).toMatch(/^Merges yours as you/));
  });

  it("says what Ship would do while it is off", async () => {
    server({ mode: "classic", setUp: true, mine: "asked" });
    render(<ShipSettings />);
    expect(await screen.findByText("When Ship mode is on")).toBeTruthy();
    expect((await effect())["Your pull requests"]).toBe(
      "Fixes only when you comment @ocra-cloud fix",
    );
  });
});

describe("the rail in Ship mode", () => {
  it("keeps Classic's places in Classic's order, the inbox named Pull requests", async () => {
    history.replaceState(null, "", "/");
    server({ mode: "ship", setUp: true });
    frame();
    await screen.findByRole("link", { name: /Pull requests/ });
    const rail = screen.getByRole("navigation", { name: "Console" });
    const places = [...rail.querySelectorAll(".rail-link .rail-label")].map((l) => l.textContent);
    expect(places.slice(0, 5)).toEqual([
      "Pull requests",
      "Reviews",
      "Findings",
      "Repositories",
      "Insights",
    ]);
    expect(screen.queryByRole("button", { name: /More/ })).toBeNull();
  });
});

describe("Ship on a pull request", () => {
  const PULL = { platform: "github", repo: "octo/api", number: 7 };
  const mend = (loop: Record<string, unknown> | null, timeline: unknown[] = []) => ({
    level: "commit",
    loop,
    items: [],
    checks: [],
    conflicts: [],
    resolves: true,
    suggests: false,
    ship: { level: "ship", from: "repository", held: null, rounds: 3, timeline },
  });

  it("stops the fixes under way", async () => {
    const running = mend({
      state: "running",
      outcome: null,
      error: null,
      finishedAt: null,
      rounds: 0,
    });
    const stopped = mend({
      state: "done",
      outcome: "stopped",
      error: null,
      finishedAt: "x",
      rounds: 1,
    });
    let reads = 0;
    const sent: Sent[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          sent.push({ method: "POST", url, body: JSON.parse(String(init.body)) });
          return Response.json({ outcome: "stopped", mend: stopped });
        }
        reads += 1;
        return Response.json(sent.length ? stopped : running);
      }),
    );
    render(<ShipBox pull={PULL} description="" />);
    expect(await screen.findByText("Fixing")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop shipping" }));
    });
    expect(sent).toEqual([{ method: "POST", url: "/api/auto-review/mends/stop", body: PULL }]);
    expect(await screen.findByText("Stopped")).toBeTruthy();
    expect(reads).toBeGreaterThan(1);
    expect(screen.queryByRole("button", { name: "Stop shipping" })).toBeNull();
  });

  it("counts the rounds against the repository's, and says when they are used", async () => {
    const views = [
      mend({ state: "running", outcome: null, error: null, finishedAt: null, rounds: 1 }),
      mend({ state: "done", outcome: "committed", error: null, finishedAt: "x", rounds: 3 }),
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(views.shift())),
    );
    const { unmount } = render(<ShipBox pull={PULL} description="" />);
    expect(await screen.findByText("Round 2 of 3")).toBeTruthy();
    expect(screen.getByText("Fixing round 2")).toBeTruthy();
    unmount();
    render(<ShipBox pull={PULL} description="" />);
    expect(await screen.findByText("Rounds used")).toBeTruthy();
    expect(screen.getByText("3 of 3 rounds")).toBeTruthy();
    expect(screen.getByText(/Fixes more only when someone asks/)).toBeTruthy();
  });

  it("tells what ocra did, from the first review to the merge", async () => {
    const at = new Date(Date.now() - 60_000).toISOString();
    const done = { state: "done", outcome: "committed", error: null, finishedAt: at, rounds: 1 };
    const timeline = [
      { kind: "reviewed", at, head: "a".repeat(40), critical: 0, warning: 2 },
      { kind: "fixed", at, commit: "b".repeat(40), fixed: 2, left: 0 },
      { kind: "reviewed", at, head: "b".repeat(40), critical: 0, warning: 0 },
      { kind: "merge_armed", at, by: "octocat" },
      { kind: "merged", at, by: "octocat" },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(mend(done, timeline))),
    );
    render(<ShipBox pull={PULL} description="" />);
    const steps = await screen.findByRole("list", { name: "What ocra did" });
    const read = (step: Element) =>
      [".ship-step-text", ".ship-step-meta"]
        .map((part) => step.querySelector(part)?.textContent)
        .filter(Boolean)
        .join(" / ");
    expect([...steps.children].map(read)).toEqual([
      "Reviewed aaaaaaa / 2 warnings",
      "Fixed 2 findings in bbbbbbb",
      "Reviewed bbbbbbb / Nothing to fix",
      "Set to merge as octocat",
      "Merged as octocat",
    ]);
  });

  it("keeps what ocra did on a merged pull request, with nothing left to steer", async () => {
    const at = new Date(Date.now() - 60_000).toISOString();
    const done = { state: "done", outcome: "committed", error: null, finishedAt: at, rounds: 1 };
    const timeline = [
      { kind: "reviewed", at, head: "a".repeat(40), critical: 0, warning: 1 },
      { kind: "fixed", at, commit: "b".repeat(40), fixed: 1, left: 0 },
      { kind: "merged", at, by: "octocat" },
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(mend(done, timeline))),
    );
    render(<ShipBox pull={PULL} description="" settled />);
    expect(await screen.findByText("Shipped")).toBeTruthy();
    expect(screen.getByRole("list", { name: "What ocra did" }).children).toHaveLength(3);
    expect(screen.queryByText("1 of 3 rounds")).toBeNull();
  });

  it("says it is watching, not shipping, while nothing is being fixed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(mend(null))),
    );
    render(<ShipBox pull={PULL} description="" />);
    expect(await screen.findByText("Watching")).toBeTruthy();
    expect(screen.getByText("Fixes what the review of the next commit finds.")).toBeTruthy();
    expect(screen.queryByText("Shipping")).toBeNull();
  });

  it("says why ocra only fixes when asked on a pull request that opts out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(mend(null))),
    );
    render(<ShipBox pull={PULL} description={"Notes\n<!-- ocra-ship: off -->"} />);
    expect(await screen.findByText("Fixes when asked")).toBeTruthy();
    expect(screen.getByText(/description opts out of Ship/)).toBeTruthy();
  });
});

describe("a repository's Ship level", () => {
  it("is saved as soon as it is picked, and goes back if refused", async () => {
    const sent: Sent[] = [];
    let refuse = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === ADMIN_URL) return Response.json(ADMIN);
        const body = JSON.parse(String(init?.body));
        sent.push({ method: String(init?.method), url, body });
        if (refuse) return Response.json({ error: "rate_limited" }, { status: 429 });
        return Response.json({ ...REPO.ship, ...body });
      }),
    );
    const changed = vi.fn();
    render(<LevelMenu r={REPO as unknown as AutoReviewRepoView} onChanged={changed} />);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Ship level of octo/api: Fix when asked" }),
      ).toHaveProperty("disabled", false),
    );
    fireEvent.click(screen.getByRole("button", { name: "Ship level of octo/api: Fix when asked" }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Ship/ }));
    });
    expect(sent).toEqual([
      { method: "PUT", url: "/api/auto-review/repos/rr1/ship", body: { level: "ship" } },
    ]);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Ship level of octo/api: Ship" })).toBeTruthy();
    refuse = true;
    fireEvent.click(screen.getByRole("button", { name: "Ship level of octo/api: Ship" }));
    await act(async () => {
      fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Review only/ }));
    });
    expect(
      await screen.findByRole("button", { name: "Ship level of octo/api: Ship" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});

describe("a repository's Ship options", () => {
  it("save the rounds Ship starts on one pull request", async () => {
    const sent: Sent[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === ADMIN_URL) return Response.json(ADMIN);
        const body = JSON.parse(String(init?.body));
        sent.push({ method: String(init?.method), url, body });
        return Response.json({ ...REPO.ship, level: "ship", ...body });
      }),
    );
    const r = { ...REPO, ship: { ...REPO.ship, level: "ship" } };
    render(<RepoShip r={r as unknown as AutoReviewRepoView} onChanged={() => {}} />);
    const rounds = screen.getByRole("group", {
      name: "Fix rounds Ship starts on one pull request in octo/api",
    });
    await act(async () => {
      fireEvent.click(within(rounds).getByRole("button", { name: "3" }));
    });
    expect(sent).toEqual([
      { method: "PUT", url: "/api/auto-review/repos/rr1/ship", body: { rounds: 3 } },
    ]);
  });
});

describe("a repository's fix instructions", () => {
  it("are saved when asked, trimmed", async () => {
    const sent: Sent[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === ADMIN_URL) return Response.json(ADMIN);
        const body = JSON.parse(String(init?.body));
        sent.push({ method: String(init?.method), url, body });
        return Response.json({ ...REPO.ship, level: "ship", ...body });
      }),
    );
    const r = { ...REPO, ship: { ...REPO.ship, level: "ship" } };
    render(<RepoShip r={r as unknown as AutoReviewRepoView} onChanged={() => {}} />);
    const save = screen.getByRole("button", { name: "Save instructions" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByLabelText("Fix instructions"), {
      target: { value: " Use early returns. " },
    });
    await act(async () => {
      fireEvent.click(save);
    });
    expect(sent).toEqual([
      {
        method: "PUT",
        url: "/api/auto-review/repos/rr1/ship",
        body: { instructions: "Use early returns." },
      },
    ]);
  });
});

describe("a repository the user does not administer", () => {
  it("shows its Ship level and options read only", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ repos: { rr1: false } })),
    );
    const r = REPO as unknown as AutoReviewRepoView;
    render(
      <>
        <LevelMenu r={r} onChanged={() => {}} />
        <RepoShip r={r} onChanged={() => {}} />
      </>,
    );
    expect(
      await screen.findByText("Only admins of this repository on GitHub change its Ship settings."),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Ship level of octo/api: Fix when asked" }),
    ).toHaveProperty("disabled", true);
    expect(screen.getByRole("group", { name: /Fix rounds/ }).closest("fieldset")).toHaveProperty(
      "disabled",
      true,
    );
  });
});
