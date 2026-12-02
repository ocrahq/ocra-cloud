import type { Scoped } from "../db/scoped.js";
import { openAtHead } from "../pull/open-findings.js";
import type { ReadinessItem } from "../shared/index.js";

// ocra's critical findings hold the merge until each is fixed, dismissed or
// declined: a person who judges one wrong lifts the hold by deciding it.
// Only findings the judge kept count, so an unsure one never holds it.

/** The open critical findings of ocra's newest review of the pull request; null before any review. */
export async function openCritical(
  data: Scoped,
  pull: { prRepository: string; prNumber: number },
): Promise<{ head: string; count: number } | null> {
  const [newest] = await data.listNewest("reviews", 1, pull);
  if (!newest?.prHeadSha) return null;
  const { open } = await openAtHead(data, { ...pull, prHeadSha: newest.prHeadSha });
  const count = open.filter((f) => f.severity === "critical" && !f.lowConfidence).length;
  return { head: newest.prHeadSha, count };
}

/** The requirement, once ocra reviewed the pull request. */
export function criticalItem(critical: { head: string; count: number }): ReadinessItem {
  if (critical.count === 0) {
    return { kind: "critical_findings", state: "met", detail: "No critical finding open" };
  }
  const what = critical.count === 1 ? "1 critical finding" : `${critical.count} critical findings`;
  return {
    kind: "critical_findings",
    state: "unmet",
    detail: `${what} open from ocra's review of ${critical.head.slice(0, 7)}; fix, dismiss or decline it`,
  };
}
