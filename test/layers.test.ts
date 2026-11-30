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

const resolved = (importer: string, specifier: string) =>
  new URL(specifier, `file:///${importer}`).pathname.slice(1).replace(/\.js$/, ".ts");

/** Every relative import of each file, as [importer, imported], both from the repository root. */
const imports = Object.entries(files).flatMap(([file, text]) =>
  [...text.matchAll(/(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"]+)"/g)].map((m): [string, string] => [
    file,
    resolved(file, m[1] ?? ""),
  ]),
);

const mountsRoutes = (file: string) => /\bnew Hono\b/.test(files[file] ?? "");

/** The hosts' entries, and what builds a host's service with the route it answers on. */
const COMPOSITION = [
  "src/app.ts",
  "src/index.ts",
  "src/node/host.ts",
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

/** What the platform layer takes from outside itself and src/shared/; the database only as the scoped data's type. */
const PLATFORMS_MAY_IMPORT = [
  "src/bindings.ts",
  "src/calls.ts",
  "src/codeowners.ts",
  "src/crypto.ts",
  "src/deadline.ts",
  "src/keyring.ts",
  "src/time.ts",
  "src/db/scoped.ts",
];

describe("the Worker's layers", () => {
  it("keep route modules at the edge: only routes and the hosts' entries import them", () => {
    expect(Object.keys(files).filter(mountsRoutes).length).toBeGreaterThan(50);
    const inward = imports.filter(
      ([from, to]) => mountsRoutes(to) && !mountsRoutes(from) && !COMPOSITION.includes(from),
    );
    expect(inward).toEqual([]);
  });

  it("let a route module take from another only the router it mounts", () => {
    const borrowed = Object.entries(files)
      .filter(([file]) => mountsRoutes(file) && !COMPOSITION.includes(file))
      .flatMap(([file, text]) =>
        [...text.matchAll(/import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+"(\.{1,2}\/[^"]+)"/g)]
          .filter((m) => mountsRoutes(resolved(file, m[2] ?? "")))
          .flatMap((m) => (m[1] ?? "").split(","))
          .map((name) => name.trim().replace(/^type\s+/, ""))
          .filter((name) => name && !new RegExp(`\\.route\\(\\s*"[^"]*",\\s*${name}\\b`).test(text))
          .map((name) => `${file}: ${name}`),
      );
    expect(borrowed).toEqual([]);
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

  it("keep the platform layer below the features that use it", () => {
    const outward = imports.filter(
      ([from, to]) =>
        from.startsWith("src/platforms/") &&
        !to.startsWith("src/platforms/") &&
        !to.startsWith("src/shared/") &&
        !PLATFORMS_MAY_IMPORT.includes(to),
    );
    expect(outward).toEqual([]);
    const values = Object.entries(files)
      .filter(([file]) => file.startsWith("src/platforms/"))
      .flatMap(([file, text]) =>
        [...text.matchAll(/^import (?!type\b)[^;]*from "\.\.\/db\//gm)].map(() => file),
      );
    expect(values).toEqual([]);
  });

  it("keep those leaves free of the rest of the Worker", () => {
    const outward = imports.filter(
      ([from, to]) => DB_MAY_IMPORT.includes(from) && !to.startsWith("src/shared/"),
    );
    expect(outward).toEqual([]);
  });
  it("spell a git object id and a bot account once, in the platform layer", () => {
    const spelled = (pattern: RegExp) =>
      Object.entries(files)
        .filter(([, text]) => pattern.test(text))
        .map(([file]) => file);
    expect(spelled(/0-9a-f\]\{40\}/)).toEqual(["src/platforms/contents.ts"]);
    expect(spelled(/\.endsWith\("\[bot\]"\)/)).toEqual([]);
  });
});
