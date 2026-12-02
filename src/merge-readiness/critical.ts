import type { Scoped } from "../db/scoped.js";
import { openAtHead } from "../pull/open-findings.js";
import type { ReadinessItem } from "../shared/index.js";

// ocra's critical findings hold the merge until each is fixed, dismissed or
// declined: a person who judges one wrong lifts the hold by deciding it.
// Only a finding the judge kept and verification confirmed holds it; one
// model's unchecked claim, which the pull request itself may have planted,
// is shown as one to look at.

type OpenCritical = { head: string; confirmed: number; unconfirmed: number };

/** The open critical findings of ocra's newest review of the pull request; null before any review. */
export async function openCritical(
  data: Scoped,
  pull: { prRepository: string; prNumber: number },
): Promise<OpenCritical | null> {
  const [newest] = await data.listNewest("reviews", 1, pull);
  if (!newest?.prHeadSha) return null;
  const { open } = await openAtHead(data, { ...pull, prHeadSha: newest.prHeadSha });
  const critical = open.filter((f) => f.severity === "critical" && !f.lowConfidence);
  const confirmed = critical.filter((f) => f.verification === "confirmed").length;
  return { head: newest.prHeadSha, confirmed, unconfirmed: critical.length - confirmed };
}

const count = (n: number) => (n === 1 ? "1 critical finding" : `${n} critical findings`);

/** The requirement, once ocra reviewed the pull request. */
export function criticalItem(critical: OpenCritical): ReadinessItem {
  const at = critical.head.slice(0, 7);
  if (critical.confirmed > 0) {
    return {
      kind: "critical_findings",
      state: "unmet",
      detail: `${count(critical.confirmed)} open from ocra's review of ${at}; fix, dismiss or decline it`,
    };
  }
  if (critical.unconfirmed > 0) {
    return {
      kind: "critical_findings",
      state: "met",
      detail: `${count(critical.unconfirmed)} open that verification did not confirm; worth a look`,
    };
  }
  return { kind: "critical_findings", state: "met", detail: "No critical finding open" };
}
