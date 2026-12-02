import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, it, vi } from "vitest";
import { clearCache } from "./cache.js";
import { PullPage } from "./pages/PullPage.js";
import { ToastProvider } from "./toast.js";

// A pull request's page shows what changed while it is open (a Ship round's
// commit, a review, a merge) when the account's stream of changes names it.

class FakeSource {
  static all: FakeSource[] = [];
  readonly listeners = new Map<string, ((message?: { data: string }) => void)[]>();
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(kind: string, fn: (message?: { data: string }) => void) {
    this.listeners.set(kind, [...(this.listeners.get(kind) ?? []), fn]);
  }
  emit(kind: string, data?: unknown) {
    const message = data === undefined ? undefined : { data: JSON.stringify(data) };
    for (const fn of this.listeners.get(kind) ?? []) fn(message);
  }
  close() {}
}

afterEach(async () => {
  FakeSource.all = [];
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await clearCache();
});

const pull = (title: string, head: string, state: string) => ({
  platform: "github",
  repo: "octo/api",
  number: 7,
  title,
  author: "ada",
  url: "https://github.com/octo/api/pull/7",
  base: "b".repeat(40),
  head,
  state,
  files: [],
  truncated: false,
  verdicts: ["comment"],
  mergeMethods: ["squash"],
});

const READS: Record<string, unknown> = {
  "/api/pulls/readiness": {
    ready: null,
    items: [],
    codeOwners: [],
    staleApprovals: [],
    otherRules: [],
  },
  "/api/pulls/stack": { trunk: "", pulls: [] },
  "/api/pulls/reviewers": { suggestions: [], owners: [] },
  "/api/pulls/labels": { applied: [], available: [], truncated: false },
  "/api/pulls/draft": { draft: false, state: "open" },
  "/api/pulls/queue": { enabled: false, entry: null, ahead: [], size: null, removed: null },
};

it("reads the pull request again when the stream says it changed", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("EventSource", FakeSource);
  let shown = pull("Cap refunds", "a".repeat(40), "open");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.startsWith("/api/pulls/files")) return Response.json(shown);
      const routed = Object.entries(READS).find(([path]) => url.startsWith(path));
      if (routed) return Response.json(routed[1]);
      if (url.startsWith("/api/pulls/threads")) {
        return Response.json({ head: shown.head, truncated: false, threads: [] });
      }
      if (url.startsWith("/api/pulls/description-draft")) {
        return Response.json({ head: shown.head, body: "", draft: null, review: null });
      }
      return Response.json({});
    }),
  );
  render(
    <ToastProvider>
      <PullPage platform="github" repo="octo/api" number="7" />
    </ToastProvider>,
  );
  await vi.waitFor(() => screen.getByRole("heading", { name: "Cap refunds" }));
  const source = FakeSource.all.find((s) => s.url.endsWith("/pulls/changed/stream"));
  await act(async () => source?.emit("ready"));

  shown = pull("Cap refunds at the order total", "c".repeat(40), "merged");
  await act(async () => {
    source?.emit("pulls", [{ repoId: "r1", number: 7, kind: "pull" }]);
    vi.advanceTimersByTime(1_000);
  });
  await vi.waitFor(() => screen.getByRole("heading", { name: "Cap refunds at the order total" }));
});
