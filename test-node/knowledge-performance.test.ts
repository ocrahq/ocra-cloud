import { resolve } from "node:path";
import { createClient, type InValue } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { expect, it } from "vitest";
import { githubIdentity, upsertAccount } from "../src/db/accounts.js";
import type { Db } from "../src/db/client.js";
import { scoped } from "../src/db/scoped.js";
import { rows } from "../test/table-rows.js";

it("ranks by the last bound plan and enumerates repositories from the account index", async () => {
  const client = createClient({ url: ":memory:" });
  try {
    const statements: { sql: string; params: unknown[] }[] = [];
    const sqlite = drizzle(client, {
      logger: {
        logQuery(sql, params) {
          statements.push({ sql, params });
        },
      },
    });
    await migrate(sqlite, { migrationsFolder: resolve("migrations") });
    const db = sqlite as unknown as Db;
    const a = scoped(db, (await upsertAccount(db, githubIdentity(1), "alice")).id);
    const b = scoped(db, (await upsertAccount(db, githubIdentity(2), "bob")).id);

    async function add(
      id: string,
      repository: string,
      ms: number,
      owner = a,
      head = "a".repeat(40),
    ) {
      const reviewId = await owner.insert("reviews", {
        ...rows.reviews(id),
        prRepository: repository,
        prHeadSha: head,
        prNumber: 5,
      });
      await a.insert("reviewTestPlans", {
        ...rows.reviewTestPlans(id),
        repository,
        reviewId,
        createdAt: new Date(ms),
      });
    }

    // A newer mismatch must neither hide the earlier match nor affect its rank.
    await add("old", "old", 4);
    await add("older", "z", 5);
    await add("tie1", "a", 6);
    await add("tie2", "a", 6);
    await add("tie3", "b", 6);
    await add("changed", "z", 8, a, "c".repeat(40));
    await add("foreign", "other", 9, b);
    const since = new Date(5);
    const { repositories, snapshots } = a.knowledge;
    expect(await repositories(since, 10)).toEqual([
      { repository: "a" },
      { repository: "b" },
      { repository: "z" },
    ]);
    expect(await repositories(since, 1)).toEqual([{ repository: "a" }]);
    expect((await snapshots("a", 1)).map((p) => p.id)).toEqual(["tie2"]);
    expect((await snapshots("z", 1)).map((p) => p.id)).toEqual(["older"]);
    expect(await snapshots("other", 1)).toEqual([]);
    expect(await b.knowledge.repositories(since, 10)).toEqual([]);

    async function explain(q: { sql: string; params: unknown[] }) {
      const result = await client.execute({
        sql: `EXPLAIN QUERY PLAN ${q.sql}`,
        args: q.params as InValue[],
      });
      return result.rows.map((row) => row.detail).join("\n");
    }
    statements.length = 0;
    expect(await repositories(new Date(10), 100)).toEqual([]);
    expect(statements).toHaveLength(1);
    // Once the top rank is provably ahead of unseen repositories, a
    // detached winner below the cutoff should not force another round trip.
    await add("top", "new", 11);
    statements.length = 0;
    expect(await repositories(since, 1)).toEqual([{ repository: "new" }]);
    expect(statements).toHaveLength(1);
    const [ranked] = statements;
    if (!ranked) throw new Error("expected one query");
    const list = await explain(ranked);
    expect(list).toMatch(/SEARCH review_test_plans USING COVERING INDEX review_test_plans_recent/);
    for (const plan of [list, await explain(snapshots("a", 50).toSQL())]) {
      expect(plan).toMatch(/review_test_plans_recent \(account_id=\? AND repository=\?/);
      expect(plan).not.toMatch(/SCAN (review_test_plans|reviews)\b/);
    }
  } finally {
    client.close();
  }
});
