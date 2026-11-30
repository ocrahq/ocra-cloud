import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// D1 keeps foreign keys on and cannot turn them off, so dropping a table that
// others reference deletes their rows with it: drizzle-kit's rebuild of such a
// table (CREATE __new_x, DROP x, RENAME) empties every child. A column change
// there is written as ADD or DROP COLUMN instead.

const MIGRATIONS = join(import.meta.dirname, "../migrations");

const migrations = readdirSync(MIGRATIONS)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => ({ file, sql: readFileSync(join(MIGRATIONS, file), "utf8") }));

const named = (sql: string, before: string) =>
  [...sql.matchAll(new RegExp(`${before} \`(\\w+)\``, "g"))].map((m) => m[1] ?? "");

describe("D1 migrations", () => {
  it("never drop a table that another table references", () => {
    expect(migrations.length).toBeGreaterThan(100);
    const referenced = new Set<string>();
    const dropped = migrations.flatMap(({ file, sql }) => {
      for (const table of named(sql, "REFERENCES")) referenced.add(table);
      return named(sql, "DROP TABLE")
        .filter((table) => referenced.has(table))
        .map((table) => `${file}: ${table}`);
    });
    expect(dropped).toEqual([]);
  });
});
