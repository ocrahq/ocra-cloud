import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TestPlanView } from "../../../src/shared/index.js";
import { clearCache } from "../cache.js";
import { ErrorBoundary } from "../page-error.js";
import { ReviewDetail } from "./ReviewDetail.js";
import { PlatformThread } from "./review-finding.js";

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearCache();
});

const review = (learnings: string[] | null) => ({
  review: {
    id: "r1",
    runId: "run",
    repo: "abcd1234",
    source: "local",
    verdict: "approved_with_comments",
    complete: true,
    critical: 0,
    warning: 0,
    suggestion: 0,
    createdAt: new Date().toISOString(),
    prRepository: null,
    prNumber: null,
    learnings,
  },
  findings: [],
  walkthrough: null,
});

function serve(learnings: string[] | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url === "/api/reviews/r1"
        ? Response.json(review(learnings))
        : Response.json({ error: "not_found" }, { status: 404 }),
    ),
  );
}

describe("a review's properties", () => {
  it("ignores a malformed finding fragment and still shows the review", async () => {
    serve([]);
    const previousUrl = location.href;
    history.replaceState(null, "", "/reviews/r1#finding-%");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(
        <ErrorBoundary>
          <ReviewDetail id="r1" graphs={false} />
        </ErrorBoundary>,
      );
      expect(await screen.findByRole("heading", { name: "Review of abcd1234" })).toBeTruthy();
      expect(screen.queryByText("This page could not be shown")).toBeNull();
    } finally {
      history.replaceState(null, "", previousUrl);
      consoleError.mockRestore();
    }
  });

  it("name the learnings its reviewers were given", async () => {
    serve(["refund-cap", "ledger-order"]);
    render(<ReviewDetail id="r1" graphs={false} />);
    const props = await screen.findByRole("complementary", { name: "Properties" });
    expect(within(props).getByText("Learnings")).toBeTruthy();
    expect(within(props).getByText("refund-cap")).toBeTruthy();
    expect(within(props).getByText("ledger-order")).toBeTruthy();
  });

  it("leave learnings out when the review was given none", async () => {
    serve([]);
    render(<ReviewDetail id="r1" graphs={false} />);
    const props = await screen.findByRole("complementary", { name: "Properties" });
    expect(within(props).queryByText("Learnings")).toBeNull();
    expect(within(props).getByText("Approved with comments")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Review of abcd1234");
  });
});

