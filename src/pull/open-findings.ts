import type { Row } from "../db/scoped.js";

// A head can be reviewed more than once (a re-review, another depth), and a
// later review does not report again what an earlier one already posted. A
// finding stays open until it is decided or seen fixed, so the pull request's
// open findings are those of every review of its head.

/**
 * Whether an open finding holds the merge: a critical one the judge kept and
 * verification confirmed. One model's unchecked claim, which the pull request
 * itself may have planted, is shown but holds nothing.
 */
export function holdsMerge(f: Row<"findings">): boolean {
  return f.severity === "critical" && !f.lowConfidence && f.verification === "confirmed";
}
