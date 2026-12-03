import { afterEach, describe, expect, it, vi } from "vitest";
import { isChunkGone, reloadForNewBuild, reloadOnMissingChunks } from "./stale-build.js";

afterEach(() => {
  sessionStorage.clear();
  vi.useRealTimers();
});

describe("a chunk a deploy removed", () => {
  it("loads the new build once, and leaves a second failure soon after to the error page", () => {
    vi.useFakeTimers();
    const reload = vi.fn();
    const target = { location: { reload }, sessionStorage } as unknown as Window;
    expect(reloadForNewBuild(target)).toBe(true);
    expect(reloadForNewBuild(target)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(11_000);
    expect(reloadForNewBuild(target)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe("telling a chunk a deploy removed from any other failure", () => {
  it("knows each browser's words for it", () => {
    expect(isChunkGone(new TypeError("Failed to fetch dynamically imported module: /a.js"))).toBe(
      true,
    );
    expect(isChunkGone(new TypeError("error loading dynamically imported module: /a.js"))).toBe(
      true,
    );
    expect(isChunkGone(new TypeError("Importing a module script failed."))).toBe(true);
    expect(isChunkGone(new Error("Unable to preload CSS for /assets/a.css"))).toBe(true);
    expect(isChunkGone(new TypeError("x is undefined"))).toBe(false);
  });

  it("loads the new build when a chunk asked for ahead of time is gone, once", () => {
    vi.useFakeTimers();
    const reload = vi.fn();
    const events = new EventTarget();
    const target = Object.assign(events, {
      location: { reload },
      sessionStorage,
    }) as unknown as Window;
    reloadOnMissingChunks(target);
    const missing = () => {
      const e = new Event("vite:preloadError", { cancelable: true });
      target.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(missing()).toBe(true);
    expect(missing()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
