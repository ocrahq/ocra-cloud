import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { logJsonLines } from "../src/node/json-lines.js";

describe("the Node host's log lines", () => {
  it("carry the time, as one line of JSON for each logged object", () => {
    const lines: unknown[] = [];
    const target = {
      log: (...values: unknown[]) => lines.push(...values),
      warn: () => {},
      error: () => {},
    };
    logJsonLines(target);
    target.log({ level: "info", event: "runner_started" });
    const logged = JSON.parse(String(lines[0]));
    expect(logged).toEqual({ time: expect.any(String), level: "info", event: "runner_started" });
    expect(Date.parse(logged.time)).not.toBeNaN();
  });

  it("are logged as objects, since a string made beforehand gets no time", () => {
    const dir = join(import.meta.dirname, "../src/node");
    const made = readdirSync(dir)
      .filter((name) => name.endsWith(".ts"))
      .filter((name) =>
        /console\.(log|warn|error)\(\s*JSON\.stringify/.test(readFileSync(join(dir, name), "utf8")),
      );
    expect(made).toEqual([]);
  });
});
