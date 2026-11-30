import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const REPO = join(import.meta.dirname, "..");

// No source file over 500 lines, tests and stylesheets included: a file
// near it is split along a boundary first. The files that were over when
// the rule got its check may only shrink; one that comes under leaves the list.

const LIMIT = 500;

const OVER: Record<string, number> = {
  "src/db/schema.ts": 2377,
  "src/db/scoped.ts": 677,
  "src/db/retention.ts": 502,
  "web/src/styles/pages.css": 2130,
  "web/src/styles/pull.css": 678,
  "web/src/styles/shell.css": 659,
  "web/src/styles/code-graph.css": 554,
  "web/src/styles/live.css": 537,
  "test/query-plans.test.ts": 895,
  "test/retention.test.ts": 735,
  "test/gateway.test.ts": 515,
  "test/table-rows.ts": 503,
  "test-node/review-runner.test.ts": 608,
};

const ROOTS = ["src", "web/src", "test", "test-node", "test-pg", "scripts"];
const GENERATED = new Set(["src/worker-configuration.d.ts"]);

const lines = Object.fromEntries(
  ROOTS.flatMap((root) => globSync(`${root}/**/*.{ts,tsx,mjs,css}`, { cwd: REPO }))
    .filter((file) => !GENERATED.has(file))
    .map((file) => {
      const text = readFileSync(join(REPO, file), "utf8");
      return [file, text.split("\n").length - (text.endsWith("\n") ? 1 : 0)];
    }),
);

describe("source files", () => {
  it("stay within 500 lines, or within what they were", () => {
    expect(Object.keys(lines).length).toBeGreaterThan(1000);
    const grown = Object.entries(lines)
      .filter(([file, n]) => n > (OVER[file] ?? LIMIT))
      .map(([file, n]) => `${file}: ${n} lines, at most ${OVER[file] ?? LIMIT}`);
    expect(grown).toEqual([]);
  });

  it("leave the list once they are within the limit", () => {
    const within = Object.keys(OVER).filter((file) => (lines[file] ?? 0) <= LIMIT);
    expect(within).toEqual([]);
  });
});
