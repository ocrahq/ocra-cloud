import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prefetch } from "./api.js";
import { useRead } from "./cache.js";
import { PullPage } from "./pages/PullPage.js";
import { FileDiff } from "./pull/file-diff.js";
import { ToastProvider } from "./toast.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
function defer<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const HEAD = "a".repeat(40);
const FILES = {
  platform: "github",
  repo: "octo/api",
  number: 7,
  title: "Fix flaky load state",
  author: "ada",
  url: "https://github.com/octo/api/pull/7",
  base: "b".repeat(40),
  head: HEAD,
  state: "open",
  files: [
    {
      path: "src/app.ts",
      oldPath: "src/app.ts",
      status: "modified" as const,
      additions: 1,
      deletions: 1,
      patch: "@@ -1,2 +1,2 @@\n-old();\n+new();\n",
      viewed: false,
    },
  ],
  truncated: false,
  verdicts: ["approve", "request_changes", "comment"],
  mergeMethods: ["squash", "merge"],
};

const READY = {
  platform: "github",
  repo: "octo/api",
  number: 7,
  state: "open",
  head: HEAD,
  ready: "met",
  items: [
    { kind: "draft", state: "met", detail: "Ready for review" },
    { kind: "required_checks", state: "met", detail: "All passed" },
    { kind: "premerge_checks", state: "met", detail: "All passed" },
  ],
  codeOwners: [],
  staleApprovals: [],
  otherRules: [],
  canUpdateBranch: false,
};

function SyncProbe(props: { seen: (string | undefined)[] }) {
  const read = useRead<{ hello: string }>("/pulls/demo-sync?number=1");
  if (props.seen.length === 0) props.seen.push(read.data?.hello);
  return <span>{read.data?.hello ?? "loading"}</span>;
}

describe("pull page load stability (no flicker or layout shift)", () => {
  it("holds the right rail and header step steady while readiness, description, and threads are in flight", async () => {
    const readiness = defer<Response>();
    const description = defer<Response>();
    const threads = defer<Response>();
    const calls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        const url = String(input);
        calls.push(url);
        if (url.startsWith("/api/pulls/files")) return Response.json(FILES);
        if (url.startsWith("/api/pulls/readiness")) return readiness.promise;
        if (url.startsWith("/api/pulls/description-draft")) return description.promise;
        if (url.startsWith("/api/pulls/threads")) return threads.promise;
        if (url.startsWith("/api/pulls/queue"))
          return Response.json({
            enabled: false,
            entry: null,
            ahead: [],
            size: null,
            removed: null,
          });
        if (url.startsWith("/api/pulls/stack")) return Response.json({ trunk: "main", pulls: [] });
        if (url.startsWith("/api/pulls/labels"))
          return Response.json({ applied: [], available: [], truncated: false });
        if (url.startsWith("/api/pulls/people"))
          return Response.json({
            platform: "github",
            repo: "octo/api",
            number: 7,
            author: "ada",
            reviewers: [],
            teams: [],
            assignees: [],
            avatars: {},
            truncated: false,
          });
        if (url.startsWith("/api/pulls/reviewers"))
          return Response.json({
            suggestions: [],
            owners: [],
            history: "enrolled",
            historyDays: 30,
          });
        if (url.startsWith("/api/pulls/ci"))
          return Response.json({
            platform: "github",
            repo: "octo/api",
            number: 7,
            head: HEAD,
            pipeline: null,
            jobs: [],
            more: false,
          });
        if (url.startsWith("/api/pulls/checks")) return Response.json({ report: null });
        if (url.startsWith("/api/pulls/since")) return Response.json({ since: null, options: [] });
        if (url.startsWith("/api/pulls/versions"))
          return Response.json({ versions: [], complete: true });
        if (url.startsWith("/api/pulls/merge-when-ready")) return Response.json({ intent: null });
        return Response.json({});
      }),
    );

    render(
      <ToastProvider>
        <PullPage platform="github" repo="octo/api" number="7" githubLogin="reviewer" />
      </ToastProvider>,
    );

    // Wait for /pulls/files to render the page frame while readiness/description/threads are still pending.
    expect(await screen.findByRole("heading", { name: "Fix flaky load state" })).toBeTruthy();

    // 1. Right rail shows Merge readiness placeholder and does NOT mount standalone Merge/CI/Checks cards.
    expect(screen.getByRole("region", { name: "Merge readiness" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Merge" })).toBeNull();
    expect(calls.filter((u) => u.startsWith("/api/pulls/ci"))).toHaveLength(0);
    expect(calls.filter((u) => u.startsWith("/api/pulls/checks"))).toHaveLength(0);

    // 2. Header does NOT flash "Review changes" primary button before readiness resolves.
    expect(screen.queryByRole("button", { name: "Review changes" })).toBeNull();

    // 3. Description keeps its .pull-part container mounted while loading so .pull-rail never shifts down.
    expect(document.querySelector(".pull-about > details.pull-part")).toBeTruthy();

    // 4. ConversationColumn does NOT flash "No comments on this diff yet." while threads are loading.
    expect(screen.queryByText("No comments on this diff yet.")).toBeNull();

    // Resolve readiness, description, and threads.
    await act(async () => {
      readiness.resolve(Response.json(READY));
      description.resolve(Response.json({ head: HEAD, body: "Ready.", draft: null, review: null }));
      threads.resolve(Response.json({ head: HEAD, truncated: false, threads: [] }));
      await Promise.resolve();
    });

    expect(await screen.findByText("Ready to merge")).toBeTruthy();
    expect(screen.getByText("Ready.")).toBeTruthy();
    expect(screen.getByText("No comments on this diff yet.")).toBeTruthy();
    // Still no "Review changes" primary button since it is ready to merge.
    expect(screen.queryByRole("button", { name: "Review changes" })).toBeNull();
    // CI and Checks were each fetched at most once (never double-fetched across a remount).
    expect(calls.filter((u) => u.startsWith("/api/pulls/ci")).length).toBeLessThanOrEqual(1);
    expect(calls.filter((u) => u.startsWith("/api/pulls/checks")).length).toBeLessThanOrEqual(1);
  });

  it("renders eager FileDiff chunks on first paint even before IntersectionObserver fires", () => {
    const PrevObserver = globalThis.IntersectionObserver;
    class IdleObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
    globalThis.IntersectionObserver = IdleObserver as unknown as typeof IntersectionObserver;
    try {
      const [firstFile] = FILES.files;
      if (!firstFile) throw new Error("expected fixture file");
      render(
        <FileDiff
          file={firstFile}
          layout="unified"
          viewed={false}
          onViewed={() => {}}
          pending={[]}
          onComment={() => {}}
          onDrop={() => {}}
          findings={[]}
          review={null}
          onDecided={() => {}}
          fixes={[]}
          onFixDone={() => {}}
          eager
        />,
      );
      expect(document.querySelector(".diff-gap")).toBeNull();
      expect(document.querySelector(".diff-del")?.textContent).toContain("old();");
      expect(document.querySelector(".diff-add")?.textContent).toContain("new();");
    } finally {
      globalThis.IntersectionObserver = PrevObserver;
    }
  });

  it("renders prefetched data synchronously on the first render without a loading frame", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ hello: "world" })),
    );
    prefetch("/pulls/demo-sync?number=1");
    await new Promise((r) => setTimeout(r, 0));

    const firstRenders: (string | undefined)[] = [];
    render(<SyncProbe seen={firstRenders} />);
    expect(firstRenders).toEqual(["world"]);
    expect(screen.getByText("world")).toBeTruthy();
  });
});
