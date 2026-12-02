import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePullLive } from "./live.js";

// The open pull request reads itself again when the account's stream of
// changes names its number, as after a Ship round's commit or a merge.

class FakeSource {
  static all: FakeSource[] = [];
  readonly listeners = new Map<string, ((message?: { data: string }) => void)[]>();
  closed = false;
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
  close() {
    this.closed = true;
  }
}

afterEach(() => {
  FakeSource.all = [];
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const setVisibility = (state: DocumentVisibilityState) => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
};

it("reads again on a change to its number, once per burst, and not on others", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  vi.stubGlobal("EventSource", FakeSource);
  const read = vi.fn();
  const { result } = renderHook(() => usePullLive(22, read));
  const source = FakeSource.all[0];
  await act(async () => source?.emit("ready"));
  expect(read).not.toHaveBeenCalled();

  await act(async () => {
    source?.emit("pulls", [{ repoId: "r1", number: 22, kind: "pull" }]);
    source?.emit("pulls", [{ repoId: "r1", number: 22, kind: "checks" }]);
    vi.advanceTimersByTime(1_000);
  });
  expect(read).toHaveBeenCalledTimes(1);
  expect(result.current).toBe(1);

  await act(async () => {
    source?.emit("pulls", [{ repoId: "r1", number: 23, kind: "review" }]);
    vi.advanceTimersByTime(1_000);
  });
  expect(read).toHaveBeenCalledTimes(1);
});

it("reads again when a tab that was hidden shows, since its stream was shut", async () => {
  vi.stubGlobal("EventSource", FakeSource);
  const read = vi.fn();
  renderHook(() => usePullLive(22, read));
  await act(async () => FakeSource.all[0]?.emit("ready"));
  await act(async () => setVisibility("hidden"));
  expect(FakeSource.all[0]?.closed).toBe(true);
  await act(async () => setVisibility("visible"));
  await act(async () => FakeSource.all[1]?.emit("ready"));
  expect(read).toHaveBeenCalledTimes(1);
  setVisibility("visible");
});
