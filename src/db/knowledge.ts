import { and, desc, eq, getTableColumns, gte, max } from "drizzle-orm";
import type { Db } from "./client.js";
import { reviewTestPlans as p, reviews as r } from "./schema.js";

export function accountKnowledge(db: Db, accountId: string) {
  const bound = and(
    eq(p.reviewId, r.id),
    eq(r.accountId, accountId),
    eq(p.repository, r.prRepository),
    eq(p.number, r.prNumber),
    eq(p.head, r.prHeadSha),
  );
  return {
    repositories(since: Date, limit: number) {
      return db
        .select({ repository: p.repository })
        .from(p)
        .innerJoin(r, bound)
        .where(and(eq(p.accountId, accountId), gte(p.createdAt, since)))
        .groupBy(p.repository)
        .orderBy(desc(max(p.createdAt)), p.repository)
        .limit(limit);
    },
    snapshots(repository: string, limit: number) {
      return db
        .select(getTableColumns(p))
        .from(p)
        .innerJoin(r, bound)
        .where(and(eq(p.accountId, accountId), eq(p.repository, repository)))
        .orderBy(desc(p.createdAt), desc(p.id))
        .limit(limit);
    },
  };
}
