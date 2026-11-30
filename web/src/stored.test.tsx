/// <reference types="vite/client" />
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stored, storedForTab, storedJson, useStored } from "./stored.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

const refusing = {
  getItem: () => {
    throw new Error("refused");
  },
  setItem: () => {
    throw new Error("refused");
  },
  removeItem: () => {
    throw new Error("refused");
  },
};

describe("what this browser keeps", () => {
  it("reads what it wrote, and forgets on null", () => {
    const kept = stored("ocra.test");
    expect(kept.read()).toBeNull();
    kept.write("on");
    expect(localStorage.getItem("ocra.test")).toBe("on");
    expect(kept.read()).toBe("on");
    kept.write(null);
    expect(localStorage.getItem("ocra.test")).toBeNull();
  });

  it("keeps a tab's key apart from the browser's", () => {
    storedForTab("ocra.test").write("1");
    expect(sessionStorage.getItem("ocra.test")).toBe("1");
    expect(stored("ocra.test").read()).toBeNull();
  });

  it("finds nothing and drops writes where storage refuses", () => {
    vi.stubGlobal("localStorage", refusing);
    const kept = stored("ocra.test");
    expect(kept.read()).toBeNull();
    expect(() => kept.write("on")).not.toThrow();
    expect(() => kept.write(null)).not.toThrow();
    expect(storedJson("ocra.test").read()).toBeUndefined();
  });

  it("reads JSON, and nothing of what does not parse", () => {
    const kept = storedJson("ocra.test");
    expect(kept.read()).toBeUndefined();
    kept.write(["a", "b"]);
    expect(kept.read()).toEqual(["a", "b"]);
    localStorage.setItem("ocra.test", "{not json");
    expect(kept.read()).toBeUndefined();
    kept.forget();
    expect(localStorage.getItem("ocra.test")).toBeNull();
  });

  it("starts a choice from what is kept and keeps each pick", () => {
    localStorage.setItem("ocra.test", "split");
    const hook = renderHook(() =>
      useStored(
        stored("ocra.test"),
        (raw) => (raw === "split" ? "split" : "unified"),
        (layout) => layout,
      ),
    );
    expect(hook.result.current[0]).toBe("split");
    act(() => hook.result.current[1]("unified"));
    expect(hook.result.current[0]).toBe("unified");
    expect(localStorage.getItem("ocra.test")).toBe("unified");
  });

  it("is the only module that touches the browser's storage", () => {
    const sources = import.meta.glob(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}"], {
      query: "?raw",
      import: "default",
      eager: true,
    }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    const direct = Object.entries(sources)
      .filter(([file, text]) => file !== "./stored.ts" && /\b(local|session)Storage\b/.test(text))
      .map(([file]) => file);
    expect(direct).toEqual([]);
  });
});
