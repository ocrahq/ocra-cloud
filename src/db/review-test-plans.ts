import { sql } from "drizzle-orm";
import type { TestPlanView } from "../shared/index.js";
import { accountTables } from "./account-tables.js";
import type { Db } from "./client.js";

export type PlanOrigin = Pick<TestPlanView, "repository" | "number" | "head"> & {
  hosted?: { jobId: string; platform: string; host: string; fullName: string };
};
export type UploadedPlan = PlanOrigin & Pick<TestPlanView, "evidence">;

// Check the same binding at decision time and inside the final write.
// A missing or expired job can never turn into a personal terminal.
export function planAllowed(account: string, origin: PlanOrigin, now: Date) {
  const grant = origin.hosted;
  const job = grant
    ? sql`AND EXISTS (SELECT 1 FROM review_jobs j
        JOIN sessions s ON s.id=j.id AND s.account_id=j.account_id
        JOIN review_repos r ON r.id=j.review_repo_id AND r.account_id=j.account_id
        WHERE j.id=${grant.jobId} AND j.account_id=${account}
          AND j.state='running' AND j.lease_until > ${now.getTime()} AND j.run=0
          AND j.number=${origin.number} AND j.head=${origin.head}
          AND r.platform=${grant.platform} AND r.host=${grant.host}
          AND lower(r.full_name)=${grant.fullName.toLowerCase()}
          AND r.paused IS NULL AND r.first_pass=1)`
    : sql``;
  return sql`EXISTS (SELECT 1 FROM accounts WHERE id=${account} AND share_findings=1) ${job}`;
}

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
 AND ${planAllowed(account, plan, now)}
 ${kept}`);
}