describe("opening a test from repository knowledge", () => {
  const plan: TestPlanView = {
    reviewId: "r1",
    repository: "https://github.com/octo/api",
    head: "a".repeat(40),
    number: 7,
    evidence: {
      version: 1,
      baseSha: "b".repeat(40),
      historyDepth: 12,
      suggestions: [
        { path: "one/login.test.ts", via: ["one.ts"] },
        { path: "two/login.test.ts", via: ["two.ts"] },
      ],
    },
    priorRelevant: [0, 2],
    revision: 0,
    decisions: [],
  };
  const detail = {
    ...review([]),
    review: {
      ...review([]).review,
      source: "github",
      prHeadSha: plan.head,
      prNumber: plan.number,
      prRepository: plan.repository,
    },
    hasTestPlan: true,
  };
  const previous = location.href;
  const scroll = Element.prototype.scrollIntoView;
  afterEach(() => {
    history.replaceState(null, "", previous);
    Element.prototype.scrollIntoView = scroll;
  });
  function show(fragment: string, load = async () => Response.json({ plan })) {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    history.replaceState(null, "", `/reviews/r1${fragment}`);
    const request = vi.fn(async (url: string, _init: RequestInit) => {
      if (url === "/api/reviews/r1") return Response.json(detail);
      if (url === "/api/reviews/r1/tests") return load();
      return Response.json({ error: "not_found" }, { status: 404 });
    });
    vi.stubGlobal("fetch", request);
    const view = render(<ReviewDetail id="r1" graphs={false} />);
    return { ...view, request, scrolled };
  }
  const suggestions = () => screen.findByRole("region", { name: "Test evidence" });

  it("opens and focuses only the requested suggestion even with identical basenames, without a write", async () => {
    const { request, scrolled } = show("#test-2");
    const panels = (await suggestions()).querySelectorAll("details");
    const selected = panels.item(1);
    const summary = selected.querySelector("summary");
    await waitFor(() => expect(document.activeElement).toBe(summary));
    expect(panels.item(0).open).toBe(false);
    expect(selected.open).toBe(true);
    expect(scrolled.mock.contexts).toEqual([summary]);
    const path = summary?.getAttribute("aria-describedby");
    expect(document.getElementById(path ?? "")?.textContent).toBe("two/login.test.ts");
    expect(within(selected).getByRole("button", { name: "Relevant" })).toBeTruthy();
    expect(
      request.mock.calls.every(
        ([url, init]) => !url.includes("#") && (!init.method || init.method === "GET"),
      ),
    ).toBe(true);
  });

  it.each(["", "#test-0", "#test-01", "#test-%32", "#test-3", "#test-1.5"])(
    "keeps the normal review for an absent or invalid target %s",
    async (hash) => {
      const { scrolled } = show(hash);
      expect((await suggestions()).querySelector("details[open]")).toBeNull();
      expect(scrolled).not.toHaveBeenCalled();
    },
  );

  it("keeps keyboard navigation in control while the review itself is loading", async () => {
    const { scrolled } = show("#test-1");
    fireEvent.keyDown(document, { key: "Tab" });
    expect((await suggestions()).querySelector("details[open]")).toBeNull();
    expect(scrolled).not.toHaveBeenCalled();
  });

  it.each([
    "focus",
    "navigation",
    "withdrawn",
    "failed",
    "other review",
    "other PR",
    "other repository",
    "other head",
  ])("waits for a fresh plan and abandons the jump on %s", async (reason) => {
    const first = show("");
    await suggestions();
    first.unmount();
    let finish!: (response: Response) => void;
    const delayed = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    const load = vi.fn(() => delayed);
    const { scrolled } = show("#test-2", load);
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("region", { name: "Test evidence" })).toBeNull();
    if (reason === "focus") {
      const other = screen.getAllByRole("link")[0];
      if (!other) throw new Error("expected a review link");
      other.focus();
      other.blur();
    }
    if (reason === "navigation") history.replaceState(null, "", "/reviews/r2#test-2");
    const now = {
      ...plan,
      ...(reason === "other review" && { reviewId: "r2" }),
      ...(reason === "other PR" && { number: 8 }),
      ...(reason === "other repository" && { repository: "https://github.com/octo/other" }),
      ...(reason === "other head" && { head: "c".repeat(40) }),
    };
    await act(async () => {
      finish(
        reason === "failed"
          ? Response.json({ error: "not_found" }, { status: 404 })
          : Response.json({ plan: reason === "withdrawn" ? null : now }),
      );
    });
    if (reason === "focus" || reason === "navigation") {
      expect((await suggestions()).querySelector("details[open]")).toBeNull();
    } else {
      expect(screen.queryByRole("region", { name: "Test evidence" })).toBeNull();
    }
    expect(scrolled).not.toHaveBeenCalled();
  });
});

