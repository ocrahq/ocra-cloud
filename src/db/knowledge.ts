import { and, desc, eq, getTableColumns, gte, isNotNull, lt, max, sql } from "drizzle-orm";
import type { Db } from "./client.js";
import { type PlanOrigin, planAllowed } from "./review-test-plans.js";
import { reviewTestPlans as p, reviews as r } from "./schema.js";

export function accountKnowledge(db: Db, accountId: string) {
  const bound = and(
    eq(p.reviewId, r.id),
    eq(r.accountId, accountId),
    eq(p.repository, r.prRepository),
    eq(p.number, r.prNumber),
    eq(p.head, r.prHeadSha),
  );
  // reviews.id is unique. Testing the scalar result keeps the plan index
  // as the driver, including on Postgres with a large reviews table.
  const matches = () => isNotNull(db.select({ id: r.id }).from(r).where(bound));
  return {
    async repositories(since: Date, limit: number) {
      // The latest timestamp before binding is an upper bound. Rank by
      // that bound using the covering index and verify at most two pages.
      const recent = and(eq(p.accountId, accountId), gte(p.createdAt, since));
      const names = db
        .select({ repository: p.repository, upper: max(p.createdAt).as("ceiling") })
        .from(p)
        .where(recent)
        .groupBy(p.repository)
        .orderBy(desc(max(p.createdAt)), p.repository)
        .limit(2 * limit)
        .as("names");
      const latest = db
        .select({ at: p.createdAt })
        .from(p)
        .where(and(recent, eq(p.repository, names.repository), matches()))
        .orderBy(desc(p.createdAt))
        .limit(1);
      // The last candidate bounds the timestamp of every unseen
      // repository. A tie needs the database's own ordering by name.
      const rows = await db
        .select({
          repository: names.repository,
          at: sql<number | null>`${latest}`.as("latest"),
          floor: sql<number>`min(${names.upper}) over ()`,
          total: sql<number>`count(*) over ()`,
        })
        .from(names)
        .orderBy(sql`latest DESC NULLS LAST`, names.repository)
        .limit(limit);
      const last = rows.at(-1);
      if (!last) return [];
      if (
        last.at !== null &&
        (Number(last.total) < 2 * limit || Number(last.at) > Number(last.floor))
      )
        return rows.map(({ repository }) => ({ repository }));
      // Missing or detached reviews can invalidate the cutoff. Rerank
      // without pruning so a name outside the sample can take its place.
      return db
        .select({ repository: p.repository })
        .from(p)
        .innerJoin(r, bound)
        .where(recent)
        .groupBy(p.repository)
        .orderBy(desc(max(p.createdAt)), p.repository)
        .limit(limit);
    },
    snapshots(
      repository: string,
      limit: number,
      { origin, before }: { origin?: PlanOrigin; before?: Date } = {},
    ) {
      // Authorize inside the history query so a grant revoked after
      // authentication cannot supply a new queue decision.
      const grant =
        origin &&
        and(eq(p.repository, origin.repository), planAllowed(accountId, origin, new Date()));
      return db
        .select(getTableColumns(p))
        .from(p)
        .where(
          and(
            eq(p.accountId, accountId),
            eq(p.repository, repository),
            before && lt(p.createdAt, before),
            matches(),
            grant,
          ),
        )
        .orderBy(desc(p.createdAt), desc(p.id))
        .limit(limit);
    },
  };
}
