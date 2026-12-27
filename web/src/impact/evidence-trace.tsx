import type { FeedbackHistory, inspection, TestPlanView } from "../../../src/shared/index.js";
import { label } from "./test-labels.js";

export const inspectionText = {
  recheck: [
    "Recheck",
    "Earlier feedback no longer supports this test. Check the current link again.",
  ],
  history: [
    "Check coverage",
    "Only co-edits connect these files. Read the assertions before relying on this test.",
  ],
  repeated: [
    "Repeated support",
    "The link is present again and was confirmed in multiple PRs. Verify the changed behavior.",
  ],
  once: [
    "One confirmation",
    "One earlier PR supports this link. Check whether the same behavior changed.",
  ],
  fresh: [
    "Check relevance",
    "No prior confirmation supports this test. Check the current evidence.",
  ],
} satisfies Record<ReturnType<typeof inspection>, [string, string]>;

export function FeedbackNote({ summary, subject }: { summary: FeedbackHistory; subject?: string }) {
  const { count, latest, stopped, reset } = summary;
  if (!count && !stopped && !reset) return null;
  return (
    <div className="evidence-note small">
      {subject && (
        <span className="mono">
          {subject} · {count} prior {count === 1 ? "confirmation" : "confirmations"}
        </span>
      )}
      {count > 0 && (
        <p>
          Marked relevant for the same file pair in {count} earlier {count === 1 ? "PR" : "PRs"}.
          {latest !== undefined && <> Latest confirmation in #{latest}.</>}
        </p>
      )}
      {reset && (
        <p>
          {reset.reason === "expired" ? (
            <>The snapshot at #{reset.number} falls outside the 90-day window.</>
          ) : (
            <>
              The evidence in #{reset.number} differs from this review. Earlier feedback stops
              there.
            </>
          )}
        </p>
      )}
      {stopped && (
        <p>
          Earlier confirmations stop at #{stopped.number}. The pair was marked “
          {label[stopped.response]}”.
        </p>
      )}
      <p className="muted">
        This review found the pair again. Feedback does not change the verdict.
      </p>
    </div>
  );
}

type Suggestion = TestPlanView["evidence"]["suggestions"][number];
export function EvidenceTrace({ item, depth }: { item: Suggestion; depth: number }) {
  const { via, history, rule } = item;
  return (
    <dl className="evidence-trace small">
      {via && (
        <>
          <dt>Import path</dt>
          <dd className="mono">{via.join(" → ")}</dd>
        </>
      )}
      {history && (
        <>
          <dt>Git history</dt>
          <dd>
            Changed with <span className="mono">{history.source}</span> in {history.commits} of{" "}
            {depth} commits. Last together{" "}
            {history.lastSharedAgo === 0
              ? "at the comparison base"
              : `${history.lastSharedAgo} commit${history.lastSharedAgo === 1 ? "" : "s"} before the comparison base`}
            . For a diverged branch, this can be earlier than the target revision.
          </dd>
        </>
      )}
      {rule && (
        <>
          <dt>Size rule</dt>
          <dd>
            <span className="mono">{rule.source}</span> may reach {rule.lines} lines against a limit
            of {rule.limit}.
          </dd>
        </>
      )}
    </dl>
  );
}