describe("a finding's fix on its review", () => {
  const finding = {
    id: "f1",
    fingerprint: "fp",
    reviewer: "correctness",
    severity: "critical",
    category: null,
    verification: "confirmed",
    file: "src/refund.ts",
    lineStart: 11,
    lineEnd: 11,
    title: "Refund can exceed what was captured",
    body: "The check uses the charge's amount.",
    suggestion: null,
    code: "if (amount > charge.amount) {",
    redacted: false,
    truncated: false,
    evidence: ["`charge.amount` ignores earlier refunds", "No caller checks the sum"],
    status: "open",
    fix: { startLine: 11, endLine: 11, replacement: "if (amount > left) {\n" },
    issue: null,
  };
  const ofPull = {
    ...review([]),
    review: {
      ...review([]).review,
      source: "github",
      prRepository: "https://github.com/octo/api",
      prNumber: 7,
      prHeadSha: "a".repeat(40),
    },
    findings: [finding],
  };

  it("is titled by the pull request it reviewed, with the head under how it ran", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/reviews/r1"
          ? Response.json(ofPull)
          : Response.json({ error: "not_found" }, { status: 404 }),
      ),
    );
    render(<ReviewDetail id="r1" graphs={false} />);
    const title = await screen.findByRole("heading", { name: "Review of octo/api #7" });
    expect(title.parentElement?.textContent).toContain("GitHub PR · aaaaaaa");
  });

  it("folds the finding's evidence under its details, a fact a line", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/reviews/r1"
          ? Response.json(ofPull)
          : Response.json({ error: "not_found" }, { status: 404 }),
      ),
    );
    const { container } = render(<ReviewDetail id="r1" graphs={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Details" }));
    const evidence = container.querySelector("details.evidence");
    expect(evidence?.hasAttribute("open")).toBe(false);
    expect(evidence?.querySelector("summary")?.textContent).toBe("Evidence");
    expect([...(evidence?.querySelectorAll("li") ?? [])].map((li) => li.textContent)).toEqual([
      "charge.amount ignores earlier refunds",
      "No caller checks the sum",
    ]);
    expect(evidence?.querySelector("code")?.textContent).toBe("charge.amount");
  });

  it("shows as a diff of the lines it replaces at the reviewed head", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/reviews/r1") return Response.json(ofPull);
        if (url === "/api/pulls/fixes/review/r1") {
          return Response.json({
            review: { id: "r1", head: "a".repeat(40) },
            fixes: [
              {
                finding: "f1",
                title: finding.title,
                severity: "critical",
                file: finding.file,
                startLine: 11,
                endLine: 11,
                before: ["if (amount > charge.amount) {"],
                after: ["if (amount > left) {"],
              },
            ],
          });
        }
        return Response.json({ error: "not_found" }, { status: 404 });
      }),
    );
    render(<ReviewDetail id="r1" graphs={false} />);
    await screen.findByText("if (amount > charge.amount) {", { selector: "td", ignore: "pre" });
    const rows = screen.getAllByRole("row").map((r) => r.textContent);
    expect(rows).toEqual(["11−if (amount > charge.amount) {", "11+if (amount > left) {"]);
    expect(screen.queryByText("if (amount > charge.amount) {", { selector: "pre" })).toBeNull();
    expect(screen.getByRole("button", { name: "Commit fix" })).toBeTruthy();
  });

  it("says where it stands: fixed, dismissed, or its thread resolved on the platform", async () => {
    const resolved = {
      state: "resolved",
      by: "rita",
      at: null,
      reason: null,
      reasonBy: null,
      reasonAt: null,
      redacted: false,
      truncated: false,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/reviews/r1"
          ? Response.json({
              ...ofPull,
              findings: [
                { ...finding, platformDismissal: resolved },
                { ...finding, id: "f2", title: "Second", status: "dismissed" },
              ],
            })
          : Response.json({ error: "not_found" }, { status: 404 }),
      ),
    );
    render(<ReviewDetail id="r1" graphs={false} />);
    expect(await screen.findByText("Thread resolved by rita")).toBeTruthy();
    expect(screen.getByText("Dismissed")).toBeTruthy();
  });

  it("brings the finding a link names into view and gives it the focus", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/reviews/r1"
          ? Response.json({
              ...ofPull,
              findings: [finding, { ...finding, id: "f2", title: "Second" }],
            })
          : Response.json({ error: "not_found" }, { status: 404 }),
      ),
    );
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    history.replaceState(null, "", "/reviews/r1#finding-f2");
    render(<ReviewDetail id="r1" graphs={false} />);
    const second = await screen.findByRole("heading", { name: "Second" });
    await waitFor(() => expect(document.activeElement).toBe(second));
    expect(scrolled.mock.contexts[0]).toBe(second.closest("li"));
    history.replaceState(null, "", "/");
  });

  it("names the lines it replaces, beside the quoted code, when they could not be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/reviews/r1"
          ? Response.json(ofPull)
          : Response.json({ error: "upstream_unreachable" }, { status: 502 }),
      ),
    );
    render(<ReviewDetail id="r1" graphs={false} />);
    expect(await screen.findByText("Replaces line 11")).toBeTruthy();
    expect(screen.getByText("if (amount > charge.amount) {", { selector: "pre" })).toBeTruthy();
    expect(screen.getByText("if (amount > left) {")).toBeTruthy();
  });
});

describe("what happened to a finding's thread on the platform", () => {
  const none = {
    state: null,
    by: null,
    at: null,
    reason: null,
    reasonBy: null,
    reasonAt: null,
    redacted: false,
    truncated: false,
  };

  const lines = (d: Parameters<typeof PlatformThread>[0]["d"]) => {
    cleanup();
    const { container } = render(<PlatformThread d={d} />);
    return Array.from(container.querySelectorAll("p"), (p) => p.textContent);
  };
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();

  it("says who resolved or reopened it and when, and the reply kept as the reason", () => {
    expect(lines({ ...none, state: "resolved", by: "rita", at: hourAgo })).toEqual([
      "Resolved by rita, 1h ago",
    ]);
    expect(lines({ ...none, state: "unresolved", reason: "By design.", reasonBy: "lena" })).toEqual(
      ["Reopened", "By design.", "lena"],
    );
    expect(lines({ ...none, reason: "By design." })).toEqual(["By design.", "A reply"]);
  });

  it("says when the server replaced a secret-looking string of the reply, or cut it", () => {
    expect(
      lines({ ...none, reason: "x", reasonBy: "lena", redacted: true, truncated: true }),
    ).toEqual(["x", "lena · a secret-looking string was replaced, cut short"]);
  });
});
