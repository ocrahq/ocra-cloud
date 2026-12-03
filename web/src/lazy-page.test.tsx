import { cleanup, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lazyPage } from "./lazy-page.js";
import { ErrorBoundary } from "./page-error.js";
import { reloadForNewBuild } from "./stale-build.js";

vi.mock("./stale-build.js", async (actual) => ({
  ...(await actual<typeof import("./stale-build.js")>()),
  reloadForNewBuild: vi.fn(() => true),
}));
const reload = vi.mocked(reloadForNewBuild);

afterEach(() => {
  cleanup();
  reload.mockClear();
});

const Page = () => <p>The page</p>;

/** A page whose code is fetched only when `settle` says how the fetch ends. */
function pageLoadedBy() {
  let settle: (ok: boolean) => void = () => {};
  const load = vi.fn(
    () =>
      new Promise<{ Page: typeof Page }>((resolve, reject) => {
        settle = (ok) =>
          ok
            ? resolve({ Page })
            : reject(new TypeError("Failed to fetch dynamically imported module"));
      }),
  );
  return { page: lazyPage(load, "Page"), load, settle: (ok: boolean) => settle(ok) };
}

function show(Shown: ReturnType<typeof pageLoadedBy>["page"]) {
  render(
    <ErrorBoundary>
      <Suspense fallback={<p>Loading</p>}>
        <Shown />
      </Suspense>
    </ErrorBoundary>,
  );
}

describe("a page whose code a deploy removed", () => {
  it("loads the new build when the press that opens it shares a fetch the hover started", async () => {
    const { page, load, settle } = pageLoadedBy();
    page.preload().catch(() => {});
    show(page);
    settle(false);
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("This page could not be shown")).toBeNull();
  });

  it("does not reload for a page only loaded ahead, and fetches it again when it opens", async () => {
    const first = pageLoadedBy();
    first.page.preload().catch(() => {});
    first.settle(false);
    await Promise.resolve();
    await Promise.resolve();
    expect(reload).not.toHaveBeenCalled();
    show(first.page);
    first.settle(true);
    await screen.findByText("The page");
    expect(first.load).toHaveBeenCalledTimes(2);
  });

  it("shows the error page when the tab has just reloaded and the code still fails", async () => {
    // The page's loader and the error page both ask, and both hear that the tab just reloaded.
    reload.mockReturnValueOnce(false).mockReturnValueOnce(false);
    const { page, settle } = pageLoadedBy();
    show(page);
    settle(false);
    await screen.findByText("This page could not be shown");
  });
});

function Throws(props: { error: Error }): never {
  throw props.error;
}

describe("a page that throws", () => {
  const boundary = (error: Error) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Throws error={error} />
      </ErrorBoundary>,
    );
  };

  it("loads the new build when what it needed is code a deploy replaced", () => {
    boundary(new TypeError("Failed to fetch dynamically imported module: /assets/shiki-1a2b.js"));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("This page could not be shown")).toBeNull();
  });

  it("says what went wrong otherwise, and does not reload on its own", () => {
    boundary(new TypeError("Cannot read properties of undefined (reading 'login')"));
    expect(reload).not.toHaveBeenCalled();
    screen.getByText("This page could not be shown");
    screen.getByText("TypeError: Cannot read properties of undefined (reading 'login')");
  });
});
