import { afterEach, describe, expect, it, vi } from "vitest";
import { reloadForNewBuild } from "./stale-build.js";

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
