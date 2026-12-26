import { and, desc, eq, getTableColumns, sql } from "drizzle-orm";
import type { Db } from "./client.js";
import { findings as f, reviews as r } from "./schema.js";

export function accountReviewFindings(db: Db, accountId: string) {
  return {
    findingsOf(reviewId: string) {
      return db
        .select()
        .from(f)
        .where(and(eq(f.accountId, accountId), eq(f.reviewId, reviewId)))
        .orderBy(f.position);
    },
    async openAtHead(pull: { prRepository: string; prNumber: number; prHeadSha: string }) {
      const atHead = and(
        eq(r.accountId, accountId),
        eq(r.prRepository, pull.prRepository),
        eq(r.prNumber, pull.prNumber),
        eq(r.prHeadSha, pull.prHeadSha),
      );
      const newest = [desc(r.createdAt), desc(r.id)];
      const [review] = await db
        .select()
        .from(r)
        .where(atHead)
        .orderBy(...newest)
        .limit(1);
      if (!review) return { review, open: [] };
      // Rank before filtering on status. A dismissal supersedes the older
      // open row, but any number of silent reviews must leave it alone.
      const ranked = db
        .select({
          findingId: f.id,
          reviewed: r.createdAt,
          rank: sql<number>`row_number() over (partition by ${f.fingerprint} order by ${r.createdAt} desc, ${r.id} desc, ${f.position}, ${f.id})`.as(
            "finding_rank",
          ),
        })
        .from(r)
        .innerJoin(f, eq(f.reviewId, r.id))
        .where(and(atHead, eq(f.accountId, accountId)))
        .as("ranked");
      const open = await db
        .select(getTableColumns(f))
        .from(f)
        .innerJoin(ranked, eq(f.id, ranked.findingId))
        .where(and(eq(f.accountId, accountId), eq(ranked.rank, 1), eq(f.status, "open")))
        .orderBy(desc(ranked.reviewed), desc(f.reviewId), f.position, f.id);
      return { review, open };
    },
  };
}
