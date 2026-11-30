import type { Row } from "../db/scoped.js";
import type { RestackJobView } from "../shared/index.js";

export const restackJobView = (j: Row<"restackJobs">) =>
  ({
    id: j.id,
    number: j.number,
    parent: j.parent,
    branch: j.branch,
    onto: j.ontoBranch,
    from: j.head,
    to: j.restackedTo,
    // Restacks are never superseded: a row in that state is one that failed.
    state: j.state === "superseded" ? "failed" : j.state,
    outcome: j.outcome,
    reason: j.error,
    askedBy: j.askedBy,
    createdAt: j.createdAt.toISOString(),
    finishedAt: j.finishedAt?.toISOString() ?? null,
  }) satisfies RestackJobView;
