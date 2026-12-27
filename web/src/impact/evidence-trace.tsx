import type { FeedbackHistory, TestPlanView } from "../../../src/shared/index.js";
import { label } from "./test-labels.js";

export function FeedbackNote({ summary }: { summary: FeedbackHistory }) {
  const { count, latest, stopped } = summary;
  if (!count && !stopped) return null;
  return (
    <div className="evidence-note small">
      {count > 0 && (
        <p>
          Marked relevant for the same file pair in {count} earlier {count === 1 ? "PR" : "PRs"}.
          {latest !== undefined && <> Latest confirmation in #{latest}.</>}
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
              ? "at the base"
              : `${history.lastSharedAgo} commit${history.lastSharedAgo === 1 ? "" : "s"} before the base`}
            .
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
