import { Button } from "@/components/ui/button";
import type { KnowledgeEntry, TestPlanView } from "../../../src/shared/index.js";
import { CopyButton } from "../copy-button.js";
import { count, num } from "../format.js";
import { Link } from "../router.js";

type Schedule = NonNullable<KnowledgeEntry["firstPass"]>;
type Suggestion = TestPlanView["evidence"]["suggestions"][number];

export const prioritySettings = "/settings?focus=priority";

// Older CLIs reported a queue position but no concurrency. A move in
// that queue alone cannot tell us which tasks were prepared together.
export function initialBatch({ from, slots }: Schedule) {
  if (slots === undefined) return;
  if (from === 1) return "first";
  return from <= slots ? "same" : "entered";
}

const batchOutcome = {
  first: "was already first",
  same: "was already in the first batch",
  entered: "entered the first batch",
};

// A receipt describes the queue at dispatch. New feedback can change later
// choices without changing this historical record. Insights has only the
// source, so name a specific import or rule only on the full review.
export function QueueDecision({
  schedule,
  source,
  test,
  item,
  inspect,
}: {
  schedule: Schedule;
  source: string;
  test: string;
  item?: Suggestion;
  inspect?: () => void;
}) {
  const { from, tasks, confirmations, slots } = schedule;
  const batch = initialBatch(schedule);
  const outcome =
    batch && slots !== undefined
      ? `${batchOutcome[batch]} (${count(slots, "slot")})`
      : "was queued first";
  const rule = item?.rule && `${num(item.rule.limit)}-line limit`;
  const reason = item?.via ? (rule ? `import and ${rule}` : "import") : (rule ?? "link");
  return (
    <section aria-label="Initial review queue" className="queue-decision small">
      <div className="check-label">
        <span className="muted">Initial review · Reported by the CLI</span>
        <span className="check-symbol">
          {from === 1 ? "Already first" : `Moved #${num(from)} → #1`} · {count(tasks, "task")}
        </span>
      </div>
      <p>
        The task covering <span className="mono">{source}</span> {outcome}. Reviewers confirmed the
        same {reason} for <span className="mono">{test}</span> in{" "}
        {count(confirmations, "earlier PR")}.
      </p>
      <div className="check-label">
        <span className="muted">
          Same task limit.
          {batch
            ? " The first batch refers to task preparation. Earlier model calls and better results aren’t guaranteed."
            : tasks > 1 &&
              " Parallel tasks can start together. A spending limit may stop later tasks."}
        </span>
        {inspect && (
          <Button size="sm" variant="outline" onClick={inspect}>
            Show supporting test
          </Button>
        )}
      </div>
    </section>
  );
}

const command = 'OCRA_SHARE_TEST_EVIDENCE=1 OCRA_FIRST_PASS=1 ocra review --pr "$PR_NUMBER"';
export function PrioritySetup({ hosted, demo = false }: { hosted: boolean; demo?: boolean }) {
  return (
    <div className="priority-setup small muted">
      <p>
        <strong>Initial review priority.</strong> With findings sharing on, two earlier PRs marked
        “Relevant” for the same import or rule can put one task first. The task limit stays the
        same.
      </p>
      {hosted && (
        <p>
          For hosted reviews, open{" "}
          {demo ? "Auto review" : <Link to="/auto-review">Auto review</Link>}, then choose{" "}
          <b>Initial review priority</b> from the repository’s actions. Requires an updated runner.
        </p>
      )}
      <p>
        {demo && (
          <>
            Enable findings sharing in Settings, then run <code>ocra login</code> on this machine.{" "}
          </>
        )}
        For the CLI, make sure both commits are available locally. Replace <code>"$PR_NUMBER"</code>{" "}
        with the PR number. For GitLab, use <code>--mr</code> and the merge request number.
      </p>
      <div className="check-label">
        <code className="mono">{command}</code>
        <CopyButton
          text={command}
          label="Copy review command"
          said="Review command copied"
          size="sm"
        />
      </div>
      <p>
        Initial review priority sends up to three suggested test paths, references and revisions to
        Cloud before scheduling, even for tasks that may time out. Omit <code>OCRA_FIRST_PASS</code>{" "}
        to share suggestions only after the CLI review.
      </p>
    </div>
  );
}
