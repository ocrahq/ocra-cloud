/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

// Which way the Worker's modules may depend on each other (docs/architecture.md).

const sources = import.meta.glob("../src/**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const files = Object.fromEntries(
  Object.entries(sources).map(([file, text]) => [file.replace("../", ""), text]),
);

/** Every relative import of each file, as [importer, imported], both from the repository root. */
const imports = Object.entries(files).flatMap(([file, text]) =>
  [...text.matchAll(/(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"]+)"/g)].map((m): [string, string] => [
    file,
    new URL(m[1] ?? "", `file:///${file}`).pathname.slice(1).replace(/\.js$/, ".ts"),
  ]),
);

const mountsRoutes = (file: string) => /\bnew Hono\b/.test(files[file] ?? "");

/** The hosts' entries, and what builds a host's service with the route it answers on. */
const COMPOSITION = [
  "src/index.ts",
  "src/node/server.ts",
  "src/node/rewrap-master-key.ts",
  "src/node/graph-worker.ts",
  "src/graph/remote.ts",
];

/** What the database layer takes from outside itself and src/shared/. */
const DB_MAY_IMPORT = [
  "src/config.ts",
  "src/crypto.ts",
  "src/log.ts",
  "src/page-cursor.ts",
  "src/time.ts",
];

describe("the Worker's layers", () => {
  it("keep route modules at the edge: only routes and the hosts' entries import them", () => {
    expect(Object.keys(files).filter(mountsRoutes).length).toBeGreaterThan(50);
    const inward = imports.filter(
      ([from, to]) => mountsRoutes(to) && !mountsRoutes(from) && !COMPOSITION.includes(from),
    );
    expect(inward).toEqual([]);
  });

  it("keep the database layer on src/shared/ and a few leaves", () => {
    const outward = imports.filter(
      ([from, to]) =>
        from.startsWith("src/db/") &&
        to.startsWith("src/") &&
        !to.startsWith("src/db/") &&
        !to.startsWith("src/shared/") &&
        !DB_MAY_IMPORT.includes(to),
    );
    expect(outward).toEqual([]);
  });

  it("keep those leaves free of the rest of the Worker", () => {
    const outward = imports.filter(
      ([from, to]) => DB_MAY_IMPORT.includes(from) && !to.startsWith("src/shared/"),
    );
    expect(outward).toEqual([]);
  });
});
