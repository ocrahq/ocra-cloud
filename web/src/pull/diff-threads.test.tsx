import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type {
  PullFindingView,
  PullThreadsView,
  ReviewThreadView,
} from "../../../src/shared/index.js";
import { ToastProvider } from "../toast.js";
import { parsePatch } from "./diff.js";
import { ThreadsOnDiff, threadsOnLines } from "./diff-threads.js";
import { FileDiff } from "./file-diff.js";
import { usePullThreads } from "./thread-steps.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PATH = "src/refunds/partial.ts";
const PATCH = [
  "@@ -52,3 +52,4 @@",
  " const left = charge.captured - charge.refunded;",
  "-if (amount > charge.captured) {",
  "+if (amount > left) {",
  "   throw new RefundTooLarge(amount);",
  "+log(amount);",
].join("\n");

const thread = (id: string, body: string, over: Partial<ReviewThreadView> = {}) =>
  ({
    id,
    path: PATH,
    line: 53,
    startLine: null,
    side: "new",
    resolved: false,
    outdated: false,
    canResolve: true,
    comments: [{ id: `${id}c`, author: "rev", body, createdAt: null, suggestions: [] }],
    ...over,
  }) satisfies ReviewThreadView;

const pull = { platform: "github", repo: "acme/pay", number: 4 };

function Page() {
  const threads = usePullThreads(pull);
  return (
    <ThreadsOnDiff threads={threads}>
      <FileDiff
        file={{
          path: PATH,
          oldPath: PATH,
          status: "modified",
          additions: 2,
          deletions: 1,
          patch: PATCH,
          viewed: false,
        }}
        layout="unified"
        viewed={false}
        onViewed={() => undefined}
        pending={[]}
        onComment={() => undefined}
        onDrop={() => undefined}
        findings={[]}
        review={null}
        fixes={[]}
        onDecided={() => undefined}
        onFixDone={() => undefined}
      />
    </ThreadsOnDiff>
  );
}

const show = async (threads: ReviewThreadView[]) => {
  const view: PullThreadsView = { head: "abc", truncated: false, threads };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(view)),
  );
  render(
    <ToastProvider>
      <Page />
    </ToastProvider>,
  );
};

it("shows an open thread under the line it is on, with its reply and resolve", async () => {
  await show([thread("t1", "Use the refunded amount here.")]);
  const said = await screen.findByText("Use the refunded amount here.");
  const row = said.closest("tr");
  expect(row?.previousElementSibling?.textContent).toContain("if (amount > left) {");
  expect(within(row as HTMLElement).getByRole("button", { name: "Reply…" })).toBeTruthy();
  expect(within(row as HTMLElement).getByRole("button", { name: "Resolve" })).toBeTruthy();
  expect(within(row as HTMLElement).queryByText("1 comment")).toBeNull();
  expect(within(row as HTMLElement).queryByText(":53")).toBeNull();
});

it("puts a thread on a removed line under that line, by its side", async () => {
  await show([thread("t1", "Why was this check dropped?", { side: "old", line: 53 })]);
  const row = (await screen.findByText("Why was this check dropped?")).closest("tr");
  expect(row?.previousElementSibling?.textContent).toContain("charge.captured) {");
});

it("leaves resolved and outdated threads to the panel", async () => {
  await show([
    thread("t1", "Shown here."),
    thread("t2", "Settled already.", { resolved: true }),
    thread("t3", "Written on older lines.", { outdated: true, line: null }),
  ]);
  await screen.findByText("Shown here.");
  expect(screen.queryByText("Settled already.")).toBeNull();
  expect(screen.queryByText("Written on older lines.")).toBeNull();
});

it("leaves ocra's thread to the finding the diff shows on its line", () => {
  const ocra = thread(
    "t1",
    "<!-- ocra:finding abc -->\n**Refund can exceed**\\\nwarning · correctness\n\nWhy.",
  );
  const other = thread("t2", "A person's note.");
  const shown = {
    title: "Refund may pass the captured amount",
    file: PATH,
    lineStart: 52,
    lineEnd: 53,
  } as PullFindingView;
  const placed = threadsOnLines(parsePatch(PATCH), PATH, [ocra, other], [shown]);
  expect([...placed.values()].flat().map((t) => t.id)).toEqual(["t2"]);
  expect(threadsOnLines(parsePatch(PATCH), PATH, [ocra], []).size).toBe(1);
});
