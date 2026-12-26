import { sql } from "drizzle-orm";
import type { TestPlanView } from "../shared/index.js";
import { accountTables } from "./account-tables.js";
import type { Db } from "./client.js";

export type UploadedPlan = Pick<TestPlanView, "repository" | "number" | "head" | "evidence">;

// In the upload batch. A racing duplicate never inserted this review id.
// Recheck sharing here so a concurrent purge cannot leave paths behind.
export function planInsert(
  db: Db,
  account: string,
  id: string,
  review: string,
  plan: UploadedPlan,
  now: Date,
  withFindings: boolean,
) {
  const { repository, number, head, evidence } = plan;
  const kept = withFindings
    ? sql`AND EXISTS (SELECT 1 FROM findings WHERE account_id=${account} AND review_id=${review})`
    : sql``;
  return db.insert(accountTables.reviewTestPlans).select(sql`
 SELECT ${id}, ${account}, ${review}, ${repository}, ${number}, ${head}, ${evidence.baseSha}, ${JSON.stringify(evidence)}, '[]', 0, ${now.getTime()}
 WHERE EXISTS (SELECT 1 FROM reviews WHERE id=${review} AND account_id=${account})
 AND EXISTS (SELECT 1 FROM accounts WHERE id=${account} AND share_findings=1)
 ${kept}`);
}
