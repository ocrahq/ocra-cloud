import { describe, expect, it } from "vitest";
import { errorDetail } from "../src/node/error-detail.js";

// A runner's failure is traced from its log alone: the name, the message and
// the cause's, redacted, and where it was thrown, without the machine's paths.

const KEY = `sk-ant-api03-${"a".repeat(80)}`;

describe("an error's detail for a log on this machine", () => {
  it("names a failed fetch's cause and code", () => {
    const cause = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
    const d = errorDetail(new TypeError("fetch failed", { cause }));
    expect(d).toMatchObject({
      error: "TypeError",
      message: "fetch failed",
      cause: "Error ECONNRESET: read ECONNRESET",
    });
  });

  it("redacts a key the message quotes", () => {
    const d = errorDetail(new Error(`refused Authorization: Bearer ${KEY}`));
    expect(d.message).not.toContain(KEY);
  });

  it("gives the top frames as file and line, with no directory", () => {
    const e = new TypeError("x is undefined");
    e.stack = [
      "TypeError: x is undefined",
      "    at parse (/Users/someone/code/ocra-runner/dist/node/remote-runner.js:12:7)",
      "    at file:///Users/someone/code/ocra-runner/dist/main.js:3:1",
      "    at async run (node:internal/modules/run_main:1:1)",
    ].join("\n");
    const { at } = errorDetail(e);
    expect(at).toBe("parse (remote-runner.js:12:7) < main.js:3:1 < async run (run_main:1:1)");
    expect(at).not.toContain("someone");
  });

  it("says only the kind of something thrown that is not an error", () => {
    expect(errorDetail("boom")).toEqual({ error: "unknown", message: null, cause: null, at: null });
  });
});
